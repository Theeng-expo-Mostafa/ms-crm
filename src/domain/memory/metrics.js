// src/domain/memory/metrics.js
// Pure graph mode classification, visual node shape/color mapping, coverage, and estimated savings math.
// Clean Architecture invariant: ZERO Date.now(), ZERO node:crypto, ZERO outer-layer imports.

/** @typedef {'business' | 'players' | 'connections' | 'records'} GraphMode */
/** @typedef {'circle' | 'rectangle' | 'square' | 'diamond'} NodeShape */

const TYPE_PALETTE = [
  "#38bdf8", // cyan-sky
  "#a78bfa", // violet
  "#34d399", // emerald
  "#fbbf24", // amber
  "#f472b6", // pink
  "#60a5fa", // blue
  "#2dd4bf", // teal
  "#fb923c", // orange
  "#e879f9", // fuchsia
  "#4ade80"  // green
];

/** @type {Record<string, NodeShape>} */
const KIND_SHAPES = {
  entity: "circle",
  document: "rectangle",
  chunk: "square",
  summary: "diamond",
  context: "diamond",
  type: "diamond"
};

/** @type {Record<string, string>} */
const FIXED_TYPE_COLORS = {
  Organization: "#38bdf8",
  Person: "#a78bfa",
  Product: "#34d399",
  Policy: "#fbbf24",
  Channel: "#22d3ee",
  Domain: "#60a5fa",
  Process: "#2dd4bf",
  Value: "#fb923c",
  System: "#f472b6",
  Concept: "#818cf8",
  Entity: "#94a3b8",
  Document: "#0ea5e9",
  Chunk: "#475569",
  Role: "#f59e0b",
  Dataset: "#10b981",
  Skill: "#c084fc"
};

/**
 * Normalizes a requested graph mode to one of the four supported modes.
 * @param {string | undefined} raw
 * @returns {GraphMode}
 */
export function normalizeGraphMode(raw) {
  const mode = (raw || "business").toLowerCase();
  if (mode === "players" || mode === "connections" || mode === "records" || mode === "business") {
    return mode;
  }
  return "business";
}

/**
 * Determines whether a graph node should be included in the requested graph mode.
 * @param {{ nodeKind: string, entityType: string }} node
 * @param {GraphMode} mode
 * @returns {boolean}
 */
export function matchesGraphMode(node, mode) {
  const kind = (node.nodeKind || "entity").toLowerCase();
  const type = (node.entityType || "").toLowerCase();

  switch (mode) {
    case "players":
      return kind === "entity" && ["person", "organization", "customer", "member", "role", "channel", "team"].includes(type);
    case "connections":
      return kind === "entity" || kind === "summary" || kind === "context";
    case "records":
      return kind === "document" || kind === "chunk" || kind === "entity";
    case "business":
    default:
      return kind !== "chunk";
  }
}

/**
 * Classifies node visibility strictly by mode (filters entity types in players mode when actor types exist).
 * @param {Array<{ id: string, nodeKind: string, entityType: string }>} nodes
 * @param {GraphMode} mode
 * @returns {Set<string>}
 */
export function selectNodeIdsForMode(nodes, mode) {
  if (mode === "players") {
    const actorTypes = new Set(["person", "organization", "customer", "member", "role", "channel", "team"]);
    const players = nodes.filter((n) => n.nodeKind === "entity" && actorTypes.has((n.entityType || "").toLowerCase()));
    if (players.length > 0) return new Set(players.map((n) => n.id));
    return new Set(nodes.filter((n) => n.nodeKind === "entity").map((n) => n.id));
  }
  if (mode === "connections") {
    const picked = nodes.filter((n) => n.nodeKind === "entity" || n.nodeKind === "summary" || n.nodeKind === "context");
    return new Set((picked.length > 0 ? picked : nodes).map((n) => n.id));
  }
  if (mode === "records") {
    return new Set(nodes.map((n) => n.id));
  }
  // business mode: prefer non-chunk nodes, fallback to all if only chunks exist
  const biz = nodes.filter((n) => n.nodeKind !== "chunk");
  return new Set((biz.length > 0 ? biz : nodes).map((n) => n.id));
}

/**
 * Maps a node kind and entity type to a Canvas 2D shape.
 * @param {string} nodeKind
 * @param {string} [entityType]
 * @returns {NodeShape}
 */
export function classifyNodeShape(nodeKind, entityType) {
  const type = (entityType || "").toLowerCase();
  if (type === "value" || type === "policy" || type === "price") return "diamond";
  return KIND_SHAPES[(nodeKind || "entity").toLowerCase()] || "circle";
}

/**
 * Deterministically picks a hex color for any string key.
 * @param {string} key
 * @returns {string}
 */
export function pickDeterministicColor(key) {
  if (FIXED_TYPE_COLORS[key]) return FIXED_TYPE_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return TYPE_PALETTE[hash % TYPE_PALETTE.length];
}

/**
 * Computes memory coverage metrics for indexed vs total chunks.
 * @param {number} indexedChunks
 * @param {number} totalChunks
 * @returns {{ indexedChunks: number, totalChunks: number, percent: number }}
 */
export function computeCoverage(indexedChunks, totalChunks) {
  const safeTotal = Math.max(0, Math.floor(totalChunks || 0));
  const safeIndexed = Math.max(0, Math.min(safeTotal, Math.floor(indexedChunks || 0)));
  const percent = safeTotal === 0 ? 100 : Number(((safeIndexed / safeTotal) * 100).toFixed(1));
  return { indexedChunks: safeIndexed, totalChunks: safeTotal, percent };
}

/**
 * Computes clearly labeled estimated token & cost savings compared to stuffing raw documents into every prompt.
 *
 * @param {Object} params
 * @param {number} params.totalChunkTokens
 * @param {number} params.sessionCount
 * @param {number} params.totalTokensIn
 * @param {number} params.totalTokensOut
 * @returns {{ isEstimated: true, label: 'estimated', savedTokens: number, estimatedCostSavedUsd: number, actualCostUsd: number }}
 */
export function computeEstimatedSavings({ totalChunkTokens, sessionCount, totalTokensIn, totalTokensOut }) {
  const corpus = Math.max(0, totalChunkTokens || 0);
  const sessions = Math.max(0, sessionCount || 0);
  const inTok = Math.max(0, totalTokensIn || 0);
  const outTok = Math.max(0, totalTokensOut || 0);

  // Baseline without GraphRAG: roughly sending 100% of corpus per session vs actual retrieved tokensIn.
  const baselineTokens = corpus * Math.max(1, sessions);
  const savedTokens = Math.max(0, baselineTokens - inTok);
  const estimatedCostSavedUsd = Number(((savedTokens / 1000) * 0.00015).toFixed(4));
  const actualCostUsd = Number((((inTok / 1000) * 0.00015) + ((outTok / 1000) * 0.0006)).toFixed(4));

  return {
    isEstimated: true,
    label: "estimated",
    savedTokens,
    estimatedCostSavedUsd,
    actualCostUsd
  };
}
