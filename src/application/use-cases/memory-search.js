// src/application/use-cases/memory-search.js
// Hybrid Recall use case combining PostgreSQL bilingual FTS (GIN search_tsv),
// optional lazy vector search (MemoryVectorPort), and knowledge graph expansion (GraphQueryPort).

/**
 * @param {{
 *   memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort,
 *   graphQuery: import('../ports/memory.port.js').GraphQueryPort,
 *   vectorPort?: import('../ports/memory.port.js').MemoryVectorPort
 * }} deps
 * @param {{
 *   organizationId: string,
 *   query: string,
 *   mode?: 'text' | 'hybrid' | 'graph',
 *   datasetId?: string | null,
 *   limit?: number
 * }} input
 */
export async function searchMemoryUseCase(
  { memoryRepo, graphQuery, vectorPort },
  { organizationId, query, mode = "hybrid", datasetId = null, limit = 10 }
) {
  const startMs = Date.now();
  const cleanQuery = query.trim();
  const safeLimit = Math.max(1, Math.min(50, Number.isFinite(limit) ? Math.floor(limit) : 10));
  const safeMode = mode === "text" || mode === "graph" || mode === "hybrid" ? mode : "hybrid";
  const vectorEnabled = Boolean(vectorPort?.isEnabled());

  /** @type {Map<string, import('../ports/memory.port.js').MemorySearchHitDTO>} */
  const hitMap = new Map();
  /** @type {Array<{ id: string, label: string, entityType: string, nodeKind: string }>} */
  let graphNodes = [];
  let usedVector = false;

  // 1. Text / FTS lane (text or hybrid)
  if (safeMode === "text" || safeMode === "hybrid") {
    const ftsHits = await memoryRepo.searchChunksFts({
      organizationId,
      query: cleanQuery,
      datasetId,
      limit: safeLimit
    });
    for (const hit of ftsHits) {
      hitMap.set(hit.chunkId, { ...hit, source: "fts" });
    }
  }

  // 2. Optional lazy vector lane (hybrid only when enabled)
  if (safeMode === "hybrid" && vectorPort && vectorEnabled) {
    const vecHits = await vectorPort.searchSimilar(organizationId, datasetId, cleanQuery, safeLimit);
    if (vecHits.length > 0) {
      usedVector = true;
      const missingIds = vecHits.filter((v) => !hitMap.has(v.chunkId)).map((v) => v.chunkId);
      const extraChunks = missingIds.length > 0
        ? await memoryRepo.getChunksByIds({ organizationId, chunkIds: missingIds })
        : [];
      const extraMap = new Map(extraChunks.map((c) => [c.chunkId, c]));

      for (const vh of vecHits) {
        const existing = hitMap.get(vh.chunkId);
        if (existing) {
          existing.score = Number((existing.score + vh.score).toFixed(4));
          existing.source = "hybrid";
        } else {
          const chunk = extraMap.get(vh.chunkId);
          if (chunk) {
            hitMap.set(vh.chunkId, { ...chunk, score: Number(vh.score.toFixed(4)), source: "vector" });
          }
        }
      }
    }
  }

  // 3. Graph expansion lane (graph or hybrid)
  if (safeMode === "graph" || safeMode === "hybrid") {
    const matchedNodes = await graphQuery.findMatchingNodes({
      organizationId,
      query: cleanQuery,
      datasetId,
      limit: safeLimit
    });

    graphNodes = matchedNodes.map((n) => ({
      id: n.id,
      label: n.label,
      entityType: n.entityType,
      nodeKind: n.nodeKind
    }));

    const chunkIdsFromGraph = Array.from(
      new Set(matchedNodes.map((n) => n.sourceChunkId).filter((id) => typeof id === "string"))
    );

    const missingGraphChunks = chunkIdsFromGraph.filter((id) => !hitMap.has(id));
    if (missingGraphChunks.length > 0) {
      const extra = await memoryRepo.getChunksByIds({ organizationId, chunkIds: missingGraphChunks });
      for (const chunk of extra) {
        const relatedCitations = matchedNodes
          .filter((n) => n.sourceChunkId === chunk.chunkId)
          .map((n) => ({ nodeId: n.id, label: n.label, entityType: n.entityType }));
        hitMap.set(chunk.chunkId, {
          ...chunk,
          score: safeMode === "graph" ? 0.85 : 0.45,
          source: "graph",
          citations: relatedCitations
        });
      }
    } else if (safeMode === "hybrid") {
      for (const n of matchedNodes) {
        if (n.sourceChunkId && hitMap.has(n.sourceChunkId)) {
          const hit = /** @type {import('../ports/memory.port.js').MemorySearchHitDTO} */ (hitMap.get(n.sourceChunkId));
          hit.score = Number((hit.score + 0.15).toFixed(4));
          hit.source = "hybrid";
          if (!hit.citations.some((c) => c.nodeId === n.id)) {
            hit.citations.push({ nodeId: n.id, label: n.label, entityType: n.entityType });
          }
        }
      }
    }
  }

  const results = Array.from(hitMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, safeLimit);

  const engine = safeMode === "text"
    ? "postgres_fts"
    : safeMode === "graph"
      ? "postgres_graph"
      : usedVector
        ? "hybrid_lancedb"
        : "postgres_fts_graph";

  return {
    query: cleanQuery,
    mode: safeMode,
    datasetId,
    vectorEnabled,
    engine,
    results,
    graphNodes,
    latencyMs: Math.max(0, Date.now() - startMs)
  };
}
