# Research & Evidence Decisions — Spec 004 (`004-memory-graphrag`)

**Date**: 2026-12-25  
**Upstream Reference**: `topoteretes/cognee` `v1.6.19` (Commit `8cbd05c`, gitignored `_references/cognee`)  
**Inherited REA Evidence (from Spec 003 `research.md`)**:
- `cognee-frontend/src/app/(graph)`: Parent `ev_073a55832a79ae6418417d05e933a1adf8a3008821bec48eb20d8a29977cf184`, Root SHA-256 `da1c7a211910dee18fc59e1ce9a34f7f671e52b11a247d530f68976297856249`, 6 files, 0 parse failures.
- `cognee-frontend/src/app/(app)`: Parent `ev_9c8b0f0f08e5b034ea5e33eadf8590383f8cc3e77bfcabf56f970fc6c28c32a6`, Root SHA-256 `f9f488286e85f10d9ce9670f9c7609300f9e9af5b9c6daa1256a0d8cb577a893`, 186 files, 0 parse failures.
- Visual captures (Spec 003): `_references/ui-screenshots/cognee-dashboard.png`, `_references/ui-screenshots/cognee-canvas-mindmap.png`.

---

## Key Architecture Decisions

### D1: PostgreSQL 18.6 as System of Record + Transactional Outbox (DDIA Ch. 2, 11, 12)
- **Decision**: Keep `memory.document_chunks` in PostgreSQL 18.6 as the single authoritative record. Never perform dual writes to PostgreSQL and LanceDB in the same HTTP request. Enqueue indexing and deletion tombstones into `memory.vector_index_outbox` inside the same PG transaction (`ingestDocumentTx`, `deleteDocumentTx`, `deleteDatasetTx`).
- **Rationale**: Prevents split-brain drift when vector indexing crashes or when LanceDB is disabled in low-RAM environments.

### D2: Pre-computed `memory.dataset_graph_metrics`
- **Decision**: Add `memory.dataset_graph_metrics` updated transactionally on ingest/delete.
- **Rationale**: Spec 003 identified expensive graph scans (`COG-5726`) when rendering dataset dashboards. Summary endpoints read a single B-tree row per dataset.

### D3: PostgreSQL 18 `WITH RECURSIVE ... CYCLE` Graph Traversal
- **Decision**: Implement `getDatasetGraph`, `getGovernanceGraph`, `traceShortestPath`, and `getImpactNeighborhood` directly inside PostgreSQL 18.6 using `WITH RECURSIVE` and native `CYCLE node_id SET is_cycle USING cycle_path` with bounded hops (`maxHops <= 4`).
- **Rationale**: Zero extra graph database process; preserves `< 80 MB` single-process Node.js RSS budget and strict multi-tenant FK isolation.

### D4: Bilingual Full-Text Search (`to_tsvector('simple', body)`)
- **Decision**: Use a `STORED` generated column `search_tsv` with `to_tsvector('simple', body)` and a `GIN` index on `memory.document_chunks`.
- **Rationale**: Works identically for Arabic and English without missing stems or external language dictionaries, and supports instant fallback when vector search is disabled.

### D5: Strictly Lazy `@lancedb/lancedb` Isolation
- **Decision**: Zero static imports of `@lancedb/lancedb` anywhere in `src/`. Only `src/infrastructure/memory/vector-lancedb.js` may invoke dynamic `import("@lancedb/lancedb")`, and only when `vectorEnabled` is explicitly activated (e.g., `MS_CRM_VECTOR_ENABLED=true`).
- **Rationale**: Keeps cold-start RSS well under 80 MB and prevents native module load failures on environments without vector storage enabled.

### D6: Route-Specific 128 KiB Ingestion Body Limit
- **Decision**: Mount `bodyLimit({ maxSize: 131072 })` for `POST /api/memory/datasets/:id/documents` while keeping the global 16 KiB limit across all other `/api/*` endpoints (coordinated with `sessionMiddleware` content-length guard).
- **Rationale**: Supports real multi-paragraph Markdown/policy documents up to 128 KiB without relaxing global DoS protection on small CRM endpoints.

### D7: Deterministic Zero-LLM Domain Extraction
- **Decision**: `src/domain/memory/chunker.js` chunks text deterministically (paragraph/sentence boundaries with overlap), extracts entities/terms (supporting Arabic Unicode ranges `\u0600-\u06FF` and Latin identifiers/capitalized phrases/emails/phones/headings), computes token counts (`Math.ceil(words * 1.35)` / char heuristic), and links structural (`document -> chunk`, `chunk -> entity`) and semantic (`entity <-> entity` co-occurrence) edges without calling external LLMs or `node:crypto` or `Date.now()`.
- **Rationale**: Makes ingestion reproducible, testable, fast, and usable immediately with zero API keys.

### D8: Real PG-Backed Overview Cards (No Cloud Upsells)
- **Decision**: Replace Cognee local-mode Cloud upsell cards discovered in Spec 003 with 4 live PostgreSQL widgets: mini-graph preview counts, explicitly labeled estimated token/cost savings (`isEstimated: true`), indexed vs total chunk coverage, and recent `pipeline_runs`.
