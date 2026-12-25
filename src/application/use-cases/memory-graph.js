// src/application/use-cases/memory-graph.js
// Application use cases for Knowledge Graph summaries, modes, governance projection,
// shortest path trace, and impact neighborhood analysis.

/**
 * @param {{ graphQuery: import('../ports/memory.port.js').GraphQueryPort }} deps
 * @param {{ organizationId: string }} input
 */
export async function getGraphSummaryUseCase({ graphQuery }, { organizationId }) {
  return graphQuery.getBrainsSummary(organizationId);
}

/**
 * @param {{ graphQuery: import('../ports/memory.port.js').GraphQueryPort }} deps
 * @param {{ organizationId: string, datasetId?: string | null, maxNodes?: number, mode?: string }} input
 */
export async function getDatasetGraphUseCase({ graphQuery }, { organizationId, datasetId = null, maxNodes = 1000, mode = "business" }) {
  const boundedMax = Math.max(1, Math.min(2000, Number.isFinite(maxNodes) ? Math.floor(maxNodes) : 1000));
  return graphQuery.getDatasetGraph({
    organizationId,
    datasetId,
    maxNodes: boundedMax,
    mode
  });
}

/**
 * @param {{ graphQuery: import('../ports/memory.port.js').GraphQueryPort }} deps
 * @param {{ organizationId: string }} input
 */
export async function getGovernanceGraphUseCase({ graphQuery }, { organizationId }) {
  return graphQuery.getGovernanceGraph(organizationId);
}

/**
 * @param {{ graphQuery: import('../ports/memory.port.js').GraphQueryPort }} deps
 * @param {{ organizationId: string, datasetId: string, fromId: string, toId: string, maxHops?: number }} input
 */
export async function traceShortestPathUseCase({ graphQuery }, { organizationId, datasetId, fromId, toId, maxHops = 4 }) {
  const boundedHops = Math.max(1, Math.min(4, Number.isFinite(maxHops) ? Math.floor(maxHops) : 4));
  return graphQuery.traceShortestPath({
    organizationId,
    datasetId,
    fromId,
    toId,
    maxHops: boundedHops
  });
}

/**
 * @param {{ graphQuery: import('../ports/memory.port.js').GraphQueryPort }} deps
 * @param {{ organizationId: string, nodeId: string, maxHops?: number }} input
 */
export async function getImpactNeighborhoodUseCase({ graphQuery }, { organizationId, nodeId, maxHops = 3 }) {
  const boundedHops = Math.max(1, Math.min(3, Number.isFinite(maxHops) ? Math.floor(maxHops) : 3));
  return graphQuery.getImpactNeighborhood({
    organizationId,
    nodeId,
    maxHops: boundedHops
  });
}
