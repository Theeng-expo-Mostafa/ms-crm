// tests/unit/memory-domain.test.js
// Unit tests for pure Memory & GraphRAG domain logic (Spec 004).

import test from "node:test";
import assert from "node:assert/strict";
import {
  chunkText,
  extractEntitiesAndEdges,
  estimateTokens,
  estimateCostUsd,
  deterministicShortTag
} from "../../src/domain/memory/chunker.js";
import {
  normalizeGraphMode,
  selectNodeIdsForMode,
  classifyNodeShape,
  pickDeterministicColor,
  computeCoverage,
  computeEstimatedSavings
} from "../../src/domain/memory/metrics.js";

test("Domain Memory: deterministic chunking respects boundaries and overlap", () => {
  const paragraph = "سياسة الاسترجاع لباقة الأعمال تشمل دعماً على مدار الساعة عبر واتساب. ".repeat(30);
  const chunks = chunkText(`${paragraph}\n\n# Pricing\nOur Enterprise plan costs 500 USD per month with full SLA.`, {
    maxChars: 500,
    overlapChars: 80
  });
  assert.ok(chunks.length >= 2, "Expected multiple chunks for long text");
  assert.equal(chunks[0].ordinal, 0);
  assert.equal(chunks[1].ordinal, 1);
  for (const ch of chunks) {
    assert.ok(ch.body.length > 0 && ch.body.length <= 500);
    assert.ok(ch.tokenCount > 0);
  }
  assert.deepEqual(chunkText("   "), []);
});

test("Domain Memory: bilingual Arabic/English entity & semantic edge extraction", () => {
  const chunks = chunkText(
    "شركة أكمي تستخدم نظام WhatsApp للتواصل مع العملاء حول باقة الأعمال.\n\n# Pricing Policy\nEnterprise SLA covers 24/7 support and PostgreSQL backups."
  );
  const { entities, edges } = extractEntitiesAndEdges(chunks);
  assert.ok(entities.length >= 3, "Expected >= 3 extracted entities");
  assert.ok(edges.length >= 1, "Expected semantic co-occurrence edges");

  const labels = entities.map((e) => e.label.toLowerCase());
  assert.ok(labels.some((l) => l.includes("whatsapp")), "Expected WhatsApp entity");
  assert.ok(labels.some((l) => l.includes("pricing")), "Expected Pricing entity");
  for (const edge of edges) {
    assert.ok(edge.weight >= 0 && edge.weight <= 1);
    assert.equal(edge.edgeClass, "semantic");
  }
});

test("Domain Memory: deterministic token, cost, coverage, and estimated savings math", () => {
  const tok = estimateTokens("مرحباً بكم في منصة MS - CRM للذاكرة المعرفية");
  assert.ok(tok >= 6);
  assert.equal(estimateTokens(""), 0);
  assert.ok(estimateCostUsd(1000, 500) > 0);

  const cov = computeCoverage(6, 10);
  assert.deepEqual(cov, { indexedChunks: 6, totalChunks: 10, percent: 60 });
  assert.equal(computeCoverage(0, 0).percent, 100);
  assert.equal(computeCoverage(25, 10).percent, 100);

  const savings = computeEstimatedSavings({
    totalChunkTokens: 5000,
    sessionCount: 4,
    totalTokensIn: 2000,
    totalTokensOut: 800
  });
  assert.equal(savings.isEstimated, true);
  assert.equal(savings.label, "estimated");
  assert.equal(savings.savedTokens, 18000);
  assert.ok(savings.estimatedCostSavedUsd > 0);
  assert.ok(savings.actualCostUsd > 0);

  assert.equal(deterministicShortTag("abc"), deterministicShortTag("abc"));
  assert.notEqual(deterministicShortTag("abc"), deterministicShortTag("abd"));
});

test("Domain Memory: graph mode classification, shapes, and colors", () => {
  assert.equal(normalizeGraphMode("PLAYERS"), "players");
  assert.equal(normalizeGraphMode("unknown"), "business");

  const sampleNodes = [
    { id: "1", nodeKind: "entity", entityType: "Organization" },
    { id: "2", nodeKind: "entity", entityType: "Concept" },
    { id: "3", nodeKind: "document", entityType: "Document" },
    { id: "4", nodeKind: "chunk", entityType: "Chunk" }
  ];

  const biz = selectNodeIdsForMode(sampleNodes, "business");
  assert.ok(biz.has("1") && biz.has("2") && biz.has("3") && !biz.has("4"));

  const players = selectNodeIdsForMode(sampleNodes, "players");
  assert.ok(players.has("1") && !players.has("2") && !players.has("4"));

  const records = selectNodeIdsForMode(sampleNodes, "records");
  assert.equal(records.size, 4);

  assert.equal(classifyNodeShape("entity", "Person"), "circle");
  assert.equal(classifyNodeShape("document", "Document"), "rectangle");
  assert.equal(classifyNodeShape("chunk", "Chunk"), "square");
  assert.equal(classifyNodeShape("entity", "Policy"), "diamond");
  assert.equal(pickDeterministicColor("Organization"), pickDeterministicColor("Organization"));
  assert.match(pickDeterministicColor("CustomType"), /^#[0-9a-f]{6}$/i);
});
