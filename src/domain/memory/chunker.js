// src/domain/memory/chunker.js
// Pure deterministic text chunking, bilingual (Arabic/English) entity & relation extraction, and token estimation.
// Clean Architecture invariant: ZERO Date.now(), ZERO node:crypto, ZERO outer-layer imports.

/**
 * @typedef {Object} TextChunk
 * @property {number} ordinal
 * @property {string} body
 * @property {number} tokenCount
 */

/**
 * @typedef {Object} ExtractedEntity
 * @property {string} label
 * @property {string} entityType
 * @property {'entity' | 'document' | 'chunk' | 'summary' | 'context' | 'type'} nodeKind
 * @property {number} importance
 * @property {number} chunkOrdinal
 */

/**
 * @typedef {Object} ExtractedEdge
 * @property {string} fromLabel
 * @property {string} fromType
 * @property {string} toLabel
 * @property {string} toType
 * @property {string} relationType
 * @property {'structural' | 'semantic'} edgeClass
 * @property {number} weight
 * @property {string} explanation
 */

const STOP_WORDS = new Set([
  // English
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were", "will", "have", "has", "had",
  "not", "but", "you", "your", "our", "their", "they", "them", "been", "being", "into", "about", "after",
  "before", "over", "under", "more", "most", "some", "such", "only", "also", "then", "than", "when", "where",
  "what", "which", "who", "how", "can", "could", "should", "would", "may", "might", "must", "shall", "each",
  // Arabic
  "في", "من", "على", "إلى", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "الذين", "هو", "هي",
  "هم", "هن", "نحن", "أنت", "أنتم", "كان", "كانت", "يكون", "أن", "إن", "لا", "ما", "لم", "لن", "قد",
  "كل", "بعض", "غير", "بين", "بعد", "قبل", "عند", "حتى", "أو", "ثم", "بل", "لكن", "كما", "حيث", "إذا"
]);

const ARABIC_CONCEPT_HINTS = [
  { regex: /(?:شركة|مؤسسة|عميل|عملاء|مورد|بنك|متجر|عيادة)\s+([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,}){0,2})/g, type: "Organization" },
  { regex: /(?:باقة|خطة|منتج|خدمة|نظام|منصة|تطبيق)\s+([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,}){0,2})/g, type: "Product" },
  { regex: /(?:سياسة|اتفاقية|عقد|إجراء|دليل|لائحة)\s+([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,}){0,2})/g, type: "Policy" },
  { regex: /(?:دكتور|مهندس|مدير|فريق|قسم)\s+([\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,}){0,2})/g, type: "Person" }
];

const TOPIC_KEYWORDS = [
  { pattern: /\b(whatsapp|واتساب|قناة|قنوات|messaging|omnichannel)\b/i, label: "WhatsApp", type: "Channel" },
  { pattern: /\b(crm|مبيعات|عملاء|pipeline|leads?|صفقة|صفقات)\b/i, label: "CRM Sales", type: "Domain" },
  { pattern: /\b(booking|bookings|appointment|calendar|حجز|حجوزات|موعد|مواعيد)\b/i, label: "Bookings", type: "Process" },
  { pattern: /\b(pricing|price|cost|quote|سعر|أسعار|باقة|تكلفة|عرض سعر)\b/i, label: "Pricing", type: "Value" },
  { pattern: /\b(sla|refund|policy|سياسة|استرجاع|دعم|ضمان|support)\b/i, label: "Support Policy", type: "Policy" },
  { pattern: /\b(security|encryption|aes|rbac|أمان|تشفير|صلاحيات)\b/i, label: "Security", type: "Policy" },
  { pattern: /\b(graphrag|knowledge graph|memory|ذاكرة|معرفة|رسم معرفي)\b/i, label: "Knowledge Graph", type: "Concept" },
  { pattern: /\b(api|webhook|integration|ربط|تكامل|مفتاح)\b/i, label: "API Integration", type: "System" }
];

/**
 * Estimates token count deterministically from bilingual text.
 * Uses a conservative word/character hybrid heuristic suitable for Arabic + English.
 *
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  if (typeof text !== "string") return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const byWords = Math.ceil(words * 1.35);
  const byChars = Math.ceil(trimmed.length / 4);
  return Math.max(1, byWords, byChars);
}

/**
 * Estimates USD cost for input/output tokens (explicitly labeled estimate).
 * Uses conservative reference pricing ($0.00015 / 1k input, $0.0006 / 1k output).
 *
 * @param {number} tokensIn
 * @param {number} tokensOut
 * @returns {number}
 */
export function estimateCostUsd(tokensIn, tokensOut) {
  const safeIn = Math.max(0, Number.isFinite(tokensIn) ? tokensIn : 0);
  const safeOut = Math.max(0, Number.isFinite(tokensOut) ? tokensOut : 0);
  const total = (safeIn / 1000) * 0.00015 + (safeOut / 1000) * 0.0006;
  return Number(total.toFixed(6));
}

/**
 * Deterministically splits text into bounded overlapping chunks along paragraph/sentence boundaries.
 *
 * @param {string} text
 * @param {Object} [options]
 * @param {number} [options.maxChars=1200]
 * @param {number} [options.overlapChars=150]
 * @param {number} [options.maxChunks=64]
 * @returns {TextChunk[]}
 */
export function chunkText(text, { maxChars = 1200, overlapChars = 150, maxChunks = 64 } = {}) {
  const clean = (typeof text === "string" ? text : "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const safeMax = Math.max(100, Math.min(8000, Math.floor(maxChars)));
  const safeOverlap = Math.max(0, Math.min(Math.floor(safeMax / 3), Math.floor(overlapChars)));
  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  /** @type {string[]} */
  const rawChunks = [];
  let buffer = "";

  const pushBuffer = () => {
    const trimmed = buffer.trim();
    if (trimmed) rawChunks.push(trimmed);
  };

  for (const para of paragraphs) {
    if (rawChunks.length >= maxChunks) break;

    if (para.length > safeMax) {
      if (buffer) {
        pushBuffer();
        buffer = "";
      }
      let start = 0;
      while (start < para.length && rawChunks.length < maxChunks) {
        let end = Math.min(para.length, start + safeMax);
        if (end < para.length) {
          const lastSpace = para.lastIndexOf(" ", end);
          const lastPeriod = Math.max(para.lastIndexOf(".", end), para.lastIndexOf("،", end), para.lastIndexOf("؛", end));
          const cut = Math.max(lastPeriod > start + safeMax * 0.5 ? lastPeriod + 1 : -1, lastSpace > start + safeMax * 0.5 ? lastSpace : -1);
          if (cut > start) end = cut;
        }
        const piece = para.slice(start, end).trim();
        if (piece) rawChunks.push(piece);
        if (end >= para.length) break;
        start = Math.max(start + 1, end - safeOverlap);
      }
      continue;
    }

    const candidate = buffer ? `${buffer}\n\n${para}` : para;
    if (candidate.length <= safeMax) {
      buffer = candidate;
    } else {
      pushBuffer();
      if (safeOverlap > 0 && buffer.length > safeOverlap) {
        const tail = buffer.slice(buffer.length - safeOverlap).trim();
        buffer = `${tail}\n\n${para}`.slice(0, safeMax);
      } else {
        buffer = para;
      }
    }
  }

  if (buffer && rawChunks.length < maxChunks) {
    pushBuffer();
  }

  return rawChunks.slice(0, maxChunks).map((body, ordinal) => ({
    ordinal,
    body,
    tokenCount: estimateTokens(body)
  }));
}

/**
 * Normalizes an entity label safely (trimmed, collapsed whitespace, <= 256 chars).
 * @param {string} raw
 * @returns {string}
 */
function normalizeLabel(raw) {
  return raw.replace(/[#*`"'()\[\]{}:;,.!?،؛]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * Deterministically extracts bilingual entities and weighted semantic edges from chunks.
 *
 * @param {TextChunk[]} chunks
 * @param {Object} [options]
 * @param {number} [options.maxEntitiesPerChunk=10]
 * @returns {{ entities: ExtractedEntity[], edges: ExtractedEdge[] }}
 */
export function extractEntitiesAndEdges(chunks, { maxEntitiesPerChunk = 10 } = {}) {
  /** @type {Map<string, ExtractedEntity>} */
  const entityMap = new Map();
  /** @type {Map<string, ExtractedEdge>} */
  const edgeMap = new Map();

  /**
   * @param {string} label
   * @param {string} entityType
   * @param {number} chunkOrdinal
   * @param {number} importance
   * @param {string[]} chunkKeys
   */
  const record = (label, entityType, chunkOrdinal, importance, chunkKeys) => {
    const clean = normalizeLabel(label);
    if (clean.length < 2 || STOP_WORDS.has(clean.toLowerCase())) return;
    const key = `${entityType}::${clean.toLowerCase()}`;
    if (!entityMap.has(key)) {
      entityMap.set(key, {
        label: clean,
        entityType,
        nodeKind: "entity",
        importance: Math.min(1, Math.max(0.1, importance)),
        chunkOrdinal
      });
    } else {
      const existing = /** @type {ExtractedEntity} */ (entityMap.get(key));
      existing.importance = Math.min(1, Number((existing.importance + 0.08).toFixed(3)));
    }
    if (!chunkKeys.includes(key) && chunkKeys.length < maxEntitiesPerChunk) {
      chunkKeys.push(key);
    }
  };

  for (const chunk of chunks) {
    /** @type {string[]} */
    const chunkKeys = [];
    const text = chunk.body;

    // 1. Bilingual topic hints (high signal, consistent labels)
    for (const hint of TOPIC_KEYWORDS) {
      if (hint.pattern.test(text)) {
        record(hint.label, hint.type, chunk.ordinal, 0.78, chunkKeys);
      }
    }

    // 2. Markdown headings become Concept nodes
    const headingRegex = /^#{1,4}\s+(.+)$/gm;
    let m;
    while ((m = headingRegex.exec(text)) !== null) {
      record(m[1], "Concept", chunk.ordinal, 0.72, chunkKeys);
    }

    // 3. Arabic structured hints
    for (const rule of ARABIC_CONCEPT_HINTS) {
      rule.regex.lastIndex = 0;
      while ((m = rule.regex.exec(text)) !== null) {
        record(m[1], rule.type, chunk.ordinal, 0.74, chunkKeys);
      }
    }

    // 4. English capitalized multi-word or acronyms (e.g., "Acme Corp", "SLA", "PostgreSQL")
    const latinRegex = /\b([A-Z][a-zA-Z0-9]{1,}(?:\s+[A-Z][a-zA-Z0-9]{1,}){0,2})\b/g;
    while ((m = latinRegex.exec(text)) !== null) {
      const candidate = m[1].trim();
      if (candidate.length >= 2 && !STOP_WORDS.has(candidate.toLowerCase())) {
        const isAcronym = /^[A-Z0-9]{2,8}$/.test(candidate);
        record(candidate, isAcronym ? "Concept" : "Entity", chunk.ordinal, isAcronym ? 0.65 : 0.6, chunkKeys);
      }
    }

    // 5. Fallback: prominent Arabic/English terms if chunk produced < 2 entities
    if (chunkKeys.length < 2) {
      const tokens = text
        .split(/[\s,.;:!?()\[\]{}"'`/\\،؛]+/)
        .map((t) => normalizeLabel(t))
        .filter((t) => t.length >= 4 && !STOP_WORDS.has(t.toLowerCase()));
      const seen = new Set();
      for (const tok of tokens) {
        const low = tok.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        record(tok, "Concept", chunk.ordinal, 0.45, chunkKeys);
        if (chunkKeys.length >= 4) break;
      }
    }

    // 6. Co-occurrence semantic edges within the chunk
    for (let i = 0; i < chunkKeys.length; i++) {
      for (let j = i + 1; j < chunkKeys.length; j++) {
        const a = entityMap.get(chunkKeys[i]);
        const b = entityMap.get(chunkKeys[j]);
        if (!a || !b) continue;
        const [first, second] = chunkKeys[i] < chunkKeys[j] ? [a, b] : [b, a];
        const edgeKey = `${first.entityType}::${first.label.toLowerCase()}->${second.entityType}::${second.label.toLowerCase()}`;
        const existing = edgeMap.get(edgeKey);
        if (existing) {
          existing.weight = Math.min(1, Number((existing.weight + 0.1).toFixed(5)));
        } else {
          edgeMap.set(edgeKey, {
            fromLabel: first.label,
            fromType: first.entityType,
            toLabel: second.label,
            toType: second.entityType,
            relationType: "co_occurs_with",
            edgeClass: "semantic",
            weight: 0.65,
            explanation: `Mentioned together in chunk #${chunk.ordinal + 1}`
          });
        }
      }
    }
  }

  return {
    entities: Array.from(entityMap.values()),
    edges: Array.from(edgeMap.values())
  };
}

/**
 * Generates a deterministic small FNV-1a-based fingerprint hex string (NOT cryptographic, domain-safe).
 * Useful solely for stable deterministic labeling/ordering when crypto isn't injected.
 *
 * @param {string} text
 * @returns {string}
 */
export function deterministicShortTag(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
