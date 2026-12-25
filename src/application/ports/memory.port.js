// src/application/ports/memory.port.js
// Clean Architecture Ports & Plain JSDoc DTOs for Memory & GraphRAG (Spec 004)
// Invariant: ZERO imports from database drivers, HTTP frameworks, vector SDKs, or infrastructure layers.

/**
 * @typedef {Object} MemoryDatasetDTO
 * @property {string} id
 * @property {string} name
 * @property {string | null} description
 * @property {'ready' | 'processing' | 'error'} processingStatus
 * @property {string | null} errorReason
 * @property {number} docCount
 * @property {number} chunkCount
 * @property {number} numNodes
 * @property {number} numEdges
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} MemoryDocumentDTO
 * @property {string} id
 * @property {string} datasetId
 * @property {string} title
 * @property {string} sourceRef
 * @property {string} mimeType
 * @property {number} tokenCount
 * @property {number} chunkCount
 * @property {'pending' | 'processing' | 'ready' | 'error'} status
 * @property {string} createdAt
 */

/**
 * @typedef {Object} MemoryChunkDTO
 * @property {string} id
 * @property {string} documentId
 * @property {string} datasetId
 * @property {number} ordinal
 * @property {string} body
 * @property {number} tokenCount
 * @property {string} embeddingVersion
 * @property {string} createdAt
 */

/**
 * @typedef {Object} PipelineRunDTO
 * @property {string} id
 * @property {string} datasetId
 * @property {string} [datasetName]
 * @property {'ingest' | 'cognify' | 'memify' | 'reindex'} pipelineType
 * @property {'queued' | 'running' | 'completed' | 'failed'} status
 * @property {number} chunksProcessed
 * @property {number} nodesCreated
 * @property {number} edgesCreated
 * @property {number} tokensUsed
 * @property {number} durationMs
 * @property {string | null} errorReason
 * @property {string} createdAt
 * @property {string | null} completedAt
 */

/**
 * @typedef {Object} VectorOutboxItemDTO
 * @property {string} id
 * @property {string} organizationId
 * @property {string} datasetId
 * @property {string} documentId
 * @property {string} chunkId
 * @property {string | null} chunkHashHex
 * @property {string} embeddingVersion
 * @property {'upsert' | 'delete'} op
 * @property {number} leaseEpoch
 * @property {number} attempts
 */

/**
 * @typedef {Object} GraphNodeDTO
 * @property {string} id
 * @property {string} datasetId
 * @property {string} datasetName
 * @property {string} label
 * @property {string} entityType
 * @property {'entity' | 'document' | 'chunk' | 'summary' | 'context' | 'type'} nodeKind
 * @property {number} importance
 * @property {string | null} sourceChunkId
 * @property {string | null} communityId
 * @property {Record<string, any>} properties
 * @property {number} degree
 * @property {'circle' | 'rectangle' | 'square' | 'diamond'} shape
 * @property {string} color
 */

/**
 * @typedef {Object} GraphLinkDTO
 * @property {string} id
 * @property {string} datasetId
 * @property {string} source
 * @property {string} target
 * @property {string} relationType
 * @property {'structural' | 'semantic'} edgeClass
 * @property {number} weight
 * @property {string | null} explanation
 * @property {string | null} provenanceDocumentId
 */

/**
 * @typedef {Object} GraphPayloadDTO
 * @property {string | null} datasetId
 * @property {string} mode
 * @property {GraphNodeDTO[]} nodes
 * @property {GraphLinkDTO[]} links
 * @property {{ byType: Record<string, string>, bySource: Record<string, string> }} colorMaps
 * @property {boolean} truncated
 */

/**
 * @typedef {Object} MemorySearchHitDTO
 * @property {string} chunkId
 * @property {string} documentId
 * @property {string} datasetId
 * @property {string} datasetName
 * @property {string} title
 * @property {string} sourceRef
 * @property {number} ordinal
 * @property {string} snippet
 * @property {number} score
 * @property {'fts' | 'vector' | 'graph' | 'hybrid'} source
 * @property {Array<{ nodeId: string, label: string, entityType: string }>} citations
 */

/**
 * @typedef {Object} MemorySkillDTO
 * @property {string} id
 * @property {string | null} datasetId
 * @property {string | null} datasetName
 * @property {string} name
 * @property {string} body
 * @property {string} version
 * @property {string | null} maintainer
 * @property {string[]} tags
 * @property {string[]} declaredTools
 * @property {boolean} isActive
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} MemoryApiKeyDTO
 * @property {string} id
 * @property {string} label
 * @property {string | null} datasetId
 * @property {string | null} datasetName
 * @property {string[]} scopes
 * @property {string | null} expiresAt
 * @property {string | null} revokedAt
 * @property {string} createdAt
 */

/**
 * @typedef {Object} MemoryRepositoryPort
 * @property {(params: { organizationId: string }) => Promise<any>} getOverviewSnapshot
 * @property {(params: { organizationId: string, q?: string, status?: string }) => Promise<MemoryDatasetDTO[]>} listDatasets
 * @property {(params: { organizationId: string, name: string, description?: string | null }) => Promise<MemoryDatasetDTO>} createDataset
 * @property {(params: { organizationId: string, datasetId: string }) => Promise<{ deleted: boolean, id: string, enqueuedDeletes: number } | null>} deleteDataset
 * @property {(params: { organizationId: string, datasetId: string, limit: number, cursor?: [string, string] }) => Promise<{ sortKey: string, id: string, [key: string]: any }[] | null>} listDocuments
 * @property {(params: { organizationId: string, datasetId: string, documentId: string }) => Promise<MemoryChunkDTO[] | null>} listChunks
 * @property {(params: any) => Promise<any>} ingestDocumentTx
 * @property {(params: { organizationId: string, datasetId: string, documentId: string }) => Promise<{ deleted: boolean, id: string, datasetId: string, enqueuedDeletes: number } | null>} deleteDocumentTx
 * @property {(params: { organizationId: string, query: string, datasetId?: string | null, limit: number }) => Promise<MemorySearchHitDTO[]>} searchChunksFts
 * @property {(params: { organizationId: string, chunkIds: string[] }) => Promise<MemorySearchHitDTO[]>} getChunksByIds
 * @property {(params: { organizationId: string, range: string, limit: number, cursor?: [string, string] }) => Promise<{ sortKey: string, id: string, [key: string]: any }[]>} listSessions
 * @property {(params: { organizationId: string, range: string }) => Promise<any>} getSessionStats
 * @property {(params: { organizationId: string, conversationId: string }) => Promise<any | null>} getSessionDetail
 * @property {(params: { organizationId: string, q?: string, datasetId?: string | null, includeInactive?: boolean }) => Promise<MemorySkillDTO[]>} listSkills
 * @property {(params: any) => Promise<MemorySkillDTO>} createSkill
 * @property {(params: any) => Promise<MemorySkillDTO | null>} updateSkill
 * @property {(params: { organizationId: string, skillId: string }) => Promise<boolean>} deleteSkill
 * @property {(params: { organizationId: string }) => Promise<MemoryApiKeyDTO[]>} listMemoryApiKeys
 * @property {(params: { organizationId: string, label: string, datasetId?: string | null, scopes: string[], expiresAt?: string | null }) => Promise<{ apiKey: MemoryApiKeyDTO, token: string }>} createMemoryApiKey
 * @property {(params: { organizationId: string, keyId: string }) => Promise<{ revoked: boolean, id: string, revokedAt: string } | null>} revokeMemoryApiKey
 */

/**
 * @typedef {Object} MemoryVectorPort
 * @property {() => boolean} isEnabled
 * @property {(batch: Array<{ chunkId: string, organizationId: string, datasetId: string, documentId: string, vector: number[], text: string }>) => Promise<{ upserted: number, skipped: boolean }>} upsertVectors
 * @property {(organizationId: string, documentId: string) => Promise<{ deleted: number, skipped: boolean }>} deleteByDocument
 * @property {(organizationId: string, datasetId: string | null, queryText: string, topK: number) => Promise<Array<{ chunkId: string, score: number }>>} searchSimilar
 * @property {(chunks: AsyncIterable<MemoryChunkDTO>) => Promise<{ rebuilt: number, skipped: boolean }>} rebuildFromChunks
 */

/**
 * @typedef {Object} GraphQueryPort
 * @property {(organizationId: string) => Promise<{ datasets: any[], totals: any }>} getBrainsSummary
 * @property {(params: { organizationId: string, datasetId?: string | null, maxNodes: number, mode: string }) => Promise<GraphPayloadDTO>} getDatasetGraph
 * @property {(organizationId: string) => Promise<GraphPayloadDTO>} getGovernanceGraph
 * @property {(params: { organizationId: string, datasetId: string, fromId: string, toId: string, maxHops: number }) => Promise<any>} traceShortestPath
 * @property {(params: { organizationId: string, nodeId: string, maxHops: number }) => Promise<any>} getImpactNeighborhood
 * @property {(params: { organizationId: string, query: string, datasetId?: string | null, limit: number }) => Promise<Array<{ id: string, label: string, entityType: string, nodeKind: string, sourceChunkId: string | null }>>} findMatchingNodes
 */

export {};
