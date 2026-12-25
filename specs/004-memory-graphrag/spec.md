# Feature Specification: Memory & GraphRAG Workbench (Spec 004)

**Feature Branch**: `004-memory-graphrag` (`agent/spec-004-memory-graphrag`)

**Created**: 2026-12-25

**Status**: Approved for Implementation

**Input**: Spec 003 blueprint (`specs/003-reference-cloning-analysis/`) — Cognee v1.6.19 Memory, GraphRAG, Hybrid Recall, Sessions, Skills, API Keys, and Pure HTML5 Canvas 2D Mindmap rebuilt natively in MS - CRM (Pure JS ESM + PostgreSQL 18.6 + Vanilla HTML/CSS/JS).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Manage Memory Datasets & Ingest Documents Atomically (Priority: P1)

As an organization OWNER, I can create, list, filter, and safely delete memory datasets, and ingest plain-text/Markdown documents up to 128 KiB. Each ingestion deterministically chunks the text, extracts bilingual (Arabic & English) entities and weighted relations, updates graph metrics, records a pipeline run, and enqueues vector index work inside **one PostgreSQL 18.6 transaction** (zero dual writes).

**Why this priority**: Datasets, documents, chunks, and the transactional outbox are the System of Record backing every graph, search, and overview view.

**Independent Test**: Create a dataset via `POST /api/memory/datasets`, ingest an Arabic/English document via `POST /api/memory/datasets/:id/documents`, verify chunks, `search_tsv`, `pipeline_runs`, `vector_index_outbox`, and `dataset_graph_metrics` are populated atomically, then delete the document and dataset and verify delete tombstones are enqueued in `vector_index_outbox`.

**Acceptance Scenarios**:

1. **Given** an authenticated OWNER, **When** they create a dataset `{ name, description }`, **Then** it is stored under the session's `organization_id` with `processing_status = 'ready'` and emits SSE `memory.dataset_updated`.
2. **Given** an existing dataset, **When** an OWNER submits a document up to 128 KiB, **Then** PostgreSQL stores the document, deterministic chunks (with `chunk_hash` and `search_tsv`), extracted graph nodes/edges, a completed `pipeline_runs` record, `vector_index_outbox` rows (`state = 'pending'`), and refreshed `dataset_graph_metrics` in one atomic transaction.
3. **Given** an authenticated STAFF user, **When** they attempt `POST`/`DELETE` on datasets or documents, **Then** the server returns `403 FORBIDDEN_OWNER_REQUIRED`.
4. **Given** a cross-tenant request referencing another organization's dataset or document ID, **Then** the server returns `404 NOT_FOUND` without disclosing existence.
5. **Given** an ingestion payload exceeding 128 KiB (131,072 bytes), **Then** the server rejects it with `413 PAYLOAD_TOO_LARGE`, while other `/api/*` routes keep the global 16 KiB limit.

---

### User Story 2 - Explore Live Knowledge Graph & Governance Projection (Priority: P1)

As a STAFF or OWNER user, I can inspect live graph summaries, load a bounded dataset knowledge graph filtered by mode (`business`, `players`, `connections`, `records`), view the tenant governance graph (`organization`, `members`, `roles`, `datasets`, `skills`), trace shortest paths between two nodes (`WITH RECURSIVE ... CYCLE`), and analyze downstream impact neighborhoods.

**Why this priority**: The interactive Canvas 2D Mindmap is the centerpiece of Spec 004 and requires bounded, cycle-safe graph queries directly in PostgreSQL 18.6.

**Independent Test**: Seed a cyclic graph (`A -> B -> C -> A`), call `GET /api/memory/graph`, `GET /api/memory/graph/path`, `GET /api/memory/graph/impact/:nodeId`, and `GET /api/memory/graph/governance`; verify deterministic termination with no infinite recursion and strict tenant isolation.

**Acceptance Scenarios**:

1. **Given** a dataset with cyclic edges, **When** `traceShortestPath` runs with `maxHops=4`, **Then** PostgreSQL `WITH RECURSIVE ... CYCLE` terminates safely and returns the shortest path `nodeIds`, `edgeIds`, and metadata.
2. **Given** a node ID, **When** `GET /api/memory/graph/impact/:nodeId?maxHops=3` runs, **Then** only connected nodes within `maxHops` in the same organization are returned.
3. **Given** an organization with many nodes, **When** `GET /api/memory/graph?maxNodes=1000` is called, **Then** results are capped by importance/degree with `truncated` flag set accurately.
4. **Given** any dataset, **When** `GET /api/memory/graph/summary` runs, **Then** it reads pre-computed `memory.dataset_graph_metrics` without scanning or traversing `graph_edges`.

---

### User Story 3 - Bilingual Hybrid Search & Live Overview KPIs (Priority: P2)

As a STAFF or OWNER user, I can search organizational memory in Arabic or English across `text`, `hybrid`, and `graph` modes with cited document chunks and related graph nodes, and view 4 real PostgreSQL-backed overview widgets (no cloud upsell cards): mini-graph counts, clearly labeled estimated token/cost savings, chunk indexing coverage, and recent pipeline runs.

**Why this priority**: Turns stored knowledge into fast, auditable recall while maintaining honest self-hosted metrics.

**Independent Test**: Ingest bilingual Arabic/English content, call `POST /api/memory/search` in all three modes, verify Arabic and English matches return ranked snippets and node citations even when `@lancedb/lancedb` is disabled, and verify `GET /api/memory/overview` returns `estimatedSavings.isEstimated = true`.

**Acceptance Scenarios**:

1. **Given** chunks containing Arabic and English terms, **When** searching via `POST /api/memory/search` (`mode: "text"`), **Then** PostgreSQL `GIN` index on `search_tsv` (`to_tsvector('simple', body)`) returns matching snippets ranked by relevance.
2. **Given** LanceDB is disabled or unavailable at runtime, **When** searching in `mode: "hybrid"`, **Then** search falls back cleanly to deterministic PostgreSQL FTS + graph expansion (`vectorEnabled: false`, `engine: "postgres_fts_graph"`) without failing or inflating startup RSS.
3. **Given** indexed vs pending vector outbox rows, **When** calling `GET /api/memory/overview`, **Then** `coverage` accurately reflects indexed vs total chunks and `estimatedSavings.isEstimated` is `true`.

---

### User Story 4 - Sessions, Token/Cost Telemetry & Procedural Skills (Priority: P2)

As a STAFF or OWNER user, I can browse memory session turns filtered by time range (`24h`, `7d`, `30d`, `all`) with keyset cursor pagination, inspect token counts, latency, estimated cost, and JSONB execution traces, and search/manage procedural skills grouped by dataset.

**Why this priority**: Provides observability into AI memory usage and structured operational playbooks.

**Independent Test**: Query `GET /api/memory/sessions?range=7d`, `GET /api/memory/sessions/stats`, and `GET /api/memory/sessions/:conversationId`; then create, update, filter, and delete a skill via `/api/memory/skills` as OWNER (and verify STAFF gets `403` on writes).

**Acceptance Scenarios**:

1. **Given** seeded session turns with `tokens_in`, `tokens_out`, `latency_ms`, `model_name`, and `trace`, **When** querying `GET /api/memory/sessions` with `cursor`, **Then** keyset pagination returns non-overlapping pages scoped to the tenant and range filter.
2. **Given** an OWNER, **When** creating a skill with `name`, `body`, `version`, `maintainer`, `tags`, and `declaredTools`, **Then** it persists in `memory.skills` and is searchable via `?q=`.

---

### User Story 5 - Memory API Keys & Scoped Integrations (Priority: P3)

As an organization OWNER, I can generate labeled, scoped, optionally expiring Memory API keys (displaying the plaintext secret strictly once and storing only its 32-byte SHA-256 digest), list non-sensitive key metadata, and revoke active keys.

**Why this priority**: Enables safe external agent/service integration without exposing session cookies or raw secrets.

**Independent Test**: Create a key via `POST /api/memory/api-keys`, verify the raw token starts with `mscrm_mem_`, verify `GET /api/memory/api-keys` never returns the token or `key_digest`, and verify `DELETE /api/memory/api-keys/:id` marks `revoked_at`.

**Acceptance Scenarios**:

1. **Given** an OWNER, **When** creating an API key, **Then** the response includes `token` once and stores only SHA-256 `key_digest` (`BYTEA` 32 bytes).
2. **Given** a STAFF user, **When** accessing `/api/memory/api-keys` (`GET`/`POST`/`DELETE`), **Then** the server returns `403 FORBIDDEN_OWNER_REQUIRED`.

---

### Edge Cases

- Cyclic knowledge graphs (`A -> B -> C -> A` and self-loops `A -> A`) must terminate cleanly via PG 18 `CYCLE` clause.
- Empty datasets must return valid empty graph payloads (`{ nodes: [], links: [], colorMaps: { byType: {}, bySource: {} }, truncated: false }`) and `processing_status = 'ready'`.
- Duplicate document ingestion with identical `content_hash` is accepted safely (or creates distinct chunks with deterministic `chunk_hash`), and graph node/edge upserts remain idempotent (`ON CONFLICT ... DO NOTHING / DO UPDATE`).
- `organizationId` / `organization_id` supplied in request query or JSON body is always rejected (`400`) by global session middleware.
- `vector_index_outbox` worker claims using `FOR UPDATE SKIP LOCKED` and monotonic `lease_epoch` must prevent double-processing and stale worker overwrites.
- Deleting a dataset or document writes delete tombstones into `vector_index_outbox` before removing source rows so derived vector indexes never drift.
- Static import of `@lancedb/lancedb` is forbidden anywhere in `src/`; dynamic `import()` is restricted exclusively to `src/infrastructure/memory/vector-lancedb.js`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST extend schema `memory` using forward-only additive migrations `016_memory_pipeline_vector_outbox.sql` and `017_memory_graph_metrics_skills.sql` without modifying migrations `000`–`015`.
- **FR-002**: System MUST maintain exactly **40 base tables** across `crm` (20), `wa_engine` (9), and `memory` (11) after Spec 004 migrations.
- **FR-003**: System MUST implement pure deterministic chunking, entity/edge extraction, graph mode classification, and token/cost estimation in `src/domain/memory/` with zero `Date.now()`, zero `node:crypto`, and zero outer-layer imports.
- **FR-004**: System MUST define `MemoryRepositoryPort`, `MemoryVectorPort`, and `GraphQueryPort` with plain JSDoc DTOs in `src/application/ports/memory.port.js`.
- **FR-005**: System MUST persist document ingestion (document, chunks, extracted graph nodes/edges, pipeline run, vector outbox rows, and graph metrics refresh) in a single PostgreSQL transaction (zero dual writes).
- **FR-006**: System MUST index `memory.document_chunks.search_tsv` as a `STORED` generated column using `to_tsvector('simple', body)` with a `GIN` index for bilingual Arabic/English full-text search.
- **FR-007**: System MUST execute bounded shortest-path and impact-neighborhood traversals using PostgreSQL 18 `WITH RECURSIVE ... CYCLE`.
- **FR-008**: System MUST isolate `@lancedb/lancedb` behind lazy dynamic `import()` solely inside `src/infrastructure/memory/vector-lancedb.js` with deterministic fallback when disabled or unavailable.
- **FR-009**: System MUST expose all `/api/memory/*` HTTP endpoints defined in `contracts/api.md`, enforcing session auth, CSRF Origin checks, tenant isolation, OWNER-only mutation RBAC, and route-specific 128 KiB body limit on `POST /api/memory/datasets/:id/documents`.
- **FR-010**: System MUST emit tenant-scoped SSE events (`memory.dataset_updated`, `memory.graph_grew`, `memory.pipeline_run`) on mutations.
- **FR-011**: System MUST store only 32-byte SHA-256 digests in `memory.memory_api_keys.key_digest` and return plaintext keys once on creation.
- **FR-012**: System MUST provide 7 bilingual (`ar` RTL default / `en` LTR) Dark Glassmorphism UI modules under `/memory/*` including a pure Vanilla HTML5 Canvas 2D Mindmap (owned by `hydrogen-ui-qa`).

### Key Entities

- **Dataset (`memory.datasets`)**: Tenant-scoped knowledge container with processing state and error tracking.
- **Document (`memory.documents`)**: Ingested source text/Markdown with MIME type, SHA-256 content hash, token estimate, and status.
- **DocumentChunk (`memory.document_chunks`)**: System-of-Record text slice with chunk hash, token count, embedding version, and generated bilingual `tsvector`.
- **PipelineRun (`memory.pipeline_runs`)**: Audit record for `ingest`, `cognify`, `memify`, and `reindex` runs with counts, tokens, and duration.
- **VectorIndexOutbox (`memory.vector_index_outbox`)**: Transactional outbox feeding derived vector indexes via `FOR UPDATE SKIP LOCKED` and monotonic `lease_epoch`.
- **GraphNode (`memory.graph_nodes`)**: Typed knowledge graph vertex with `node_kind`, `importance`, and constrained `properties JSONB`.
- **GraphEdge (`memory.graph_edges`)**: Weighted directed relation with `edge_class` and optional provenance document reference.
- **DatasetGraphMetrics (`memory.dataset_graph_metrics`)**: Pre-computed per-dataset counts avoiding expensive traversal scans on summary endpoints.
- **SessionTurn (`memory.session_turns`)**: Conversation turn enriched with model, token usage, latency, channel prefix, and structured `trace JSONB`.
- **Skill (`memory.skills`)**: Dataset-optional procedural playbook with version, maintainer, tags, declared tools, and active flag.
- **MemoryApiKey (`memory.memory_api_keys`)**: Scoped, labeled, optionally expiring API key stored solely as a 32-byte SHA-256 digest.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 18 migrations (`000`–`017`) apply cleanly and idempotently on PostgreSQL `18.6` (`180006`) yielding exactly 40 tables (`crm`: 20, `wa_engine`: 9, `memory`: 11).
- **SC-002**: `npm run check` (`tsc -p jsconfig.json --checkJs --noEmit`) completes with **0 errors**.
- **SC-003**: Startup RSS memory of `src/main.js` remains **< 80 MB** with zero eager `@lancedb/lancedb` module loading.
- **SC-004**: 100% of unit, DB, WA-DB, HTTP, WA-HTTP, memory-DB, and memory-HTTP test suites pass with zero regressions.
- **SC-005**: Cross-tenant isolation tests confirm zero leakage across datasets, documents, chunks, graph traversals, search, sessions, skills, and API keys.

## Assumptions

- Existing cookie-based authentication (`ms_crm_session`) and CSRF Origin guard from Spec 001/002 are reused without introducing Better Auth or OAuth.
- Default vector search operates safely without external LLM API keys via deterministic local PostgreSQL FTS (`simple` dictionary) + graph expansion; LanceDB is activated lazily when configured.
- All 7 `/memory/*` frontend views and Canvas 2D Mindmap are delivered in parallel by `hydrogen-ui-qa` against `contracts/api.md` and `contracts/ui.md`.
