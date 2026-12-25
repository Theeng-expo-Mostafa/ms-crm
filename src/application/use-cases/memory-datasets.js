// src/application/use-cases/memory-datasets.js
// Application use cases for Memory Overview, Datasets CRUD, Atomic Document Ingestion, and Chunks.

import { chunkText, extractEntitiesAndEdges, estimateTokens, deterministicShortTag } from "../../domain/memory/chunker.js";
import { computeCoverage, computeEstimatedSavings } from "../../domain/memory/metrics.js";

/**
 * Computes the 4 real PostgreSQL-backed overview widgets (no cloud upsells).
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, nowIso?: string }} input
 */
export async function getMemoryOverviewUseCase({ memoryRepo }, { organizationId, nowIso }) {
  const snap = await memoryRepo.getOverviewSnapshot({ organizationId });
  const coverage = computeCoverage(snap.indexedChunks, snap.chunks);
  const estimatedSavings = computeEstimatedSavings({
    totalChunkTokens: snap.chunkTokens,
    sessionCount: snap.sessions,
    totalTokensIn: snap.totalTokensIn,
    totalTokensOut: snap.totalTokensOut
  });

  return {
    counts: {
      datasets: snap.datasets,
      documents: snap.documents,
      chunks: snap.chunks,
      indexedChunks: snap.indexedChunks,
      pendingChunks: snap.pendingChunks,
      nodes: snap.nodes,
      edges: snap.edges,
      sessions: snap.sessions,
      skills: snap.skills,
      totalTokensIn: snap.totalTokensIn,
      totalTokensOut: snap.totalTokensOut
    },
    coverage,
    estimatedSavings,
    recentRuns: snap.recentRuns,
    asOf: nowIso || new Date().toISOString()
  };
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, q?: string, status?: string }} input
 */
export async function listDatasetsUseCase({ memoryRepo }, { organizationId, q, status }) {
  return memoryRepo.listDatasets({ organizationId, q, status });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort, publishEvent?: (orgId: string, event: string, data: any) => void }} deps
 * @param {{ organizationId: string, name: string, description?: string | null }} input
 */
export async function createDatasetUseCase({ memoryRepo, publishEvent }, { organizationId, name, description = null }) {
  const cleanName = name.trim();
  const cleanDesc = description != null ? description.trim().slice(0, 4096) || null : null;
  const dataset = await memoryRepo.createDataset({ organizationId, name: cleanName, description: cleanDesc });
  publishEvent?.(organizationId, "memory.dataset_updated", {
    resource: "memory_dataset",
    id: dataset.id,
    action: "created"
  });
  return dataset;
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort, publishEvent?: (orgId: string, event: string, data: any) => void }} deps
 * @param {{ organizationId: string, datasetId: string }} input
 */
export async function deleteDatasetUseCase({ memoryRepo, publishEvent }, { organizationId, datasetId }) {
  const result = await memoryRepo.deleteDataset({ organizationId, datasetId });
  if (!result) return null;
  publishEvent?.(organizationId, "memory.dataset_updated", {
    resource: "memory_dataset",
    id: datasetId,
    action: "deleted"
  });
  return result;
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, datasetId: string, limit: number, cursor?: [string, string] }} input
 */
export async function listDocumentsUseCase({ memoryRepo }, { organizationId, datasetId, limit, cursor }) {
  return memoryRepo.listDocuments({ organizationId, datasetId, limit, cursor });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, datasetId: string, documentId: string }} input
 */
export async function listChunksUseCase({ memoryRepo }, { organizationId, datasetId, documentId }) {
  return memoryRepo.listChunks({ organizationId, datasetId, documentId });
}

/**
 * Runs deterministic domain chunking + bilingual entity/edge extraction, then persists everything
 * in a single PostgreSQL transaction (zero dual writes).
 *
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort, publishEvent?: (orgId: string, event: string, data: any) => void }} deps
 * @param {{ organizationId: string, datasetId: string, title: string, sourceRef?: string, content: string, mimeType?: string }} input
 */
export async function ingestDocumentUseCase(
  { memoryRepo, publishEvent },
  { organizationId, datasetId, title, sourceRef, content, mimeType = "text/plain" }
) {
  const cleanTitle = title.trim().slice(0, 256);
  const cleanContent = content.trim();
  const cleanMime = (mimeType || "text/plain").trim().slice(0, 128);
  const resolvedSourceRef = sourceRef && sourceRef.trim()
    ? sourceRef.trim().slice(0, 1024)
    : `manual:${deterministicShortTag(`${cleanTitle}:${cleanContent.slice(0, 128)}`)}`;

  const chunks = chunkText(cleanContent);
  if (chunks.length === 0) {
    throw new Error("EMPTY_DOCUMENT_CONTENT");
  }
  const totalTokens = chunks.reduce((sum, ch) => sum + ch.tokenCount, 0) || estimateTokens(cleanContent);
  const { entities, edges } = extractEntitiesAndEdges(chunks);

  const result = await memoryRepo.ingestDocumentTx({
    organizationId,
    datasetId,
    title: cleanTitle,
    sourceRef: resolvedSourceRef,
    content: cleanContent,
    mimeType: cleanMime,
    totalTokens,
    chunks,
    entities,
    edges
  });

  if (!result) return null;

  publishEvent?.(organizationId, "memory.pipeline_run", {
    resource: "memory_pipeline",
    id: result.pipelineRun.id,
    datasetId,
    status: result.pipelineRun.status
  });
  publishEvent?.(organizationId, "memory.graph_grew", {
    resource: "memory_graph",
    id: datasetId,
    nodesCreated: result.nodesCreated,
    edgesCreated: result.edgesCreated
  });
  publishEvent?.(organizationId, "memory.dataset_updated", {
    resource: "memory_dataset",
    id: datasetId,
    action: "updated"
  });

  return result;
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort, publishEvent?: (orgId: string, event: string, data: any) => void }} deps
 * @param {{ organizationId: string, datasetId: string, documentId: string }} input
 */
export async function deleteDocumentUseCase({ memoryRepo, publishEvent }, { organizationId, datasetId, documentId }) {
  const result = await memoryRepo.deleteDocumentTx({ organizationId, datasetId, documentId });
  if (!result) return null;
  publishEvent?.(organizationId, "memory.dataset_updated", {
    resource: "memory_dataset",
    id: datasetId,
    action: "updated"
  });
  return result;
}
