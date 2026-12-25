# Implementation Plan: Memory & GraphRAG Workbench (Spec 004)

**Branch**: `agent/spec-004-memory-graphrag` (stacked on `agent/spec-003-reference-cloning` `e4fab94`) | **Date**: 2026-12-25 | **Spec**: [`spec.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/004-memory-graphrag/spec.md)

**Input**: Feature specification from `/specs/004-memory-graphrag/spec.md`

## Summary

Implement the native MS - CRM Memory & GraphRAG Workbench (`004-memory-graphrag`) derived from the Spec 003 Cognee `v1.6.19` blueprint. The backend adds two forward-only DDIA migrations (`016` and `017`, expanding from 37 to 40 tables), pure deterministic domain logic (`src/domain/memory/`), Clean Architecture ports and use cases (`src/application/`), transactional PostgreSQL 18.6 repositories and `WITH RECURSIVE ... CYCLE` graph traversal, lazy dynamic `@lancedb/lancedb` vector fallback, and full `/api/memory/*` Hono HTTP routes with SSE events. The frontend (owned by `hydrogen-ui-qa`) delivers 7 bilingual Dark Glassmorphism views including a pure Vanilla HTML5 Canvas 2D Mindmap.

## Technical Context

**Language/Version**: Pure JavaScript ES Modules (`"type": "module"`, Node.js >= 22) with strict JSDoc (`tsc -p jsconfig.json --checkJs --noEmit`)

**Primary Dependencies**: `hono`, `@hono/node-server`, `postgres`, `zod`, `@lancedb/lancedb` (strictly lazy dynamic `import()` only), `gsap` (UI)

**Storage**: PostgreSQL `18.6` (`server_version_num = 180006`) — schema `memory` (11 tables after `016`–`017`; 40 total tables across `crm`, `wa_engine`, `memory`)

**Testing**: Node.js built-in test runner (`node --test`) — unit, architecture, DB integration, HTTP integration, and quickstart RSS benchmark

**Target Platform**: Linux server / Docker / Cloud Dev + Windows local dev (no Docker required)

**Project Type**: Single-process Modular Monolith web application (`src/main.js`)

**Performance Goals**: `< 0.5 ms` indexed summary queries via `dataset_graph_metrics`, bounded graph traversals (`maxHops <= 4`, `maxNodes <= 1000`), fast bilingual `GIN tsvector` recall

**Constraints**: Startup RSS `< 80 MB`, zero React/Next/ORM/Redis/SQLite/Python, zero dual writes, zero static imports of `@lancedb/lancedb`, never touch migrations `000`–`015`

**Scale/Scope**: 11 `memory.*` tables, 24 `/api/memory/*` endpoints, 7 bilingual `/memory/*` pages + Canvas 2D Mindmap, 3 SSE invalidation events

## Constitution Check

*GATE: Passed before Phase 0 and verified against Constitution v1.1.0.*

### 1. Clean Architecture Checklist (`clean-architecture`)
- [x] **Dependency Rule (Inward-Only):** `src/domain/memory/` imports ZERO outer modules (`application`, `infrastructure`, `web`, `hono`, `postgres`, `@lancedb/lancedb`, `node:crypto`, or `Date.now()`).
- [x] **Plain DTOs / Ports:** `src/application/ports/memory.port.js` defines `MemoryRepositoryPort`, `MemoryVectorPort`, and `GraphQueryPort` using plain JS objects only — zero SQL rows or Hono `Context` leakage.
- [x] **Use Case Boundary:** Hono routes in `src/infrastructure/http/routes/memory.js` delegate strictly to use cases in `src/application/use-cases/memory-*.js`, never calling repositories directly.
- [x] **DIP & Lazy Isolation:** `@lancedb/lancedb` is isolated behind `MemoryVectorPort` with lazy dynamic `import()` exclusively inside `src/infrastructure/memory/vector-lancedb.js`, guarded by `tests/unit/architecture.test.js`.
- [x] **Reference Isolation:** Zero runtime imports from `_references/` or Cognee anywhere in `src/`.

### 2. DDIA Checklist (`designing-data-intensive-applications`)
- [x] **System of Record (Ch. 2, 11):** `memory.document_chunks` in PostgreSQL 18.6 is the sole authoritative store. LanceDB is a rebuildable derived index.
- [x] **Zero Dual Writes (Ch. 11, 12):** `ingestDocumentTx` writes document, chunks, extracted graph nodes/edges, `pipeline_runs`, `vector_index_outbox` rows, and refreshed `dataset_graph_metrics` in ONE PostgreSQL transaction.
- [x] **Fenced Work Queue (Ch. 7, 9):** `memory.vector_index_outbox` uses partial index `WHERE state IN ('pending', 'retry')`, `FOR UPDATE SKIP LOCKED`, and monotonic `lease_epoch BIGINT`.
- [x] **Cycle-Safe Graph Queries (Ch. 2):** `src/infrastructure/memory/postgres-graph.js` uses PostgreSQL 18 `WITH RECURSIVE ... CYCLE` with strict hop bounds (`1..4`).
- [x] **Indexing & Pagination (Ch. 3):** Tenant-prefixed B-tree indexes, keyset cursor pagination on documents and sessions, `GIN` on generated `search_tsv` (`to_tsvector('simple', body)`), and pre-computed `memory.dataset_graph_metrics`.
- [x] **Forward-Only Evolution (Ch. 4):** Migrations `016` and `017` are strictly additive (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`). Migrations `000`–`015` remain untouched.
- [x] **Security & Tenant Isolation:** Composite foreign keys `(organization_id, ref_id)`, session-derived `organization_id`, digest-hashed `BYTEA(32)` API keys shown once on creation, CSRF Origin checks, and OWNER-only mutations.

## Project Structure

### Documentation (this feature)

```text
specs/004-memory-graphrag/
├── spec.md              # User stories, requirements, acceptance criteria
├── plan.md              # This file (architecture + DDIA/CA gates)
├── research.md          # Cognee v1.6.19 REA evidence & technical decisions
├── data-model.md        # Forward-only migrations 016–017 & 40-table inventory
├── quickstart.md        # Migration, seed, test, and RSS verification steps
├── contracts/
│   ├── api.md           # Exact /api/memory/* HTTP & SSE contracts
│   └── ui.md            # 7 bilingual pages & Canvas 2D Mindmap contract
└── tasks.md             # Dependency-ordered task list
```

### Source Code (repository root)

```text
src/
├── domain/memory/
│   ├── chunker.js                   # Pure deterministic chunking, entity/edge extraction, token/cost estimation
│   └── metrics.js                   # Pure graph mode classification, shape/color mapping, coverage/savings math
├── application/
│   ├── ports/memory.port.js         # MemoryRepositoryPort, MemoryVectorPort, GraphQueryPort DTOs
│   └── use-cases/
│       ├── memory-datasets.js       # Overview, datasets CRUD, atomic ingestion, document delete
│       ├── memory-graph.js          # Summary, graph modes, governance, shortest path, impact neighborhood
│       ├── memory-search.js         # Bilingual FTS + optional vector + graph expansion hybrid recall
│       └── memory-sessions-skills.js # Sessions, stats, detail, skills CRUD, memory API keys
├── infrastructure/
│   ├── db/
│   │   ├── migrations/
│   │   │   ├── 016_memory_pipeline_vector_outbox.sql
│   │   │   └── 017_memory_graph_metrics_skills.sql
│   │   └── repositories/memory.js   # Tenant-scoped postgres.js SQL, atomic ingestDocumentTx, outbox claim
│   ├── memory/
│   │   ├── postgres-graph.js        # PG 18 WITH RECURSIVE ... CYCLE traversal adapter
│   │   └── vector-lancedb.js        # Lazy dynamic @lancedb/lancedb adapter with safe FTS fallback
│   └── http/
│       ├── app.js                   # Mount /api/memory + route-specific 128 KiB bodyLimit before 16 KiB global
│       ├── session-middleware.js    # Allow 128 KiB on POST /api/memory/datasets/*/documents only
│       ├── events-bus.js            # Allow memory.* SSE invalidation payloads
│       └── routes/memory.js         # All /api/memory/* Hono routes
└── web/                             # Owned by hydrogen-ui-qa (7 pages + Canvas 2D Mindmap)

tests/
├── unit/
│   ├── architecture.test.js         # Add lazy @lancedb/lancedb & domain/memory purity assertions
│   └── memory-domain.test.js        # Pure domain unit tests
└── integration/
    ├── migrations.test.js           # Updated 37 → 40 tables / 18 migrations assertions
    ├── wa-migrations.test.js        # Updated 37 → 40 tables / 18 migrations assertions
    ├── memory-db.test.js            # 016–017, tenant isolation, CYCLE, SKIP LOCKED, GIN Arabic+English FTS
    └── memory-http.test.js          # Full /api/memory/* matrix, RBAC, CSRF, 128 KiB limit, cross-tenant 404
```

**Structure Decision**: Extends the existing single-process Modular Monolith in `src/` with parallel `memory` slices across all Clean Architecture layers (`domain/memory`, `application/use-cases/memory-*`, `infrastructure/memory`, `infrastructure/db/repositories/memory.js`, `infrastructure/http/routes/memory.js`).

## Complexity Tracking

No Constitution violations. Table expansion from 37 to 40 tables is explicitly authorized by Constitution v1.1.0 Principle III and Spec 003 `data-model.md`.
