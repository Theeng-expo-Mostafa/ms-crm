// src/web/modules/memory-canvas.js
// Pure Vanilla HTML5 Canvas 2D Mindmap Engine
// Zero external runtime dependencies; strict JSDoc for checkJs.

/**
 * @typedef {Object} MindmapNode
 * @property {string} id
 * @property {string} name
 * @property {string} entityType
 * @property {string} [stage]
 * @property {string[]} [sets]
 * @property {string} [sourceName]
 * @property {number} [importance]
 * @property {boolean} [labelPriority]
 * @property {boolean} [isUnnamed]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [vx]
 * @property {number} [vy]
 * @property {number} [_r]
 * @property {number} [_rVisual]
 * @property {Record<string, any>} [raw]
 */

/**
 * @typedef {Object} MindmapLink
 * @property {string} sourceId
 * @property {string} targetId
 * @property {string} relation
 * @property {number} [weight]
 * @property {boolean} [bridge]
 * @property {string} [explanation]
 */

/**
 * @typedef {Object} TypeNode
 * @property {string} name
 * @property {MindmapNode[]} members
 * @property {Record<string, number>} sets
 * @property {MindmapNode[]} [_visible]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [_r]
 */

/**
 * @typedef {Object} TypeLink
 * @property {string} a
 * @property {string} b
 * @property {string} relation
 * @property {number} count
 */

/**
 * @typedef {Object} SpotlightState
 * @property {Set<string>} ids
 * @property {number} startedAt
 * @property {number} until
 * @property {'answer' | 'trace' | 'insight' | 'whatIf'} source
 */

/**
 * @typedef {Object} CameraTransform
 * @property {number} x
 * @property {number} y
 * @property {number} k
 */

const TYPE_PALETTE = [
  "#0a72da", "#e55551", "#7a7af5", "#c43766",
  "#8654cc", "#768b09", "#cb5ab7", "#bd4d00"
];

const SOURCE_PALETTE = [
  "#43D9E8", "#8B5CF6", "#F59E0B", "#10B981",
  "#EC4899", "#3B82F6", "#A78BFA", "#14B8A6"
];

/** @type {Record<string, string>} */
const CODE_TYPE_COLORS = {
  CodeModule: "#cb5ab7",
  CodeSymbol: "#7a7af5",
  ExternalDependency: "#768b09",
  CodeInsight: "#c43766",
  ApiEndpoint: "#0a72da",
  CodeRepository: "#bd4d00"
};

const TYPE_TAIL_COLOR = "#5B6880";
const ENTITY_FALLBACK_COLOR = "#8A7BD8";
const SOURCE_FALLBACK_COLOR = "#7E8CA6";
const BRIDGE_RING_COLOR = "#E9EEF6";
const UNTYPED_BUCKET = "other";

const STAR_COUNT = 90;
const STAR_SEED = 42;
const DRIFT_PERIOD_MS = 60000;
const TWINKLE_PERIOD_MS = 3200;

const MIN_NODE_SCREEN_PX = 4.5;
const MIN_LABEL_SCREEN_PX = 10;
const RENDER_MIN_R = 5;
const RENDER_MAX_R = 20;
const RENDER_IMPORTANCE_EXPONENT = 0.6;

const DENSE_ENTITY_THRESHOLD = 150;
const TOP_IMPORTANCE_RANK = 99;
const DENSE_LINK_THRESHOLD = 400;
const MIN_DENSITY_FADE = 0.06;
const DENSITY_FADE_EXPONENT = 2;
const PARTICLE_TRAVEL_MS = 2200;
const NEWBORN_FADE_MS = 700;

const TYPE_FADE_K_MAX_CAP = 1.55;
const TYPE_FADE_K_MIN = 0.4;
const TYPE_FADE_WINDOW_RATIO = 0.16;

const MINIMAP_W = 150;
const MINIMAP_H = 104;
const MINIMAP_MARGIN = 12;
const MINIMAP_BOTTOM_MARGIN = 84;
const BOUNDS_PAD = 40;

const LEVEL_UP = [1.7, 3.2];
const LEVEL_DOWN = [1.4, 2.7];

/**
 * Deterministic PRNG for ambient starfield.
 * @param {number} seed
 * @returns {() => number}
 */
function mulberry32(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const AMBIENT_STARS = (() => {
  const rand = mulberry32(STAR_SEED);
  return Array.from({ length: STAR_COUNT }, () => ({
    x: rand(),
    y: rand(),
    r: 0.5 + rand() * 1.3,
    phase: rand() * Math.PI * 2,
    driftSpeed: 0.4 + rand() * 0.8
  }));
})();

/**
 * @param {string} key
 * @returns {number}
 */
export function hashSeed(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 1000) / 1000;
}

/**
 * @param {string} id
 * @returns {number}
 */
function hashPhase(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) / 2147483647) * Math.PI * 2;
}

/**
 * @param {string} hex
 * @returns {{ r: number, g: number, b: number }}
 */
function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 138,
      g: parseInt(clean[1] + clean[1], 16) || 123,
      b: parseInt(clean[2] + clean[2], 16) || 216
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) || 138,
      g: parseInt(clean.slice(2, 4), 16) || 123,
      b: parseInt(clean.slice(4, 6), 16) || 216
    };
  }
  return { r: 138, g: 123, b: 216 };
}

/**
 * @param {string} str
 * @param {number} maxChars
 * @returns {string}
 */
function truncate(str, maxChars) {
  const s = String(str || "");
  return s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {string}
 */
export function edgeKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} mx
 * @param {number} my
 * @param {number} bx
 * @param {number} by
 * @param {number} t
 * @returns {[number, number]}
 */
function quadraticPoint(ax, ay, mx, my, bx, by, t) {
  const u = 1 - t;
  return [
    u * u * ax + 2 * u * t * mx + t * t * bx,
    u * u * ay + 2 * u * t * my + t * t * by
  ];
}

/**
 * @param {number} p0
 * @param {number} p1
 * @param {number} p2
 * @param {number} p3
 * @param {number} t
 * @returns {number}
 */
function cubicBez(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

/**
 * Andrew's monotone chain 2D convex hull.
 * @param {Array<[number, number]>} points
 * @returns {Array<[number, number]> | null}
 */
function polygonHull(points) {
  if (points.length < 3) return null;
  const pts = [...points].sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  /** @param {[number, number]} o @param {[number, number]} a @param {[number, number]} b */
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  /** @type {Array<[number, number]>} */
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  /** @type {Array<[number, number]>} */
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  return hull.length >= 3 ? hull : null;
}

/**
 * @param {MindmapNode} n
 * @returns {string[]}
 */
function setsOf(n) {
  if (Array.isArray(n.sets) && n.sets.length > 0) return n.sets;
  if (n.sourceName) return [n.sourceName];
  return ["default"];
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function isSessionSet(name) {
  return /^session[_:-]/i.test(name);
}

/**
 * @param {MindmapNode} n
 * @returns {'table' | 'row' | 'value' | null}
 */
function structuredNodeKind(n) {
  const tp = n.entityType || "";
  if (tp === "SchemaTable" || tp === "TableType" || tp === "Table") return "table";
  if (tp === "DltColumn" || tp === "ColumnValue" || tp === "Value") return "value";
  if (tp === "StructuredRow" || tp === "Row") return "row";
  return null;
}

/**
 * @param {MindmapNode} n
 * @returns {boolean}
 */
function isCodeNode(n) {
  return Boolean(CODE_TYPE_COLORS[n.entityType]) || /^code/i.test(n.entityType || "");
}

/**
 * @param {MindmapNode} s
 * @param {MindmapNode} t
 * @returns {boolean}
 */
function isTabularStructureLink(s, t) {
  const a = structuredNodeKind(s);
  const b = structuredNodeKind(t);
  return (a === "row" && (b === "table" || b === "value")) || (b === "row" && (a === "table" || a === "value"));
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {MindmapNode & { shape?: string }} n
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
function traceEntityShape(ctx, n, x, y, r) {
  const shape = n.shape;
  if (shape === "rectangle") {
    ctx.rect(x - r * 0.85, y - r * 0.62, r * 1.7, r * 1.24);
    return;
  }
  if (shape === "diamond") {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    return;
  }
  if (shape === "square") {
    const side = r * 1.75;
    ctx.roundRect(x - side / 2, y - side / 2, side, side, side * 0.3);
    return;
  }
  if (shape === "circle") {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    return;
  }

  const kind = structuredNodeKind(n);
  if (kind === "table") {
    ctx.rect(x - r * 0.8, y - r * 0.6, r * 1.6, r * 1.2);
    return;
  }
  if (kind === "value") {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    return;
  }
  if (isCodeNode(n)) {
    const side = r * 1.75;
    ctx.roundRect(x - side / 2, y - side / 2, side, side, side * 0.3);
    return;
  }
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * @param {number} importance
 * @param {number} importanceMax
 * @returns {number}
 */
function visualRadius(importance, importanceMax) {
  const ratio = importanceMax > 0 ? Math.max(0, Math.min(1, importance / importanceMax)) : 0;
  return RENDER_MIN_R + (RENDER_MAX_R - RENDER_MIN_R) * Math.pow(ratio, RENDER_IMPORTANCE_EXPONENT);
}

/**
 * @param {MindmapNode[]} entities
 * @returns {number}
 */
function topImportanceCut(entities) {
  if (entities.length <= DENSE_ENTITY_THRESHOLD) return 0;
  const sorted = entities.map((n) => n.importance || 0).sort((a, b) => b - a);
  return sorted[TOP_IMPORTANCE_RANK] || 0;
}

/**
 * @param {number} linkCount
 * @returns {number}
 */
function computeLinkDensityFade(linkCount) {
  if (linkCount <= DENSE_LINK_THRESHOLD) return 1;
  return Math.max(MIN_DENSITY_FADE, Math.pow(DENSE_LINK_THRESHOLD / linkCount, DENSITY_FADE_EXPONENT));
}

/**
 * @param {MindmapNode[]} entities
 * @param {number} width
 * @param {number} height
 * @returns {number}
 */
function computeFitScale(entities, width, height) {
  if (!entities.length || width <= 0 || height <= 0) return 1.5;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of entities) {
    const x = n.x ?? 0;
    const y = n.y ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = maxX - minX + 120;
  const spanY = maxY - minY + 120;
  const usableW = Math.max(180, width - Math.min(420, width * 0.36));
  const usableH = Math.max(180, height - 180);
  return Math.max(0.1, Math.min(1.5, 0.85 * Math.min(usableW / (spanX || 1), usableH / (spanY || 1))));
}

/**
 * @param {number} kFit
 * @returns {number}
 */
function computeTypeFadeKMax(kFit) {
  return Math.min(TYPE_FADE_K_MAX_CAP, Math.max(TYPE_FADE_K_MIN, kFit * 0.9));
}

/**
 * @param {number} k
 * @param {number} typeFadeKMax
 * @param {boolean} hasTypeNodes
 * @param {boolean} spotlightActive
 * @returns {number}
 */
function computeInstanceAlpha(k, typeFadeKMax, hasTypeNodes, spotlightActive) {
  if (spotlightActive || !hasTypeNodes) return 1;
  const fadeWindow = Math.max(0.08, typeFadeKMax * TYPE_FADE_WINDOW_RATIO);
  const typeAlpha = Math.max(0, Math.min(1, (typeFadeKMax - k) / fadeWindow));
  return 1 - typeAlpha;
}

/**
 * @param {MindmapNode} n
 * @param {Set<string> | null} focusSets
 * @param {Set<string> | null} focusTypes
 * @returns {boolean}
 */
function inLens(n, focusSets, focusTypes) {
  const passesSets = !focusSets || setsOf(n).some((s) => focusSets.has(s));
  const passesTypes = !focusTypes || focusTypes.has(n.entityType || UNTYPED_BUCKET);
  return passesSets && passesTypes;
}

/**
 * Uniform-grid non-overlapping label declutter.
 * @param {Array<{ key: string, x: number, y: number, width: number, height: number, priority: number }>} candidates
 * @param {Array<{ x1: number, y1: number, x2: number, y2: number }>} obstacles
 * @returns {Set<string>}
 */
function pickNonOverlappingLabels(candidates, obstacles) {
  const CELL = 64;
  /** @type {Map<number, Map<number, Array<{ x1: number, y1: number, x2: number, y2: number }>>>} */
  const grid = new Map();

  /**
   * @param {{ x1: number, y1: number, x2: number, y2: number }} box
   * @param {(col: number, row: number) => void} visit
   */
  const forEachCell = (box, visit) => {
    const colMin = Math.floor(box.x1 / CELL);
    const colMax = Math.floor(box.x2 / CELL);
    const rowMin = Math.floor(box.y1 / CELL);
    const rowMax = Math.floor(box.y2 / CELL);
    for (let c = colMin; c <= colMax; c++) {
      for (let r = rowMin; r <= rowMax; r++) visit(c, r);
    }
  };

  /** @param {{ x1: number, y1: number, x2: number, y2: number }} box */
  const insert = (box) => {
    forEachCell(box, (col, row) => {
      let colMap = grid.get(col);
      if (!colMap) {
        colMap = new Map();
        grid.set(col, colMap);
      }
      const bucket = colMap.get(row);
      if (bucket) bucket.push(box);
      else colMap.set(row, [box]);
    });
  };

  /** @param {{ x1: number, y1: number, x2: number, y2: number }} box */
  const collides = (box) => {
    let hit = false;
    forEachCell(box, (col, row) => {
      if (hit) return;
      const bucket = grid.get(col)?.get(row);
      if (bucket && bucket.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1)) {
        hit = true;
      }
    });
    return hit;
  };

  for (const obs of obstacles) insert(obs);
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const picked = new Set();
  for (const c of sorted) {
    const box = {
      x1: c.x - c.width / 2,
      y1: c.y - c.height,
      x2: c.x + c.width / 2,
      y2: c.y + c.height * 0.25
    };
    if (c.priority !== Infinity && collides(box)) continue;
    insert(box);
    picked.add(c.key);
  }
  return picked;
}

/**
 * Builds deterministic color encoding for source and type modes.
 * @param {MindmapNode[]} entities
 * @param {Record<string, string>} [serverSourceColors]
 * @param {Record<string, string>} [serverTypeColors]
 */
function buildEncodings(entities, serverSourceColors = {}, serverTypeColors = {}) {
  /** @type {Record<string, number>} */
  const typeCounts = {};
  /** @type {Set<string>} */
  const sourceSet = new Set();

  for (const n of entities) {
    const tp = n.entityType || UNTYPED_BUCKET;
    typeCounts[tp] = (typeCounts[tp] || 0) + 1;
    for (const s of setsOf(n)) {
      if (!isSessionSet(s)) sourceSet.add(s);
    }
  }

  /** @type {Record<string, string>} */
  const typeColors = { ...serverTypeColors };
  const rankedTypes = Object.entries(typeCounts)
    .filter(([name]) => name !== UNTYPED_BUCKET && !CODE_TYPE_COLORS[name])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TYPE_PALETTE.length);
  rankedTypes.forEach(([name], idx) => {
    if (!typeColors[name]) typeColors[name] = TYPE_PALETTE[idx];
  });

  /** @type {Record<string, string>} */
  const sourceColors = { ...serverSourceColors };
  Array.from(sourceSet).sort().forEach((name, idx) => {
    if (!sourceColors[name]) sourceColors[name] = SOURCE_PALETTE[idx % SOURCE_PALETTE.length];
  });

  /** @param {Record<string, string>} map @param {string | undefined} key */
  const own = (map, key) => (key && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);

  const sourceEncoding = {
    /** @param {string[]} sets @param {string} [tp] */
    entityFill(sets, tp) {
      const nonSession = sets.filter((s) => !isSessionSet(s));
      return own(CODE_TYPE_COLORS, tp) || own(sourceColors, nonSession[0] || sets[0]) || ENTITY_FALLBACK_COLOR;
    },
    /** @param {string[]} sets */
    entityRing(sets) {
      const nonSession = sets.filter((s) => !isSessionSet(s));
      const hasSession = sets.length > nonSession.length;
      if (nonSession.length <= 1) return hasSession ? BRIDGE_RING_COLOR : null;
      return own(sourceColors, nonSession[1]) || BRIDGE_RING_COLOR;
    },
    /** @param {string[]} sets */
    documentFill(sets) {
      return own(sourceColors, sets[0]) || SOURCE_FALLBACK_COLOR;
    },
    /** @param {Record<string, number>} memberSets @param {Set<string> | null} focusSets @param {string} [tp] */
    typeFill(memberSets, focusSets, tp) {
      const codeCol = own(CODE_TYPE_COLORS, tp);
      if (codeCol) return codeCol;
      const ranked = Object.keys(memberSets).sort((a, b) => memberSets[b] - memberSets[a]);
      const dom = focusSets ? [...focusSets][0] : ranked.find((s) => !isSessionSet(s)) || ranked[0];
      return own(sourceColors, dom) || ENTITY_FALLBACK_COLOR;
    },
    /** @param {string} name */
    sourceColor(name) {
      return own(sourceColors, name) || SOURCE_FALLBACK_COLOR;
    }
  };

  const typeEncoding = {
    /** @param {string[]} _sets @param {string} [tp] */
    entityFill(_sets, tp) {
      return own(CODE_TYPE_COLORS, tp) || own(typeColors, tp) || TYPE_TAIL_COLOR;
    },
    /** @param {string[]} sets */
    entityRing(sets) {
      const nonSession = sets.filter((s) => !isSessionSet(s));
      return nonSession.length > 1 || sets.length > nonSession.length ? BRIDGE_RING_COLOR : null;
    },
    documentFill() {
      return SOURCE_FALLBACK_COLOR;
    },
    /** @param {Record<string, number>} _memberSets @param {Set<string> | null} _focusSets @param {string} [tp] */
    typeFill(_memberSets, _focusSets, tp) {
      return own(CODE_TYPE_COLORS, tp) || own(typeColors, tp) || TYPE_TAIL_COLOR;
    },
    sourceColor() {
      return SOURCE_FALLBACK_COLOR;
    }
  };

  return { source: sourceEncoding, type: typeEncoding, sourceColors, typeColors };
}

/**
 * Seeds anchors and runs deterministic cluster + spring force layout.
 * @param {MindmapNode[]} entities
 * @param {MindmapLink[]} links
 */
function layoutGraph(entities, links) {
  /** @type {Set<string>} */
  const sourceSet = new Set();
  for (const n of entities) {
    sourceSet.add(setsOf(n)[0] || "default");
  }
  const sourceNames = Array.from(sourceSet).sort();
  /** @type {Record<string, { x: number, y: number }>} */
  const anchors = {};
  const ringR = Math.max(120, Math.min(340, sourceNames.length * 75));
  sourceNames.forEach((name, idx) => {
    if (sourceNames.length === 1) {
      anchors[name] = { x: 0, y: 0 };
    } else {
      const angle = (idx / sourceNames.length) * Math.PI * 2 - Math.PI / 2;
      anchors[name] = { x: Math.cos(angle) * ringR, y: Math.sin(angle) * ringR };
    }
  });

  /** @type {Record<string, MindmapNode>} */
  const byId = {};
  let maxImp = 1;
  for (const n of entities) {
    byId[n.id] = n;
    if ((n.importance || 0) > maxImp) maxImp = n.importance || 0;
  }

  // Initial deterministic positions around cluster anchor
  entities.forEach((n, idx) => {
    const src = setsOf(n)[0] || "default";
    const anchor = anchors[src] || { x: 0, y: 0 };
    const phase = hashPhase(n.id);
    const radius = 28 + ((idx % 17) / 17) * 95;
    if (n.x == null || n.y == null) {
      n.x = anchor.x + Math.cos(phase) * radius;
      n.y = anchor.y + Math.sin(phase) * radius;
    }
    n.vx = 0;
    n.vy = 0;
    n._r = visualRadius(n.importance || 1, maxImp);
  });

  // Lightweight deterministic relaxation (80 iterations)
  const N = entities.length;
  const ticks = N > 400 ? 35 : 75;
  for (let iter = 0; iter < ticks; iter++) {
    const alpha = 1 - iter / ticks;

    // Anchor pull
    for (const n of entities) {
      const anchor = anchors[setsOf(n)[0] || "default"] || { x: 0, y: 0 };
      n.vx = (n.vx || 0) + (anchor.x - (n.x || 0)) * 0.045 * alpha;
      n.vy = (n.vy || 0) + (anchor.y - (n.y || 0)) * 0.045 * alpha;
    }

    // Link springs
    for (const l of links) {
      const s = byId[l.sourceId];
      const t = byId[l.targetId];
      if (!s || !t) continue;
      const dx = (t.x || 0) - (s.x || 0);
      const dy = (t.y || 0) - (s.y || 0);
      const dist = Math.hypot(dx, dy) || 1;
      const targetDist = l.bridge ? 130 : 72;
      const force = ((dist - targetDist) / dist) * 0.09 * alpha;
      s.vx = (s.vx || 0) + dx * force;
      s.vy = (s.vy || 0) + dy * force;
      t.vx = (t.vx || 0) - dx * force;
      t.vy = (t.vy || 0) - dy * force;
    }

    // Pairwise repulsion & collision separation (sampled for very large graphs)
    const step = N > 300 ? Math.ceil(N / 220) : 1;
    for (let i = 0; i < N; i++) {
      const a = entities[i];
      for (let j = i + 1; j < N; j += step) {
        const b = entities[j];
        const dx = (b.x || 0) - (a.x || 0);
        const dy = (b.y || 0) - (a.y || 0);
        const distSq = dx * dx + dy * dy + 16;
        const dist = Math.sqrt(distSq);
        const repulse = (320 * step * alpha) / distSq;
        const minSep = (a._r || 6) + (b._r || 6) + 22;
        const collide = dist < minSep ? ((minSep - dist) / dist) * 0.35 : 0;
        const fx = (dx / dist) * (repulse + collide);
        const fy = (dy / dist) * (repulse + collide);
        a.vx = (a.vx || 0) - fx;
        a.vy = (a.vy || 0) - fy;
        b.vx = (b.vx || 0) + fx;
        b.vy = (b.vy || 0) + fy;
      }
    }

    for (const n of entities) {
      n.vx = (n.vx || 0) * 0.72;
      n.vy = (n.vy || 0) * 0.72;
      n.x = (n.x || 0) + (n.vx || 0);
      n.y = (n.y || 0) + (n.vy || 0);
    }
  }

  return { sourceNames, anchors, importanceMax: maxImp };
}

/**
 * Pure Canvas 2D Mindmap Controller.
 */
export class MemoryMindmapCanvas {
  /**
   * @param {Object} opts
   * @param {HTMLElement} opts.container
   * @param {HTMLCanvasElement} opts.canvas
   * @param {(entity: MindmapNode, shiftKey: boolean) => void} [opts.onSelectEntity]
   * @param {(hit: { kind: 'entity' | 'type', node: any } | null, sx: number, sy: number) => void} [opts.onHover]
   * @param {() => void} [opts.onBackgroundClick]
   * @param {(level: number, plumbing: boolean) => void} [opts.onLevelChange]
   * @param {() => Record<string, HTMLElement | null>} [opts.getSourceCards]
   * @param {boolean} [opts.showMinimap]
   */
  constructor(opts) {
    this.container = opts.container;
    this.canvas = opts.canvas;
    this.ctx = opts.canvas.getContext("2d");
    this.onSelectEntity = opts.onSelectEntity;
    this.onHover = opts.onHover;
    this.onBackgroundClick = opts.onBackgroundClick;
    this.onLevelChange = opts.onLevelChange;
    this.getSourceCards = opts.getSourceCards;
    this.showMinimap = opts.showMinimap !== false;

    this.width = 800;
    this.height = 540;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;

    /** @type {CameraTransform} */
    this.transform = { x: 400, y: 270, k: 1 };
    /** @type {{ from: CameraTransform, to: CameraTransform, start: number, duration: number } | null} */
    this.anim = null;
    this.level = 1;
    this.plumbing = false;

    /** @type {'type' | 'source'} */
    this.colorMode = "source";
    /** @type {MindmapNode[]} */
    this.entities = [];
    /** @type {MindmapLink[]} */
    this.links = [];
    /** @type {MindmapLink[]} */
    this.docLinks = [];
    /** @type {MindmapNode[]} */
    this.plumbingNodes = [];
    /** @type {Record<string, string>} */
    this.plumbingEntityId = {};
    /** @type {TypeNode[]} */
    this.typeNodes = [];
    /** @type {TypeLink[]} */
    this.typeLinks = [];
    /** @type {string[]} */
    this.sourceNames = [];
    /** @type {Record<string, { x: number, y: number }>} */
    this.anchors = {};
    this.importanceMax = 1;
    this.importanceCut = 0;
    /** @type {Set<string>} */
    this.connectedIds = new Set();
    /** @type {Record<string, MindmapNode>} */
    this.byId = {};
    this.encodings = buildEncodings([]);

    /** @type {string | null} */
    this.selectedId = null;
    /** @type {string | null} */
    this.hoveredId = null;
    /** @type {string | null} */
    this.lastHoverKey = null;
    /** @type {{ x: number, y: number } | null} */
    this.lastMouse = null;
    /** @type {Set<string> | null} */
    this.focusSets = null;
    /** @type {Set<string> | null} */
    this.focusTypes = null;
    /** @type {SpotlightState | null} */
    this.spotlight = null;
    /** @type {Set<string>} */
    this.answeredIds = new Set();
    /** @type {Set<string>} */
    this.pathIds = new Set();
    /** @type {Set<string>} */
    this.pathEdgeKeys = new Set();
    /** @type {Record<string, number>} */
    this.newbornAt = {};
    /** @type {Set<string>} */
    this.visibleEntityIds = new Set();
    this.typeFadeKMax = 1.55;

    this.dragging = false;
    this.dragMoved = false;
    this.dragStart = { x: 0, y: 0 };
    this.transformStart = { x: 0, y: 0 };

    /** @type {number | null} */
    this.rafId = null;
    /** @type {ResizeObserver | null} */
    this.ro = null;

    this._bindEvents();
    this._measure();
    this._startLoop();
  }

  /**
   * @param {Object} data
   * @param {MindmapNode[]} data.entities
   * @param {MindmapLink[]} data.links
   * @param {MindmapNode[]} [data.plumbingNodes]
   * @param {Record<string, string>} [data.plumbingEntityId]
   * @param {Record<string, string>} [data.sourceColors]
   * @param {Record<string, string>} [data.typeColors]
   * @param {boolean} [data.fit]
   */
  setGraphData(data) {
    const now = performance.now();
    const prevIds = new Set(this.entities.map((e) => e.id));
    const hadEntities = this.entities.length > 0;

    this.entities = (data.entities || []).map((n) => ({ ...n }));
    this.links = (data.links || []).map((l) => ({ ...l }));
    this.plumbingNodes = (data.plumbingNodes || []).map((n) => ({ ...n }));
    this.plumbingEntityId = data.plumbingEntityId || {};

    this.byId = {};
    this.connectedIds = new Set();
    for (const n of this.entities) {
      this.byId[n.id] = n;
      if (hadEntities && !prevIds.has(n.id)) {
        this.newbornAt[n.id] = now;
      }
    }
    for (const l of this.links) {
      this.connectedIds.add(l.sourceId);
      this.connectedIds.add(l.targetId);
      const s = this.byId[l.sourceId];
      const t = this.byId[l.targetId];
      if (s && t && setsOf(s)[0] !== setsOf(t)[0]) {
        l.bridge = true;
      }
    }

    const layout = layoutGraph(this.entities, this.links);
    this.sourceNames = layout.sourceNames;
    this.anchors = layout.anchors;
    this.importanceMax = layout.importanceMax;
    this.importanceCut = topImportanceCut(this.entities);
    this.encodings = buildEncodings(this.entities, data.sourceColors, data.typeColors);

    this._rebuildTypeLayer();

    if (data.fit !== false) {
      this.fitToEntities(hadEntities);
    }
  }

  _rebuildTypeLayer() {
    /** @type {Record<string, TypeNode>} */
    const typeBuckets = {};
    for (const n of this.entities) {
      const tp = n.entityType || UNTYPED_BUCKET;
      if (!typeBuckets[tp]) {
        typeBuckets[tp] = { name: tp, members: [], sets: {} };
      }
      typeBuckets[tp].members.push(n);
      for (const s of setsOf(n)) {
        typeBuckets[tp].sets[s] = (typeBuckets[tp].sets[s] || 0) + 1;
      }
    }
    this.typeNodes = Object.values(typeBuckets);

    /** @type {Record<string, TypeLink>} */
    const linkBuckets = {};
    for (const l of this.links) {
      const s = this.byId[l.sourceId];
      const t = this.byId[l.targetId];
      if (!s || !t) continue;
      const ta = s.entityType || UNTYPED_BUCKET;
      const tb = t.entityType || UNTYPED_BUCKET;
      if (ta === tb) continue;
      const rel = l.relation || "related_to";
      const key = `${ta}␟${tb}␟${rel}`;
      if (!linkBuckets[key]) {
        linkBuckets[key] = { a: ta, b: tb, relation: rel, count: 0 };
      }
      linkBuckets[key].count += 1;
    }
    this.typeLinks = Object.values(linkBuckets);
  }

  /** @param {'type' | 'source'} mode */
  setColorMode(mode) {
    this.colorMode = mode;
  }

  /** @param {string | null} id */
  setSelectedId(id) {
    this.selectedId = id;
  }

  /** @param {Set<string> | null} sets */
  setFocusSets(sets) {
    this.focusSets = sets && sets.size > 0 ? sets : null;
  }

  /** @param {Set<string> | null} types */
  setFocusTypes(types) {
    this.focusTypes = types && types.size > 0 ? types : null;
  }

  /**
   * @param {string[]} ids
   * @param {'answer' | 'trace' | 'insight' | 'whatIf'} [source='answer']
   * @param {number} [durationMs=9000]
   */
  triggerSpotlight(ids, source = "answer", durationMs = 9000) {
    const now = performance.now();
    const set = new Set(ids);
    if (source === "answer") {
      for (const id of set) this.answeredIds.add(id);
    }
    this.spotlight = set.size > 0 ? { ids: set, startedAt: now, until: now + durationMs, source } : null;
    if (set.size > 0) {
      const matched = this.entities.filter((n) => set.has(n.id));
      if (matched.length > 0) {
        this._fitPool(matched, true);
      }
    }
  }

  /**
   * @param {string[]} nodeIds
   * @param {Array<{ fromId: string, toId: string }>} edges
   */
  setHighlightedPath(nodeIds, edges = []) {
    this.pathIds = new Set(nodeIds);
    this.pathEdgeKeys = new Set(edges.map((e) => edgeKey(e.fromId, e.toId)));
    if (nodeIds.length > 0) {
      const matched = this.entities.filter((n) => this.pathIds.has(n.id));
      if (matched.length > 0) this._fitPool(matched, true);
    }
  }

  clearHighlights() {
    this.pathIds = new Set();
    this.pathEdgeKeys = new Set();
    this.spotlight = null;
  }

  /** @param {boolean} [animate=true] */
  fitToEntities(animate = true) {
    this._fitPool(this.entities, animate);
  }

  /**
   * @param {MindmapNode[]} pool
   * @param {boolean} animate
   */
  _fitPool(pool, animate) {
    if (!pool.length) {
      this._animateTo({ x: this.width / 2, y: this.height / 2 - 20, k: 1.2 }, animate ? 500 : 0);
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of pool) {
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const k = computeFitScale(pool, this.width, this.height);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const target = {
      x: this.width / 2 - cx * k,
      y: this.height / 2 - 24 - cy * k,
      k
    };
    this._animateTo(target, animate ? 650 : 0);
  }

  /**
   * @param {number} targetLevel 0=Business, 1=Players, 2=Connections, 3=Records
   */
  goToAltimeterLevel(targetLevel) {
    if (targetLevel === 3) {
      this.plumbing = !this.plumbing;
      this.onLevelChange?.(this.level, this.plumbing);
      return;
    }
    this.plumbing = false;
    this.level = targetLevel;
    this.onLevelChange?.(targetLevel, false);

    const filtered = (this.focusSets || this.focusTypes)
      ? this.entities.filter((n) => inLens(n, this.focusSets, this.focusTypes))
      : this.entities;
    const pool = filtered.length ? filtered : this.entities;
    const k = targetLevel === 0
      ? Math.min(1, 0.8 * computeFitScale(pool, this.width, this.height))
      : targetLevel === 1 ? 1.85 : 3.4;

    let sx = 0, sy = 0, cnt = 0;
    for (const n of pool) {
      if (n.x != null && n.y != null) {
        sx += n.x;
        sy += n.y;
        cnt++;
      }
    }
    const cx = cnt ? sx / cnt : 0;
    const cy = cnt ? sy / cnt : 0;
    this._animateTo({ x: this.width / 2 - cx * k, y: this.height / 2 - cy * k, k }, 550);
  }

  /**
   * @param {number} wx
   * @param {number} wy
   */
  centerOnWorld(wx, wy) {
    const k = this.transform.k;
    this._animateTo({ x: this.width / 2 - wx * k, y: this.height / 2 - wy * k, k }, 380);
  }

  /**
   * @param {CameraTransform} target
   * @param {number} durationMs
   */
  _animateTo(target, durationMs) {
    if (durationMs <= 0 || this.reducedMotion) {
      this.anim = null;
      this._setTransform(target);
      return;
    }
    this.anim = {
      from: { ...this.transform },
      to: target,
      start: performance.now(),
      duration: durationMs
    };
  }

  /** @param {CameraTransform} t */
  _setTransform(t) {
    this.transform = t;
    let next = this.level;
    if (this.level === 0 && t.k > LEVEL_UP[0]) next = 1;
    else if (this.level === 1 && t.k < LEVEL_DOWN[0]) next = 0;
    if (next <= 1 && t.k > LEVEL_UP[1]) next = 2;
    else if (next === 2 && t.k < LEVEL_DOWN[1]) next = 1;
    if (next !== this.level) {
      this.level = next;
      this.onLevelChange?.(next, this.plumbing);
    }
  }

  _measure() {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(300, Math.floor(rect.width || this.container.clientWidth || 800));
    this.height = Math.max(260, Math.floor(rect.height || this.container.clientHeight || 540));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  _bindEvents() {
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this._measure());
      this.ro.observe(this.container);
    }

    /** @param {WheelEvent} ev */
    const onWheel = (ev) => {
      ev.preventDefault();
      this.anim = null;
      const rect = this.canvas.getBoundingClientRect();
      const ox = ev.clientX - rect.left;
      const oy = ev.clientY - rect.top;
      const factor = Math.exp(-ev.deltaY * 0.0014);
      const nextK = Math.max(0.25, Math.min(8, this.transform.k * factor));
      const scaleChange = nextK / this.transform.k;
      this._setTransform({
        x: ox - (ox - this.transform.x) * scaleChange,
        y: oy - (oy - this.transform.y) * scaleChange,
        k: nextK
      });
    };

    /** @param {MouseEvent} ev */
    const onMouseDown = (ev) => {
      if (ev.button !== 0) return;
      this.anim = null;
      this.dragging = true;
      this.dragMoved = false;
      this.dragStart = { x: ev.clientX, y: ev.clientY };
      this.transformStart = { x: this.transform.x, y: this.transform.y };
      this.canvas.style.cursor = "grabbing";
    };

    /** @param {MouseEvent} ev */
    const onMouseMove = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const ox = ev.clientX - rect.left;
      const oy = ev.clientY - rect.top;
      this.lastMouse = { x: ox, y: oy };

      if (this.dragging) {
        const dx = ev.clientX - this.dragStart.x;
        const dy = ev.clientY - this.dragStart.y;
        if (Math.hypot(dx, dy) > 3) this.dragMoved = true;
        this._setTransform({
          x: this.transformStart.x + dx,
          y: this.transformStart.y + dy,
          k: this.transform.k
        });
      }
    };

    const onMouseUp = () => {
      this.dragging = false;
      this.canvas.style.cursor = "grab";
    };

    /** @param {MouseEvent} ev */
    const onClick = (ev) => {
      if (this.dragMoved) return;
      const rect = this.canvas.getBoundingClientRect();
      const ox = ev.clientX - rect.left;
      const oy = ev.clientY - rect.top;

      // Minimap click check
      const minimapPt = this.showMinimap ? this._minimapWorldPoint(ox, oy) : null;
      if (minimapPt) {
        this.centerOnWorld(minimapPt.x, minimapPt.y);
        return;
      }

      const hit = this._hitTestScene(ox, oy);
      if (hit?.kind === "entity") {
        this.onSelectEntity?.(hit.node, ev.shiftKey);
        return;
      }
      if (hit?.kind === "type") {
        this.goToAltimeterLevel(1);
        return;
      }
      this.onBackgroundClick?.();
    };

    const onMouseLeave = () => {
      this.lastMouse = null;
      this.hoveredId = null;
      if (this.lastHoverKey !== null) {
        this.lastHoverKey = null;
        this.onHover?.(null, 0, 0);
      }
    };

    this.canvas.addEventListener("wheel", onWheel, { passive: false });
    this.canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    this.canvas.addEventListener("click", onClick);
    this.canvas.addEventListener("mouseleave", onMouseLeave);

    this._unbindEvents = () => {
      this.canvas.removeEventListener("wheel", onWheel);
      this.canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      this.canvas.removeEventListener("click", onClick);
      this.canvas.removeEventListener("mouseleave", onMouseLeave);
    };
  }

  _startLoop() {
    const tick = () => {
      this._drawFrame(performance.now());
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /** @param {number} now */
  _drawFrame(now) {
    const ctx = this.ctx;
    if (!ctx) return;

    if (this.anim) {
      const p = Math.min(1, (now - this.anim.start) / this.anim.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      this._setTransform({
        x: this.anim.from.x + (this.anim.to.x - this.anim.from.x) * ease,
        y: this.anim.from.y + (this.anim.to.y - this.anim.from.y) * ease,
        k: this.anim.from.k + (this.anim.to.k - this.anim.from.k) * ease
      });
      if (p >= 1) this.anim = null;
    }

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Deep navy radial gradient backdrop
    const grad = ctx.createRadialGradient(
      this.width * 0.5, this.height * 0.45, 40,
      this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.8
    );
    grad.addColorStop(0, "#101A33");
    grad.addColorStop(1, "#080D1B");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Ambient starfield
    const motionNow = this.reducedMotion ? 0 : now;
    for (const s of AMBIENT_STARS) {
      const driftX = (((s.x + (motionNow / DRIFT_PERIOD_MS) * s.driftSpeed) % 1) + 1) % 1;
      const sx = driftX * this.width;
      const sy = s.y * this.height;
      const twinkle = 0.5 + 0.5 * Math.sin(motionNow / TWINKLE_PERIOD_MS + s.phase);
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(126,140,166,${0.1 + 0.14 * twinkle})`;
      ctx.fill();
    }

    this.typeFadeKMax = computeTypeFadeKMax(computeFitScale(this.entities, this.width, this.height));
    const spotlightActive = this.spotlight !== null && now < this.spotlight.until;
    const instAlpha = computeInstanceAlpha(
      this.transform.k,
      this.typeFadeKMax,
      this.typeNodes.length > 0,
      spotlightActive || this.selectedId !== null
    );
    const typeAlpha = 1 - instAlpha;
    const dimmed = spotlightActive ? 0.16 : 1;
    const encoding = this.encodings[this.colorMode];
    const effectiveLevel = this.plumbing ? 3 : this.level;

    // Hover hit-testing every frame
    if (this.lastMouse && !this.dragging) {
      const overMini = this._minimapContains(this.lastMouse.x, this.lastMouse.y);
      const hit = overMini ? null : this._hitTestScene(this.lastMouse.x, this.lastMouse.y);
      this.hoveredId = hit?.kind === "entity" ? hit.node.id : null;
      const key = hit ? `${hit.kind}:${hit.kind === "entity" ? hit.node.id : hit.node.name}` : null;
      if (key !== this.lastHoverKey) {
        this.lastHoverKey = key;
        this.onHover?.(hit, this.lastMouse.x, this.lastMouse.y);
      }
    }

    // Screen-space filaments from source rail cards to cluster centroids
    if (instAlpha > 0.01 && this.getSourceCards && this.entities.length > 0) {
      this._drawFilaments(ctx, now, instAlpha);
    }

    // World-space scene
    ctx.translate(this.transform.x, this.transform.y);
    ctx.scale(this.transform.k, this.transform.k);

    this.visibleEntityIds.clear();
    this._layoutTypeNodes();

    if (effectiveLevel <= 1 && instAlpha > 0.01) {
      this._drawSourceHulls(ctx, encoding, dimmed * instAlpha);
    }

    if (typeAlpha > 0.01 && this.typeNodes.length > 0) {
      this._drawTypeModelLayer(ctx, encoding, typeAlpha, dimmed);
    }

    if (instAlpha > 0.01) {
      this._computeVisibleEntities(now);
      this._drawSemanticLinks(ctx, instAlpha, dimmed, now);
      this._drawEntities(ctx, encoding, instAlpha, dimmed, now);
    }

    if (effectiveLevel === 3) {
      this._drawPlumbingLayer(ctx);
    }

    ctx.restore();

    // Screen-space minimap
    if (this.showMinimap) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._drawMinimap(ctx, encoding);
      ctx.restore();
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} now
   * @param {number} layerAlpha
   */
  _drawFilaments(ctx, now, layerAlpha) {
    const cards = this.getSourceCards?.();
    if (!cards) return;
    const canvasRect = this.canvas.getBoundingClientRect();
    /** @type {Record<string, { sx: number, sy: number, n: number }>} */
    const sums = {};
    for (const e of this.entities) {
      if (e.x == null || e.y == null) continue;
      if (this.focusTypes && !this.focusTypes.has(e.entityType || UNTYPED_BUCKET)) continue;
      for (const s of setsOf(e)) {
        if (!sums[s]) sums[s] = { sx: 0, sy: 0, n: 0 };
        sums[s].sx += e.x;
        sums[s].sy += e.y;
        sums[s].n += 1;
      }
    }

    for (const [name, el] of Object.entries(cards)) {
      if (!el) continue;
      if (this.focusSets && !this.focusSets.has(name)) continue;
      const bucket = sums[name];
      const anchor = bucket ? { x: bucket.sx / bucket.n, y: bucket.sy / bucket.n } : this.anchors[name];
      if (!anchor) continue;

      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cx = this.transform.x + anchor.x * this.transform.k;
      const cy = this.transform.y + anchor.y * this.transform.k;
      const cardCenterX = (r.left + r.right) / 2 - canvasRect.left;
      const x0 = cx >= cardCenterX ? r.right - canvasRect.left : r.left - canvasRect.left;
      const y0 = r.top - canvasRect.top + r.height / 2;
      if (y0 < 0 || y0 > this.height) continue;

      const dir = cx >= x0 ? 1 : -1;
      const offset = Math.min(105, Math.abs(cx - x0) / 2.2) * dir;
      const c1x = x0 + offset;
      const c1y = y0;
      const c2x = cx - offset;
      const c2y = cy;

      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, cx, cy);
      ctx.strokeStyle = `rgba(126,140,166,${0.2 * layerAlpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!this.reducedMotion) {
        const seed = hashSeed(name);
        for (let p = 0; p < 2; p++) {
          const t = ((now / 2600 + p * 0.5 + seed) % 1 + 1) % 1;
          const px = cubicBez(x0, c1x, c2x, cx, t);
          const py = cubicBez(y0, c1y, c2y, cy, t);
          ctx.beginPath();
          ctx.arc(px, py, 1.6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(67,217,232,${0.55 * (1 - t) * layerAlpha})`;
          ctx.fill();
        }
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} encoding
   * @param {number} dimmed
   */
  _drawSourceHulls(ctx, encoding, dimmed) {
    ctx.textAlign = "center";
    const names = this.focusSets ? [...this.focusSets] : this.sourceNames;
    for (const name of names) {
      const members = this.entities.filter((n) =>
        setsOf(n).includes(name) &&
        (!this.focusTypes || this.focusTypes.has(n.entityType || UNTYPED_BUCKET)) &&
        n.x != null && n.y != null
      );
      if (members.length < 2) continue;

      const pad = 34;
      /** @type {Array<[number, number]>} */
      const pts = [];
      for (const n of members) {
        const rad = (n._r ?? 6) + pad;
        for (let a = 0; a < 8; a++) {
          pts.push([
            (n.x ?? 0) + Math.cos((a * Math.PI) / 4) * rad,
            (n.y ?? 0) + Math.sin((a * Math.PI) / 4) * rad
          ]);
        }
      }
      const hull = polygonHull(pts);
      if (!hull) continue;
      const rgb = hexToRgb(encoding.sourceColor(name));

      ctx.beginPath();
      for (let i = 0; i < hull.length; i++) {
        const p = hull[i];
        const q = hull[(i + 1) % hull.length];
        const mx = (p[0] + q[0]) / 2;
        const my = (p[1] + q[1]) / 2;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(p[0], p[1], mx, my);
      }
      const p0 = hull[0];
      const p1 = hull[1 % hull.length];
      ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
      ctx.closePath();

      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${0.06 * dimmed})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${0.22 * dimmed})`;
      ctx.lineWidth = 1 / this.transform.k;
      ctx.stroke();

      let topY = Infinity;
      let sumX = 0;
      for (const p of hull) if (p[1] < topY) topY = p[1];
      for (const m of members) sumX += m.x ?? 0;
      const fontSize = Math.max(11 / Math.sqrt(this.transform.k), 10 / this.transform.k);
      ctx.font = `600 ${fontSize}px sans-serif`;
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${0.85 * dimmed})`;
      ctx.fillText(truncate(name, 60), sumX / members.length, topY - 12);
    }
  }

  _layoutTypeNodes() {
    const hasLens = Boolean(this.focusSets || this.focusTypes);
    for (const tn of this.typeNodes) {
      const visible = hasLens ? tn.members.filter((m) => inLens(m, this.focusSets, this.focusTypes)) : tn.members;
      tn._visible = visible;
      const pool = visible.length ? visible : tn.members;
      let sx = 0, sy = 0;
      for (const m of pool) {
        sx += m.x ?? 0;
        sy += m.y ?? 0;
      }
      tn.x = pool.length ? sx / pool.length : 0;
      tn.y = pool.length ? sy / pool.length : 0;
      tn._r = 14 + 7 * Math.log2(1 + (visible.length || tn.members.length));
    }

    for (let pass = 0; pass < 12; pass++) {
      for (let i = 0; i < this.typeNodes.length; i++) {
        for (let j = i + 1; j < this.typeNodes.length; j++) {
          const a = this.typeNodes[i];
          const b = this.typeNodes[j];
          const dx = (b.x ?? 0) - (a.x ?? 0);
          const dy = (b.y ?? 0) - (a.y ?? 0);
          const dist = Math.hypot(dx, dy) || 1;
          const min = (a._r ?? 20) + (b._r ?? 20) + 46;
          if (dist < min) {
            const push = (min - dist) / 2;
            const ux = dx / dist;
            const uy = dy / dist;
            a.x = (a.x ?? 0) - ux * push;
            a.y = (a.y ?? 0) - uy * push;
            b.x = (b.x ?? 0) + ux * push;
            b.y = (b.y ?? 0) + uy * push;
          }
        }
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} encoding
   * @param {number} typeAlpha
   * @param {number} dimmed
   */
  _drawTypeModelLayer(ctx, encoding, typeAlpha, dimmed) {
    const hasLens = Boolean(this.focusSets || this.focusTypes);
    ctx.textAlign = "center";
    /** @type {Record<string, TypeNode>} */
    const byName = {};
    for (const tn of this.typeNodes) byName[tn.name] = tn;

    const k = this.transform.k;
    /** @param {number} base */
    const worldSize = (base) => Math.max(base / Math.sqrt(k), MIN_LABEL_SCREEN_PX / k);

    /** @type {Record<string, TypeLink[]>} */
    const pairs = {};
    for (const tl of this.typeLinks) {
      const key = [tl.a, tl.b].sort().join("␟");
      (pairs[key] = pairs[key] || []).push(tl);
    }
    const pairCount = Object.keys(pairs).length;
    const densityFade = pairCount > 10 ? Math.max(0.2, 10 / pairCount) : 1;

    for (const fullGroup of Object.values(pairs)) {
      const group = [...fullGroup].sort((x, y) => y.count - x.count);
      group.forEach((tl, idx) => {
        const a = byName[tl.a];
        const b = byName[tl.b];
        if (!a || !b || a.x == null || b.x == null || a.y == null || b.y == null) return;
        if (hasLens && (!a._visible?.length || !b._visible?.length)) return;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const bow = (idx % 2 === 0 ? 1 : -1) * (0.1 + Math.floor(idx / 2) * 0.14);
        const mx = (a.x + b.x) / 2 - dy * bow;
        const my = (a.y + b.y) / 2 + dx * bow;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.strokeStyle = `rgba(126,140,166,${0.5 * typeAlpha * dimmed * densityFade})`;
        ctx.lineWidth = Math.min(3, 1 + tl.count * 0.4) / k;
        ctx.stroke();

        const br = b._r || 20;
        const ang = Math.atan2(b.y - my, b.x - mx);
        const ax2 = b.x - Math.cos(ang) * (br + 4);
        const ay2 = b.y - Math.sin(ang) * (br + 4);
        ctx.beginPath();
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(ax2 - Math.cos(ang - 0.45) * 7, ay2 - Math.sin(ang - 0.45) * 7);
        ctx.lineTo(ax2 - Math.cos(ang + 0.45) * 7, ay2 - Math.sin(ang + 0.45) * 7);
        ctx.closePath();
        ctx.fillStyle = `rgba(126,140,166,${0.6 * typeAlpha * dimmed * densityFade})`;
        ctx.fill();

        if (idx < 3) {
          const text = String(tl.relation).replace(/_/g, " ");
          const [lx, ly] = quadraticPoint(a.x, a.y, mx, my, b.x, b.y, 0.5);
          const fSize = worldSize(10.5);
          ctx.font = `500 ${fSize}px ui-monospace, monospace`;
          const tw = ctx.measureText(text).width;
          ctx.globalAlpha = typeAlpha * dimmed * densityFade;
          ctx.fillStyle = "rgba(14,21,38,0.88)";
          ctx.beginPath();
          ctx.roundRect(lx - tw / 2 - 5, ly - fSize, tw + 10, fSize + 4, 7);
          ctx.fill();
          ctx.fillStyle = "rgba(233,238,246,0.85)";
          ctx.fillText(text, lx, ly);
          ctx.globalAlpha = 1;
        }
      });
    }

    for (const tn of this.typeNodes) {
      if (tn.x == null || tn.y == null) continue;
      if (hasLens && !tn._visible?.length) continue;
      const rgb = hexToRgb(encoding.typeFill(tn.sets, this.focusSets, tn.name));
      const r = tn._r || 20;
      ctx.globalAlpha = typeAlpha * dimmed;
      ctx.beginPath();
      ctx.arc(tn.x, tn.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.28)`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.9)`;
      ctx.lineWidth = 1.6 / k;
      ctx.stroke();

      const nameSize = worldSize(15);
      const recordSize = worldSize(11);
      ctx.font = `700 ${nameSize}px sans-serif`;
      ctx.fillStyle = `rgba(233,238,246,${typeAlpha})`;
      ctx.fillText(truncate(tn.name, 44), tn.x, tn.y + r + nameSize + 2);
      ctx.font = `500 ${recordSize}px sans-serif`;
      ctx.fillStyle = `rgba(126,140,166,${typeAlpha})`;
      const shown = tn._visible?.length || tn.members.length;
      ctx.fillText(`${shown}`, tn.x, tn.y + r + nameSize + recordSize + 6);
      ctx.globalAlpha = 1;
    }
  }

  /** @param {number} now */
  _computeVisibleEntities(now) {
    const spotIds = this.spotlight && now < this.spotlight.until ? this.spotlight.ids : null;
    const showAll = (this.plumbing ? 3 : this.level) >= 1;
    for (const n of this.entities) {
      if (n.x == null || n.y == null) continue;
      const inSpot = spotIds?.has(n.id) ?? false;
      if (!inLens(n, this.focusSets, this.focusTypes) && !inSpot) continue;
      if (!showAll && (n.importance || 0) < this.importanceCut && !inSpot) continue;
      this.visibleEntityIds.add(n.id);
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   * @param {number} dimmed
   * @param {number} now
   */
  _drawSemanticLinks(ctx, alpha, dimmed, now) {
    const spotIds = this.spotlight && now < this.spotlight.until ? this.spotlight.ids : null;
    const densityFade = computeLinkDensityFade(this.links.length);
    const k = this.transform.k;
    let drawnEdgeLabels = 0;

    for (const l of this.links) {
      const s = this.byId[l.sourceId];
      const t = this.byId[l.targetId];
      if (!s || !t || s.x == null || t.x == null || s.y == null || t.y == null) continue;
      if (!this.visibleEntityIds.has(s.id) || !this.visibleEntityIds.has(t.id)) continue;

      const structural = isTabularStructureLink(s, t);
      const inSpot = spotIds ? spotIds.has(s.id) && spotIds.has(t.id) : false;
      const touchesSelected = this.selectedId !== null && (s.id === this.selectedId || t.id === this.selectedId);
      const touchesHovered = this.hoveredId !== null && (s.id === this.hoveredId || t.id === this.hoveredId);
      const inPath = this.pathEdgeKeys.has(edgeKey(l.sourceId, l.targetId));
      const highlighted = inPath || inSpot || touchesSelected;
      const focusDim = this.selectedId !== null && !highlighted ? 0.25 : 1;

      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const mx = (s.x + t.x) / 2 - dy * 0.12;
      const my = (s.y + t.y) / 2 + dx * 0.12;

      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(mx, my, t.x, t.y);
      ctx.globalAlpha = highlighted ? 1 : alpha * densityFade * focusDim;

      if (inPath) {
        ctx.strokeStyle = "#56DB7D";
        ctx.lineWidth = 2 / k;
      } else if (inSpot) {
        ctx.strokeStyle = "#F5A83C";
        ctx.lineWidth = 1.8 / k;
      } else if (touchesSelected) {
        ctx.strokeStyle = "#E9EEF6";
        ctx.lineWidth = 1.8 / k;
      } else if (l.bridge) {
        ctx.strokeStyle = `rgba(233,238,246,${0.42 * dimmed})`;
        ctx.lineWidth = 1.4 / k;
      } else {
        ctx.strokeStyle = `rgba(126,140,166,${0.42 * dimmed})`;
        ctx.lineWidth = 1.1 / k;
      }

      if (structural) {
        ctx.setLineDash([3 / k, 4 / k]);
        if (!highlighted) {
          ctx.globalAlpha *= 0.45;
          ctx.lineWidth = 0.8 / k;
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);

      const span = Math.hypot(dx, dy) * k;
      const showEdgeLabel = Boolean(l.relation) && (
        inPath ||
        (touchesSelected && (touchesHovered || span >= 90) && drawnEdgeLabels < 6)
      );
      if (showEdgeLabel) {
        drawnEdgeLabels++;
        const [lx, ly] = quadraticPoint(s.x, s.y, mx, my, t.x, t.y, 0.5);
        const fontSize = 10 / Math.sqrt(k);
        const label = String(l.relation).replace(/_/g, " ");
        ctx.textAlign = "center";
        ctx.font = `500 ${fontSize}px ui-monospace, monospace`;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(14,21,38,0.88)";
        ctx.beginPath();
        ctx.roundRect(lx - tw / 2 - 5, ly - fontSize, tw + 10, fontSize + 4, 7);
        ctx.fill();
        ctx.fillStyle = "rgba(233,238,246,0.92)";
        ctx.fillText(label, lx, ly);
      }

      if (!structural && !this.reducedMotion && this.links.length <= DENSE_LINK_THRESHOLD) {
        const travelT = ((now / PARTICLE_TRAVEL_MS + hashSeed(l.sourceId + l.targetId)) % 1 + 1) % 1;
        const [px, py] = quadraticPoint(s.x, s.y, mx, my, t.x, t.y, travelT);
        ctx.globalAlpha = ctx.globalAlpha * Math.sin(travelT * Math.PI);
        ctx.beginPath();
        ctx.arc(px, py, 1.3 / k, 0, Math.PI * 2);
        ctx.fillStyle = inPath ? "#56DB7D" : inSpot ? "#F5A83C" : touchesSelected ? "#E9EEF6" : "#43D9E8";
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} encoding
   * @param {number} alpha
   * @param {number} dimmed
   * @param {number} now
   */
  _drawEntities(ctx, encoding, alpha, dimmed, now) {
    const spotIds = this.spotlight && now < this.spotlight.until ? this.spotlight.ids : null;
    const effectiveLevel = this.plumbing ? 3 : this.level;
    const k = this.transform.k;

    /** @type {Set<string> | null} */
    let neighborIds = null;
    if (this.selectedId) {
      neighborIds = new Set([this.selectedId]);
      for (const l of this.links) {
        if (l.sourceId === this.selectedId) neighborIds.add(l.targetId);
        else if (l.targetId === this.selectedId) neighborIds.add(l.sourceId);
      }
    }

    /** @type {Array<{ key: string, x: number, y: number, width: number, height: number, priority: number }>} */
    const candidates = [];
    /** @type {Record<string, { text: string, x: number, y: number, fontSize: number, fade: number }>} */
    const labelMeta = {};
    /** @type {Array<{ x1: number, y1: number, x2: number, y2: number }>} */
    const nodeBoxes = [];

    for (const n of this.entities) {
      if (!this.visibleEntityIds.has(n.id) || n.x == null || n.y == null) continue;
      const bornAt = this.newbornAt[n.id];
      let bornAlpha = 1;
      let scale = 1;
      if (!this.reducedMotion && bornAt !== undefined && now < bornAt + NEWBORN_FADE_MS) {
        const t = Math.max(0, (now - bornAt) / NEWBORN_FADE_MS);
        bornAlpha = t;
        scale = Math.min(1, t);
      }

      const inSpot = spotIds?.has(n.id) ?? false;
      const isSpot = !spotIds || spotIds.has(n.id);
      const inFocus = !this.selectedId || n.id === this.selectedId ||
        (neighborIds?.has(n.id) ?? false) || this.pathIds.has(n.id);
      const fade = (spotIds ? (isSpot ? 1 : dimmed) : 1) * alpha * bornAlpha * (inFocus ? 1 : 0.15);

      const breathe = this.reducedMotion ? 1 : 1 + 0.045 * Math.sin(now / 1400 + hashPhase(n.id));
      const r = Math.max(visualRadius(n.importance || 0, this.importanceMax), MIN_NODE_SCREEN_PX / k) * breathe * scale;
      n._rVisual = r;
      nodeBoxes.push({ x1: n.x - r, y1: n.y - r, x2: n.x + r, y2: n.y + r });

      if (inSpot) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 6 / k, 0, Math.PI * 2);
        ctx.strokeStyle = "#F5A83C";
        ctx.lineWidth = 2 / k;
        ctx.stroke();
      }

      if (!this.reducedMotion && bornAt !== undefined && now - bornAt >= 0 && now - bornAt < 1200) {
        const elapsed = now - bornAt;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 4 + elapsed / 90, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(67,217,232,${1 - elapsed / 1200})`;
        ctx.lineWidth = 1.2 / k;
        ctx.stroke();
      }

      const sets = setsOf(n);
      ctx.beginPath();
      traceEntityShape(ctx, n, n.x, n.y, r);
      ctx.globalAlpha = fade;
      ctx.fillStyle = encoding.entityFill(sets, n.entityType);
      ctx.fill();

      const ringColor = encoding.entityRing(sets);
      if (ringColor) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 2.2 / k, 0, Math.PI * 2);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1.6 / k;
        ctx.stroke();
      }

      if (effectiveLevel >= 1 && this.answeredIds.has(n.id)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 1.4 / k, 0, Math.PI * 2);
        ctx.setLineDash([2.4 / k, 2 / k]);
        ctx.strokeStyle = "rgba(67,217,232,0.85)";
        ctx.lineWidth = 1.4 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (effectiveLevel >= 1 && !this.connectedIds.has(n.id)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 0.7 / k, 0, Math.PI * 2);
        ctx.setLineDash([1.5 / k, 2.5 / k]);
        ctx.strokeStyle = "rgba(126,140,166,0.6)";
        ctx.lineWidth = 1 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (this.pathIds.has(n.id) && n.id !== this.selectedId) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 3.6 / k, 0, Math.PI * 2);
        ctx.strokeStyle = "#56DB7D";
        ctx.lineWidth = 1.8 / k;
        ctx.stroke();
      }

      if (n.id === this.selectedId || n.id === this.hoveredId) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 6 / k, 0, Math.PI * 2);
        ctx.lineWidth = (n.id === this.selectedId ? 2.5 : 1) / k;
        ctx.strokeStyle = "#E9EEF6";
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const labeled = effectiveLevel >= 1
        ? !n.isUnnamed
        : Boolean(n.labelPriority) || (n.importance || 0) >= this.importanceCut * 1.4;
      if (!labeled || n.isUnnamed || bornAlpha < 1 || !n.name) continue;

      const baseFontSize = Math.max(10, Math.min(16, 10 + 6 * ((n.importance || 0) / this.importanceMax)));
      const fontSize = Math.max(baseFontSize / Math.sqrt(k), MIN_LABEL_SCREEN_PX / k);
      ctx.font = `600 ${fontSize}px sans-serif`;
      const text = truncate(n.name, 44);
      const width = ctx.measureText(text).width;
      const y = n.y + r + fontSize + 2;
      const priority = n.id === this.selectedId || n.id === this.hoveredId || this.pathIds.has(n.id)
        ? Infinity
        : n.importance || 0;
      candidates.push({ key: n.id, x: n.x, y, width, height: fontSize, priority });
      labelMeta[n.id] = { text, x: n.x, y, fontSize, fade };
    }

    const accepted = pickNonOverlappingLabels(candidates, nodeBoxes);
    ctx.textAlign = "center";
    for (const key of accepted) {
      const m = labelMeta[key];
      ctx.font = `600 ${m.fontSize}px sans-serif`;
      ctx.lineWidth = m.fontSize * 0.28;
      ctx.strokeStyle = `rgba(14,21,38,${0.85 * m.fade})`;
      ctx.strokeText(m.text, m.x, m.y);
      ctx.fillStyle = `rgba(233,238,246,${0.92 * m.fade})`;
      ctx.fillText(m.text, m.x, m.y);
    }
  }

  /** @param {CanvasRenderingContext2D} ctx */
  _drawPlumbingLayer(ctx) {
    let cx = 0, cy = 0, count = 0, maxR = 0;
    for (const e of this.entities) {
      if (e.x == null || e.y == null) continue;
      cx += e.x;
      cy += e.y;
      count++;
    }
    if (count) {
      cx /= count;
      cy /= count;
    }
    for (const e of this.entities) {
      if (e.x == null || e.y == null) continue;
      maxR = Math.max(maxR, Math.hypot(e.x - cx, e.y - cy));
    }
    const unlinkedRingR = maxR + 120;
    const k = this.transform.k;

    ctx.globalAlpha = 0.55;
    for (const n of this.plumbingNodes) {
      const anchor = this.byId[this.plumbingEntityId[n.id]];
      const passesSets = !this.focusSets || setsOf(n).some((s) => this.focusSets?.has(s));
      const passesTypes = !this.focusTypes || !anchor || this.focusTypes.has(anchor.entityType || UNTYPED_BUCKET);
      if (!passesSets || !passesTypes) continue;

      const phase = hashPhase(n.id);
      let px, py;
      if (anchor && anchor.x != null && anchor.y != null) {
        const orbit = 22 + (anchor._r ?? 5) + ((phase * 5) % 1) * 26;
        px = anchor.x + Math.cos(phase) * orbit;
        py = anchor.y + Math.sin(phase) * orbit;
        ctx.setLineDash([2 / k, 3 / k]);
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(px, py);
        ctx.strokeStyle = "rgba(91,104,128,0.4)";
        ctx.lineWidth = 0.7 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        px = cx + Math.sin(phase) * unlinkedRingR;
        py = cy + Math.cos(phase * 7) * unlinkedRingR * 0.75;
      }
      ctx.beginPath();
      ctx.arc(px, py, 3 / Math.sqrt(k), 0, Math.PI * 2);
      ctx.fillStyle = "#5B6880";
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _minimapRect() {
    return {
      x: this.width - MINIMAP_W - MINIMAP_MARGIN,
      y: this.height - MINIMAP_H - MINIMAP_BOTTOM_MARGIN,
      w: MINIMAP_W,
      h: MINIMAP_H
    };
  }

  /** @param {number} mx @param {number} my */
  _minimapContains(mx, my) {
    if (this.entities.length < 2) return false;
    const r = this._minimapRect();
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
  }

  _minimapProjection() {
    const visible = this.entities.filter((n) => this.visibleEntityIds.has(n.id) && n.x != null && n.y != null);
    const pool = visible.length >= 2 ? visible : this.entities;
    if (pool.length < 2) return null;

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of pool) {
      if (n.x == null || n.y == null) continue;
      if (n.x < x0) x0 = n.x;
      if (n.x > x1) x1 = n.x;
      if (n.y < y0) y0 = n.y;
      if (n.y > y1) y1 = n.y;
    }
    if (x0 === Infinity) return null;
    x0 -= BOUNDS_PAD; y0 -= BOUNDS_PAD; x1 += BOUNDS_PAD; y1 += BOUNDS_PAD;
    const rect = this._minimapRect();
    const scale = Math.min(rect.w / (x1 - x0 || 1), rect.h / (y1 - y0 || 1));
    return {
      pool,
      rect,
      x0,
      y0,
      scale,
      ox: rect.x + (rect.w - (x1 - x0) * scale) / 2,
      oy: rect.y + (rect.h - (y1 - y0) * scale) / 2
    };
  }

  /** @param {number} mx @param {number} my */
  _minimapWorldPoint(mx, my) {
    if (!this._minimapContains(mx, my)) return null;
    const p = this._minimapProjection();
    if (!p) return null;
    return {
      x: p.x0 + (mx - p.ox) / p.scale,
      y: p.y0 + (my - p.oy) / p.scale
    };
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} encoding
   */
  _drawMinimap(ctx, encoding) {
    const p = this._minimapProjection();
    if (!p) return;
    const r = p.rect;

    ctx.fillStyle = "rgba(20,29,51,0.92)";
    ctx.strokeStyle = "rgba(67,217,232,0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    ctx.stroke();

    for (const n of p.pool) {
      if (n.x == null || n.y == null) continue;
      const px = p.ox + (n.x - p.x0) * p.scale;
      const py = p.oy + (n.y - p.y0) * p.scale;
      ctx.fillStyle = encoding.entityFill(setsOf(n), n.entityType);
      ctx.globalAlpha = 0.85;
      ctx.fillRect(px - 1, py - 1, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;

    const vx = p.ox + ((0 - this.transform.x) / this.transform.k - p.x0) * p.scale;
    const vy = p.oy + ((0 - this.transform.y) / this.transform.k - p.y0) * p.scale;
    const vw = (this.width / this.transform.k) * p.scale;
    const vh = (this.height / this.transform.k) * p.scale;
    const cx = Math.max(r.x + 1, vx);
    const cy = Math.max(r.y + 1, vy);
    const cw = Math.min(r.x + r.w - 1, vx + vw) - cx;
    const ch = Math.min(r.y + r.h - 1, vy + vh) - cy;
    if (cw > 0 && ch > 0) {
      ctx.strokeStyle = "rgba(67,217,232,0.85)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, cy, cw, ch);
    }
  }

  /**
   * @param {number} ox
   * @param {number} oy
   * @returns {{ kind: 'entity' | 'type', node: any } | null}
   */
  _hitTestScene(ox, oy) {
    const mx = (ox - this.transform.x) / this.transform.k;
    const my = (oy - this.transform.y) / this.transform.k;
    const spotlightActive = this.spotlight !== null && performance.now() < this.spotlight.until;

    if (this.transform.k < this.typeFadeKMax && !spotlightActive && this.typeNodes.length > 0) {
      let bestType = null;
      let bestDist = Infinity;
      for (const tn of this.typeNodes) {
        if (tn.x == null || tn.y == null) continue;
        const d = Math.hypot(tn.x - mx, tn.y - my);
        if (d < (tn._r || 20) + 8 && d < bestDist) {
          bestType = tn;
          bestDist = d;
        }
      }
      if (bestType) return { kind: "type", node: bestType };
    }

    const threshold = 18 / this.transform.k;
    if (this.hoveredId) {
      const cur = this.byId[this.hoveredId];
      if (cur && this.visibleEntityIds.has(cur.id) && cur.x != null && cur.y != null) {
        const d = Math.hypot(cur.x - mx, cur.y - my);
        if (d < (cur._rVisual ?? cur._r ?? 5) + threshold) {
          return { kind: "entity", node: cur };
        }
      }
    }

    let best = null;
    let bestDist = threshold;
    for (const n of this.entities) {
      if (!this.visibleEntityIds.has(n.id) || n.x == null || n.y == null) continue;
      const d = Math.hypot(n.x - mx, n.y - my);
      if (d < (n._rVisual ?? n._r ?? 5) + bestDist && d < (best ? bestDist : Infinity)) {
        best = n;
        bestDist = d;
      }
    }
    return best ? { kind: "entity", node: best } : null;
  }

  destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.ro?.disconnect();
    this._unbindEvents?.();
  }
}
