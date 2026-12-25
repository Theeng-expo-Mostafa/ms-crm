# API & SSE Contracts — Spec 004 (`004-memory-graphrag`)

**Base Path**: `/api/memory`  
**Auth**: Cookie `ms_crm_session` (`HttpOnly`, `SameSite=Lax`)  
**CSRF**: Required `Origin` header matching configured `MS_CRM_ORIGIN` on all `POST`/`PATCH`/`DELETE`  
**Content-Type**: `application/json` on `POST`/`PATCH`  
**Body Limit**: `16 KiB` global across `/api/*`; **route-specific `128 KiB` (`131072` bytes)** on `POST /api/memory/datasets/:id/documents`  
**Tenant Isolation**: `organizationId` is derived strictly from the server session. Passing `organizationId` or `organization_id` in query or body returns `400`. Cross-tenant IDs return `404 NOT_FOUND`.  
**Error Envelope**: `{ "error": { "code": "ERROR_CODE" } }` (`Cache-Control: no-store`)

---

## 1. Overview

### `GET /api/memory/overview` (`STAFF` | `OWNER`)
Returns 4 live PostgreSQL-backed widgets (zero cloud upsell data):
```json
{
  "counts": {
    "datasets": 2,
    "documents": 5,
    "chunks": 18,
    "indexedChunks": 12,
    "pendingChunks": 6,
    "nodes": 24,
    "edges": 31,
    "sessions": 3,
    "skills": 4,
    "totalTokensIn": 4200,
    "totalTokensOut": 1850
  },
  "coverage": {
    "indexedChunks": 12,
    "totalChunks": 18,
    "percent": 66.7
  },
  "estimatedSavings": {
    "isEstimated": true,
    "label": "estimated",
    "savedTokens": 14400,
    "estimatedCostSavedUsd": 0.0432,
    "actualCostUsd": 0.0124
  },
  "recentRuns": [
    {
      "id": "uuid",
      "datasetId": "uuid",
      "datasetName": "string",
      "pipelineType": "ingest | cognify | memify | reindex",
      "status": "queued | running | completed | failed",
      "chunksProcessed": 4,
      "nodesCreated": 6,
      "edgesCreated": 8,
      "tokensUsed": 640,
      "durationMs": 42,
      "errorReason": null,
      "createdAt": "2026-12-25T00:00:00.000Z",
      "completedAt": "2026-12-25T00:00:00.042Z"
    }
  ],
  "asOf": "2026-12-25T00:00:00.000Z"
}
```

---

## 2. Datasets & Documents

### `GET /api/memory/datasets` (`STAFF` | `OWNER`)
Query params: `?q=&status=all|ready|processing|error`
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "name": "string",
      "description": "string | null",
      "processingStatus": "ready | processing | error",
      "errorReason": "string | null",
      "docCount": 2,
      "chunkCount": 8,
      "numNodes": 14,
      "numEdges": 19,
      "createdAt": "ISO",
      "updatedAt": "ISO"
    }
  ]
}
```

### `POST /api/memory/datasets` (`OWNER`)
Body: `{ "name": "string (1..160)", "description": "string? (<=4096)" }`  
Response `201`: single dataset object (same shape as item above).  
SSE: `memory.dataset_updated` (`{ resource: "memory_dataset", id, action: "created" }`).

### `DELETE /api/memory/datasets/:id` (`OWNER`)
Safely enqueues delete tombstones in `memory.vector_index_outbox` before removing dataset & dependent graph/document rows inside one transaction (unlinks shared `skills` by setting `dataset_id = NULL`).  
Response `200`: `{ "deleted": true, "id": "uuid", "enqueuedDeletes": 8 }`  
SSE: `memory.dataset_updated` (`{ resource: "memory_dataset", id, action: "deleted" }`).

### `GET /api/memory/datasets/:id/documents` (`STAFF` | `OWNER`)
Query params: `?limit=25&cursor=` (keyset pagination).  
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "datasetId": "uuid",
      "title": "string",
      "sourceRef": "string",
      "mimeType": "text/plain",
      "tokenCount": 120,
      "chunkCount": 2,
      "status": "pending | processing | ready | error",
      "createdAt": "ISO"
    }
  ],
  "nextCursor": "string | null"
}
```

### `POST /api/memory/datasets/:id/documents` (`OWNER`, max body `131072` bytes)
Body:
```json
{
  "title": "string (1..256)",
  "sourceRef": "string? (default: manual:<slug>, <=1024)",
  "content": "string (1..100000)",
  "mimeType": "string? (default: text/plain)"
}
```
Response `201`:
```json
{
  "document": {
    "id": "uuid",
    "datasetId": "uuid",
    "title": "string",
    "sourceRef": "string",
    "mimeType": "text/plain",
    "tokenCount": 120,
    "chunkCount": 2,
    "status": "ready",
    "createdAt": "ISO"
  },
  "pipelineRun": {
    "id": "uuid",
    "datasetId": "uuid",
    "pipelineType": "cognify",
    "status": "completed",
    "chunksProcessed": 2,
    "nodesCreated": 4,
    "edgesCreated": 3,
    "tokensUsed": 120,
    "durationMs": 12,
    "errorReason": null,
    "createdAt": "ISO",
    "completedAt": "ISO"
  },
  "chunksCreated": 2,
  "nodesCreated": 4,
  "edgesCreated": 3,
  "outboxEnqueued": 2
}
```
SSE: `memory.pipeline_run`, `memory.graph_grew`, `memory.dataset_updated`.

### `DELETE /api/memory/datasets/:id/documents/:docId` (`OWNER`)
Enqueues `vector_index_outbox` `op='delete'` tombstones, removes provenance edges/nodes/chunks/document, and refreshes `dataset_graph_metrics` in one transaction.  
Response `200`: `{ "deleted": true, "id": "uuid", "datasetId": "uuid", "enqueuedDeletes": 2 }`  
SSE: `memory.dataset_updated`.

### `GET /api/memory/datasets/:id/documents/:docId/chunks` (`STAFF` | `OWNER`)
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "documentId": "uuid",
      "datasetId": "uuid",
      "ordinal": 0,
      "body": "string",
      "tokenCount": 60,
      "embeddingVersion": "none",
      "createdAt": "ISO"
    }
  ]
}
```

---

## 3. Knowledge Graph & Traversal

### `GET /api/memory/graph/summary` (`STAFF` | `OWNER`)
Reads pre-computed `memory.dataset_graph_metrics`.  
Response `200`:
```json
{
  "datasets": [
    {
      "datasetId": "uuid",
      "name": "string",
      "numDocuments": 2,
      "numChunks": 8,
      "numNodes": 14,
      "numEdges": 19,
      "totalTokens": 920,
      "computedAt": "ISO"
    }
  ],
  "totals": {
    "numDocuments": 2,
    "numChunks": 8,
    "numNodes": 14,
    "numEdges": 19,
    "totalTokens": 920
  }
}
```

### `GET /api/memory/graph` (`STAFF` | `OWNER`)
Query params: `?datasetId=<uuid>&maxNodes=1000&mode=business|players|connections|records` (`maxNodes` clamped `1..2000`).  
Response `200`:
```json
{
  "datasetId": "uuid | null",
  "mode": "business | players | connections | records",
  "nodes": [
    {
      "id": "uuid",
      "datasetId": "uuid",
      "datasetName": "string",
      "label": "string",
      "entityType": "string",
      "nodeKind": "entity | document | chunk | summary | context | type",
      "importance": 0.8,
      "sourceChunkId": "uuid | null",
      "communityId": "uuid | null",
      "properties": {},
      "degree": 3,
      "shape": "circle | rectangle | square | diamond",
      "color": "#38bdf8"
    }
  ],
  "links": [
    {
      "id": "uuid",
      "datasetId": "uuid",
      "source": "uuid",
      "target": "uuid",
      "relationType": "string",
      "edgeClass": "structural | semantic",
      "weight": 0.85,
      "explanation": "string | null",
      "provenanceDocumentId": "uuid | null"
    }
  ],
  "colorMaps": {
    "byType": { "Customer": "#38bdf8" },
    "bySource": { "dataset-uuid": "#22d3ee" }
  },
  "truncated": false
}
```

### `GET /api/memory/graph/governance` (`STAFF` | `OWNER`)
Projects tenant `organization`, `members`, `roles`, `datasets`, and `skills` into the same `{ datasetId: null, mode: "governance", nodes, links, colorMaps, truncated: false }` shape.

### `GET /api/memory/graph/path` (`STAFF` | `OWNER`)
Query params: `?datasetId=<uuid>&fromId=<uuid>&toId=<uuid>&maxHops=4` (`maxHops` clamped `1..4`).  
Response `200`:
```json
{
  "found": true,
  "hops": 2,
  "nodeIds": ["uuid1", "uuid2", "uuid3"],
  "edgeIds": ["e1", "e2"],
  "nodes": [{ "id": "uuid1", "label": "string", "entityType": "string", "nodeKind": "entity" }],
  "edges": [{ "id": "e1", "source": "uuid1", "target": "uuid2", "relationType": "string", "weight": 0.8 }]
}
```

### `GET /api/memory/graph/impact/:nodeId` (`STAFF` | `OWNER`)
Query params: `?maxHops=3` (`maxHops` clamped `1..3`).  
Response `200`:
```json
{
  "rootNodeId": "uuid",
  "maxHops": 3,
  "affectedCount": 4,
  "nodes": [
    {
      "id": "uuid",
      "datasetId": "uuid",
      "label": "string",
      "entityType": "string",
      "nodeKind": "entity | document | chunk | summary | context | type",
      "depth": 1
    }
  ],
  "edges": [
    { "id": "uuid", "source": "uuid", "target": "uuid", "relationType": "string", "weight": 0.8 }
  ]
}
```

---

## 4. Hybrid Search / Recall

### `POST /api/memory/search` (`STAFF` | `OWNER`)
Body:
```json
{
  "query": "string (1..500)",
  "mode": "text | hybrid | graph (default: hybrid)",
  "datasetId": "uuid? (optional)",
  "limit": "number? (1..50, default: 10)"
}
```
Response `200`:
```json
{
  "query": "string",
  "mode": "hybrid",
  "datasetId": "uuid | null",
  "vectorEnabled": false,
  "engine": "postgres_fts_graph | postgres_fts | postgres_graph | hybrid_lancedb",
  "results": [
    {
      "chunkId": "uuid",
      "documentId": "uuid",
      "datasetId": "uuid",
      "datasetName": "string",
      "title": "string",
      "sourceRef": "string",
      "ordinal": 0,
      "snippet": "string",
      "score": 0.92,
      "source": "fts | vector | graph | hybrid",
      "citations": [{ "nodeId": "uuid", "label": "string", "entityType": "string" }]
    }
  ],
  "graphNodes": [{ "id": "uuid", "label": "string", "entityType": "string", "nodeKind": "entity" }],
  "latencyMs": 4
}
```

---

## 5. Sessions & Telemetry

### `GET /api/memory/sessions` (`STAFF` | `OWNER`)
Query params: `?range=24h|7d|30d|all&limit=25&cursor=` (keyset pagination).  
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid (conversationId)",
      "conversationId": "uuid",
      "title": "string",
      "channelPrefix": "whatsapp | web | null",
      "modelName": "string | null",
      "turnCount": 4,
      "tokensIn": 620,
      "tokensOut": 280,
      "estimatedCostUsd": 0.0042,
      "avgLatencyMs": 410,
      "memorySavedCount": 2,
      "status": "completed | saved | active",
      "lastTurnAt": "ISO",
      "createdAt": "ISO"
    }
  ],
  "nextCursor": "string | null"
}
```

### `GET /api/memory/sessions/stats` (`STAFF` | `OWNER`)
Query params: `?range=24h|7d|30d|all`  
Response `200`:
```json
{
  "range": "7d",
  "sessionCount": 3,
  "turnCount": 12,
  "savedMemoryCount": 5,
  "successRate": 1.0,
  "totalTokensIn": 1800,
  "totalTokensOut": 900,
  "estimatedCostUsd": 0.0124,
  "avgLatencyMs": 395
}
```

### `GET /api/memory/sessions/:id` (`STAFF` | `OWNER`)
`:id` is `conversationId`.  
Response `200`:
```json
{
  "id": "uuid",
  "conversationId": "uuid",
  "channelPrefix": "whatsapp | null",
  "status": "open | closed",
  "turns": [
    {
      "id": "uuid",
      "ordinal": 0,
      "role": "user | assistant",
      "body": "string",
      "memoryState": "none | remember | saved",
      "modelName": "string | null",
      "tokensIn": 120,
      "tokensOut": 0,
      "latencyMs": 0,
      "cost": 0,
      "trace": {},
      "createdAt": "ISO"
    }
  ]
}
```

---

## 6. Skills (Procedural Playbooks)

### `GET /api/memory/skills` (`STAFF` | `OWNER`)
Query params: `?q=&datasetId=&includeInactive=false`  
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "datasetId": "uuid | null",
      "datasetName": "string | null",
      "name": "string",
      "body": "string",
      "version": "1.0.0",
      "maintainer": "string | null",
      "tags": ["sales", "ar"],
      "declaredTools": ["crm.lookup_contact"],
      "isActive": true,
      "updatedAt": "ISO"
    }
  ]
}
```

### `POST /api/memory/skills` (`OWNER`)
Body: `{ "name", "body", "datasetId?", "version?", "maintainer?", "tags?", "declaredTools?", "isActive?" }`  
Response `201`: single skill object.

### `PATCH /api/memory/skills/:id` (`OWNER`)
Body: partial skill fields.  
Response `200`: updated skill object.

### `DELETE /api/memory/skills/:id` (`OWNER`)
Response `200`: `{ "deleted": true, "id": "uuid" }`

---

## 7. Memory API Keys

### `GET /api/memory/api-keys` (`OWNER`)
Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "label": "string",
      "datasetId": "uuid | null",
      "datasetName": "string | null",
      "scopes": ["read", "write"],
      "expiresAt": "ISO | null",
      "revokedAt": "ISO | null",
      "createdAt": "ISO"
    }
  ]
}
```

### `POST /api/memory/api-keys` (`OWNER`)
Body: `{ "label": "string (1..160)", "datasetId?": "uuid | null", "scopes?": ["read" | "write" | "search" | "graph"], "expiresAt?": "ISO | null" }`  
Response `201`:
```json
{
  "apiKey": {
    "id": "uuid",
    "label": "string",
    "datasetId": "uuid | null",
    "scopes": ["read"],
    "expiresAt": "ISO | null",
    "revokedAt": null,
    "createdAt": "ISO"
  },
  "token": "mscrm_mem_<64 hex chars>"
}
```
*Note: `token` is returned strictly once on creation; only its 32-byte SHA-256 digest is persisted.*

### `DELETE /api/memory/api-keys/:id` (`OWNER`)
Revokes the key by setting `revoked_at = now()`.  
Response `200`: `{ "revoked": true, "id": "uuid", "revokedAt": "ISO" }`

---

## 8. SSE Events (`GET /api/events/stream`)
Emitted post-commit strictly to subscribers of the mutating organization:
- `memory.dataset_updated`: `{ "resource": "memory_dataset", "id": "<datasetId>", "action": "created|updated|deleted" }`
- `memory.graph_grew`: `{ "resource": "memory_graph", "id": "<datasetId>", "nodesCreated": 4, "edgesCreated": 3 }`
- `memory.pipeline_run`: `{ "resource": "memory_pipeline", "id": "<runId>", "datasetId": "<datasetId>", "status": "completed|failed" }`
