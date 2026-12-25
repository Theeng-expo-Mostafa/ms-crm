---

description: "Dependency-ordered tasks for Spec 004 Memory & GraphRAG Workbench"
---

# Tasks: Memory & GraphRAG Workbench (Spec 004)

**Input**: Design documents from `/specs/004-memory-graphrag/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/api.md`, `contracts/ui.md`, `quickstart.md`

**Format**: `[ID] [P?] [Story] Description with file path`

**Ownership**:
- Backend, SpecKit, migrations, tests, seed: `@helium-builder`
- Frontend (`src/web/*`) & live browser QA: `@hydrogen-ui-qa`

---

## Phase 1: Setup & SpecKit Documentation

- [x] T001 [P] Author Spec 004 docs (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/api.md`, `contracts/ui.md`, `quickstart.md`, `tasks.md`) in specs/004-memory-graphrag/

---

## Phase 2: Foundational (DDIA Migrations, Pure Domain & Ports)

**⚠️ CRITICAL**: Blocks all backend user story endpoints.

- [x] T002 Create forward-only migration `016_memory_pipeline_vector_outbox.sql` adding `datasets.description`, `datasets.processing_status`, `datasets.error_reason`, `datasets.updated_at`, `documents.mime_type`, `documents.content_hash`, `documents.token_count`, `documents.status`, `document_chunks.chunk_hash`, `document_chunks.token_count`, `document_chunks.embedding_version`, `document_chunks.search_tsv` (STORED GIN), `session_turns.model_name`, `session_turns.tokens_in`, `session_turns.tokens_out`, `session_turns.latency_ms`, `session_turns.channel_prefix`, `session_turns.trace`, plus tables `memory.pipeline_runs` and `memory.vector_index_outbox` (`lease_epoch`, partial claim index) in src/infrastructure/db/migrations/016_memory_pipeline_vector_outbox.sql
- [x] T003 Create forward-only migration `017_memory_graph_metrics_skills.sql` adding `graph_nodes.node_kind`, `graph_nodes.importance`, `graph_nodes.properties`, `graph_edges.edge_class`, `graph_edges.provenance_document_id`, `skills.version`, `skills.maintainer`, `skills.tags`, `skills.declared_tools`, `skills.is_active`, `memory_api_keys.label`, `memory_api_keys.scopes`, `memory_api_keys.expires_at`, plus table `memory.dataset_graph_metrics` in src/infrastructure/db/migrations/017_memory_graph_metrics_skills.sql
- [x] T004 [P] Implement pure deterministic chunker, entity/edge extractor, and token/cost estimator (zero `Date.now()`, zero `node:crypto`) in src/domain/memory/chunker.js
- [x] T005 [P] Implement pure graph mode classification, node shape/color mapping, coverage percentage, and estimated savings math in src/domain/memory/metrics.js
- [x] T006 [P] Define `MemoryRepositoryPort`, `MemoryVectorPort`, and `GraphQueryPort` plain JSDoc DTOs in src/application/ports/memory.port.js
- [x] T007 Apply migrations `016`–`017` to `ms_crm_db` and `ms_crm_test` via `npm run db:migrate` (verify 18 migrations, 40 tables)

**Checkpoint**: Schema at 40 tables, pure domain and ports ready.

---

## Phase 3: User Story 1 - Datasets, Atomic Ingestion & Vector Outbox (Priority: P1) 🎯 MVP

**Goal**: Tenant-scoped dataset CRUD, 128 KiB document ingestion in ONE PG transaction (zero dual writes), safe tombstone deletes, and SSE events.

- [x] T008 [US1] Implement `MemoryRepository` (`listDatasets`, `createDataset`, `deleteDataset`, `listDocuments`, `listChunks`, `ingestDocumentTx`, `deleteDocumentTx`, `claimVectorOutboxBatch`, `completeVectorOutboxItem`) using `datasets.processing_status`, `documents.content_hash`, `document_chunks.chunk_hash`, `pipeline_runs.status`, `vector_index_outbox.lease_epoch`, and `dataset_graph_metrics.num_nodes` in src/infrastructure/db/repositories/memory.js
- [x] T009 [US1] Implement dataset & overview use cases (`getMemoryOverviewUseCase`, `listDatasetsUseCase`, `createDatasetUseCase`, `deleteDatasetUseCase`, `listDocumentsUseCase`, `listChunksUseCase`, `ingestDocumentUseCase`, `deleteDocumentUseCase`) in src/application/use-cases/memory-datasets.js
- [x] T010 [US1] Update `EventsBus` JSDoc types in src/infrastructure/http/events-bus.js and allow 128 KiB body limit strictly on `POST /api/memory/datasets/*/documents` in src/infrastructure/http/session-middleware.js and src/infrastructure/http/app.js

---

## Phase 4: User Story 2 - Knowledge Graph, Governance & Cycle-Safe Traversal (Priority: P1)

**Goal**: PostgreSQL 18 `WITH RECURSIVE ... CYCLE` traversal for shortest path, impact neighborhood, dataset graph modes, and governance projection.

- [x] T011 [US2] Implement `PostgresGraphQueryAdapter` (`getBrainsSummary`, `getDatasetGraph`, `getGovernanceGraph`, `traceShortestPath`, `getImpactNeighborhood`) reading `dataset_graph_metrics` and traversing `graph_nodes.node_kind`/`graph_nodes.importance` and `graph_edges.edge_class` in src/infrastructure/memory/postgres-graph.js
- [x] T012 [US2] Implement graph use cases in src/application/use-cases/memory-graph.js

---

## Phase 5: User Story 3 - Bilingual Hybrid Search & Lazy LanceDB Adapter (Priority: P2)

**Goal**: Bilingual Arabic/English FTS (`document_chunks.search_tsv`), lazy dynamic `@lancedb/lancedb` vector port, and graph expansion fallback.

- [x] T013 [P] [US3] Implement lazy dynamic `import("@lancedb/lancedb")` vector adapter with deterministic unavailable fallback in src/infrastructure/memory/vector-lancedb.js
- [x] T014 [US3] Implement hybrid search use case (`searchMemoryUseCase`) combining `MemoryRepository.searchChunksFts`, optional `MemoryVectorPort.searchSimilar`, and `GraphQueryPort` expansion in src/application/use-cases/memory-search.js

---

## Phase 6: User Stories 4 & 5 - Sessions, Skills & Memory API Keys (Priority: P2/P3)

**Goal**: Range-filtered session telemetry with keyset pagination, dataset-grouped skills CRUD, and one-time SHA-256-digested Memory API keys.

- [x] T015 [US4] Extend `memory.js` repository with `listSessions`, `getSessionStats`, `getSessionDetail`, `listSkills`, `createSkill`, `updateSkill`, `deleteSkill` using `session_turns.tokens_in`, `session_turns.tokens_out`, `session_turns.latency_ms`, `session_turns.trace`, and `skills.tags`/`skills.declared_tools`/`skills.is_active` in src/infrastructure/db/repositories/memory.js
- [x] T016 [US5] Extend `memory.js` repository with `listMemoryApiKeys`, `createMemoryApiKey` (32-byte SHA-256 `memory_api_keys.key_digest`), `revokeMemoryApiKey` using `memory_api_keys.label`, `memory_api_keys.scopes`, and `memory_api_keys.expires_at` in src/infrastructure/db/repositories/memory.js
- [x] T017 [US4] Implement session, skill, and API key use cases in src/application/use-cases/memory-sessions-skills.js
- [x] T018 [US1] Implement all `/api/memory/*` Hono routes with RBAC, validation, SSE publishing (`memory.dataset_updated`, `memory.graph_grew`, `memory.pipeline_run`), and 128 KiB route-specific `bodyLimit` in src/infrastructure/http/routes/memory.js and mount in src/infrastructure/http/app.js

---

## Phase 7: Tests, Seed Data & Architecture Governance

- [x] T019 [P] Add unit tests for pure chunking, Arabic/English extraction, graph mode classification, and estimated savings math in tests/unit/memory-domain.test.js
- [x] T020 [P] Add lazy `@lancedb/lancedb` isolation and `src/domain/memory` purity assertions in tests/unit/architecture.test.js
- [x] T021 [P] Add PostgreSQL 18.6 integration tests (`016`–`017`, tenant isolation, `WITH RECURSIVE ... CYCLE`, `vector_index_outbox` `SKIP LOCKED` + `lease_epoch`, `GIN tsvector` Arabic+English search) in tests/integration/memory-db.test.js
- [x] T022 [P] Add HTTP integration tests (all `/api/memory/*` endpoints, OWNER vs STAFF, CSRF, 128 KiB body limit, cross-tenant 404, one-time API key) in tests/integration/memory-http.test.js
- [x] T023 Update table/migration assertions from `37`/`16` to `40`/`18` in tests/integration/migrations.test.js, tests/integration/wa-migrations.test.js, and scripts/verify-quickstart.js
- [x] T024 Add `test:memory-db` and `test:memory-http` scripts in package.json
- [x] T025 Extend idempotent test seed (`MS_CRM_ENV=test`) with realistic Arabic/English datasets, documents, chunks, graph nodes/edges, pipeline runs, vector outbox rows, session turns with traces, and skills in scripts/seed-test.js

---

## Phase 8: Bilingual Frontend UI & Live Browser QA (`@hydrogen-ui-qa`)

- [x] T026 [P] [US3] Build live overview page (`/memory/overview`) in src/web/modules/memory-overview.js
- [x] T027 [P] [US1] Build datasets Master-Detail page (`/memory/datasets`) in src/web/modules/memory-datasets.js
- [x] T028 [P] [US2] Build pure HTML5 Canvas 2D Mindmap renderer and graph page (`/memory/graph`) in src/web/modules/memory-canvas.js and src/web/modules/memory-graph.js
- [x] T029 [P] [US3] Build hybrid search playground (`/memory/search`) in src/web/modules/memory-search.js
- [x] T030 [P] [US4] Build sessions & traces page (`/memory/sessions`) in src/web/modules/memory-sessions.js
- [x] T031 [P] [US4] Build procedural skills page (`/memory/skills`) in src/web/modules/memory-skills.js
- [x] T032 [P] [US5] Build integrations & API keys page (`/memory/integrations`) in src/web/modules/memory-integrations.js
- [x] T033 Wire 7 `/memory/*` routes, `/api/memory/*` helpers, strict 1:1 `ar`/`en` i18n keys, SSE handlers, and responsive Dark Glass styles in src/web/shell.js, src/web/api.js, src/web/i18n/ar.js, src/web/i18n/en.js, and src/web/styles/shell.css
- [x] T034 Run full verification suite (`npm run check`, `test:unit`, `test:db`, `test:wa-db`, `test:http`, `test:wa-http`, `test:memory-db`, `test:memory-http`, `verify:quickstart`) and live built-in browser QA across all 7 `/memory/*` pages in `ar` RTL and `en` LTR
