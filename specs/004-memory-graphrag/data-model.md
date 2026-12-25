# Data Model — Spec 004 (`004-memory-graphrag`)

**Primary Reference**: `designing-data-intensive-applications` (DDIA — Ch. 2, 3, 4, 7, 9, 11, 12)  
**Engine**: PostgreSQL `18.6` (`server_version_num = 180006`) via `postgres.js`  
**Baseline Before Spec 004**: 16 migrations (`000`–`015`), **37 tables** (`crm`: 20, `wa_engine`: 9, `memory`: 8)  
**After Spec 004**: 18 migrations (`000`–`017`), **40 tables** (`crm`: 20, `wa_engine`: 9, `memory`: 11)

---

## 1. Migration `016_memory_pipeline_vector_outbox.sql` (Forward-Only Additive)

### Extended Existing Tables

#### `memory.datasets`
| Column | Type | Constraints / Default | DDIA Purpose |
|---|---|---|---|
| `description` | `TEXT` | `CHECK (description IS NULL OR length(description) <= 4096)` | Human context for dataset listing |
| `processing_status` | `VARCHAR(32)` | `NOT NULL DEFAULT 'ready' CHECK (processing_status IN ('ready', 'processing', 'error'))` | Operational state filter |
| `error_reason` | `TEXT` | `CHECK (error_reason IS NULL OR length(error_reason) <= 2048)` | Safe non-secret diagnostic |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Keyset/staleness ordering |

#### `memory.documents`
| Column | Type | Constraints / Default | DDIA Purpose |
|---|---|---|---|
| `mime_type` | `VARCHAR(128)` | `NOT NULL DEFAULT 'text/plain'` | Ingestion classification |
| `content_hash` | `BYTEA` | `CHECK (content_hash IS NULL OR octet_length(content_hash) = 32)` | SHA-256 content dedupe/change detection |
| `token_count` | `INT` | `NOT NULL DEFAULT 0 CHECK (token_count >= 0)` | Pre-computed token telemetry |
| `status` | `VARCHAR(32)` | `NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'processing', 'ready', 'error'))` | Per-document lifecycle |

Index: `idx_memory_documents_org_dataset_created` on `(organization_id, dataset_id, created_at DESC, id DESC)` (keyset pagination).

#### `memory.document_chunks`
| Column | Type | Constraints / Default | DDIA Purpose |
|---|---|---|---|
| `chunk_hash` | `BYTEA` | `CHECK (chunk_hash IS NULL OR octet_length(chunk_hash) = 32)` | Outbox idempotency/change key |
| `token_count` | `INT` | `NOT NULL DEFAULT 0 CHECK (token_count >= 0)` | Savings/coverage math |
| `embedding_version` | `VARCHAR(64)` | `NOT NULL DEFAULT 'none'` | Derived vector version tracking |
| `search_tsv` | `TSVECTOR` | `GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED` | Bilingual Arabic/English FTS |

Index: `idx_document_chunks_search_tsv` `GIN (search_tsv)`.  
Index: `idx_document_chunks_org_dataset_doc` on `(organization_id, dataset_id, document_id, ordinal)`.

#### `memory.session_turns`
| Column | Type | Constraints / Default | DDIA Purpose |
|---|---|---|---|
| `model_name` | `VARCHAR(128)` | `CHECK (model_name IS NULL OR length(trim(model_name)) >= 1)` | Model attribution |
| `tokens_in` | `INT` | `NOT NULL DEFAULT 0 CHECK (tokens_in >= 0)` | Input token accounting |
| `tokens_out` | `INT` | `NOT NULL DEFAULT 0 CHECK (tokens_out >= 0)` | Output token accounting |
| `latency_ms` | `INT` | `NOT NULL DEFAULT 0 CHECK (latency_ms >= 0)` | Latency telemetry |
| `channel_prefix` | `VARCHAR(64)` | `CHECK (channel_prefix IS NULL OR length(trim(channel_prefix)) >= 1)` | Channel grouping (`whatsapp`, `web`, etc.) |
| `trace` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(trace) = 'object')` | Bounded structured execution trace |

Index: `idx_session_turns_org_created` on `(organization_id, created_at DESC, id DESC)`.

### New Table 1: `memory.pipeline_runs`
| Column | Type | Constraints / Default |
|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `organization_id` | `UUID` | `NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT` |
| `dataset_id` | `UUID` | `NOT NULL`, composite FK `(organization_id, dataset_id) -> memory.datasets` |
| `pipeline_type` | `VARCHAR(32)` | `NOT NULL CHECK (pipeline_type IN ('ingest', 'cognify', 'memify', 'reindex'))` |
| `status` | `VARCHAR(32)` | `NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed'))` |
| `chunks_processed` | `INT` | `NOT NULL DEFAULT 0 CHECK (chunks_processed >= 0)` |
| `nodes_created` | `INT` | `NOT NULL DEFAULT 0 CHECK (nodes_created >= 0)` |
| `edges_created` | `INT` | `NOT NULL DEFAULT 0 CHECK (edges_created >= 0)` |
| `tokens_used` | `INT` | `NOT NULL DEFAULT 0 CHECK (tokens_used >= 0)` |
| `duration_ms` | `INT` | `NOT NULL DEFAULT 0 CHECK (duration_ms >= 0)` |
| `error_reason` | `TEXT` | `CHECK (error_reason IS NULL OR length(error_reason) <= 2048)` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `completed_at` | `TIMESTAMPTZ` | `CHECK (completed_at IS NULL OR completed_at >= created_at)` |

Index: `idx_pipeline_runs_org_created` on `(organization_id, created_at DESC, id DESC)`.

### New Table 2: `memory.vector_index_outbox`
| Column | Type | Constraints / Default |
|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `organization_id` | `UUID` | `NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT` |
| `dataset_id` | `UUID` | `NOT NULL` *(no restricting FK so delete tombstones survive dataset/doc deletion)* |
| `document_id` | `UUID` | `NOT NULL` |
| `chunk_id` | `UUID` | `NOT NULL` |
| `chunk_hash` | `BYTEA` | `CHECK (chunk_hash IS NULL OR octet_length(chunk_hash) = 32)` |
| `embedding_version` | `VARCHAR(64)` | `NOT NULL DEFAULT 'v1'` |
| `op` | `VARCHAR(16)` | `NOT NULL CHECK (op IN ('upsert', 'delete'))` |
| `state` | `VARCHAR(16)` | `NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'leased', 'retry', 'done', 'failed'))` |
| `attempts` | `INT` | `NOT NULL DEFAULT 0 CHECK (attempts >= 0)` |
| `lease_epoch` | `BIGINT` | `NOT NULL DEFAULT 0 CHECK (lease_epoch >= 0)` |
| `leased_until` | `TIMESTAMPTZ` | `NULL` |
| `next_attempt_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `last_error` | `TEXT` | `CHECK (last_error IS NULL OR length(last_error) <= 1024)` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `processed_at` | `TIMESTAMPTZ` | `NULL` |

Partial claim index: `idx_vector_outbox_claim` on `(next_attempt_at, created_at, id) WHERE state IN ('pending', 'retry')` — optimized for `FOR UPDATE SKIP LOCKED`.  
Coverage index: `idx_vector_outbox_org_chunk` on `(organization_id, chunk_id, state)`.

---

## 2. Migration `017_memory_graph_metrics_skills.sql` (Forward-Only Additive)

### Extended Existing Tables

#### `memory.graph_nodes`
| Column | Type | Constraints / Default |
|---|---|---|
| `node_kind` | `VARCHAR(32)` | `NOT NULL DEFAULT 'entity' CHECK (node_kind IN ('entity', 'document', 'chunk', 'summary', 'context', 'type'))` |
| `importance` | `REAL` | `NOT NULL DEFAULT 0.5 CHECK (importance >= 0 AND importance <= 1)` |
| `properties` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(properties) = 'object')` |

Index: `idx_graph_nodes_org_dataset_kind` on `(organization_id, dataset_id, node_kind, importance DESC)`.  
Unique expression/composite support for idempotent entity upserts: `uq_graph_nodes_org_dataset_type_label` on `(organization_id, dataset_id, entity_type, lower(label))` (prevents duplicate entity nodes on repeated ingestion).

#### `memory.graph_edges`
| Column | Type | Constraints / Default |
|---|---|---|
| `edge_class` | `VARCHAR(32)` | `NOT NULL DEFAULT 'semantic' CHECK (edge_class IN ('structural', 'semantic'))` |
| `provenance_document_id` | `UUID` | `NULL` (composite FK `(organization_id, dataset_id, provenance_document_id) -> memory.documents` ON DELETE SET NULL or nullable without restricting safe doc deletion — let's keep explicit nullable FK `ON DELETE RESTRICT` and delete dependent edges in `deleteDocumentTx` for strict integrity!) |

#### `memory.skills`
| Column | Type | Constraints / Default |
|---|---|---|
| `version` | `VARCHAR(32)` | `NOT NULL DEFAULT '1.0.0' CHECK (length(trim(version)) >= 1)` |
| `maintainer` | `VARCHAR(160)` | `CHECK (maintainer IS NULL OR length(trim(maintainer)) >= 1)` |
| `tags` | `TEXT[]` | `NOT NULL DEFAULT '{}'::text[]` |
| `declared_tools` | `TEXT[]` | `NOT NULL DEFAULT '{}'::text[]` |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` |

Index: `idx_memory_skills_org_active` on `(organization_id, dataset_id, updated_at DESC) WHERE is_active = true`.

#### `memory.memory_api_keys`
| Column | Type | Constraints / Default |
|---|---|---|
| `label` | `VARCHAR(160)` | `NOT NULL DEFAULT 'Memory Key' CHECK (length(trim(label)) >= 1)` |
| `scopes` | `TEXT[]` | `NOT NULL DEFAULT ARRAY['read']::text[]` |
| `expires_at` | `TIMESTAMPTZ` | `CHECK (expires_at IS NULL OR expires_at > created_at)` |

Partial active-key index: `idx_memory_api_keys_org_active` on `(organization_id, created_at DESC) WHERE revoked_at IS NULL`.

### New Table 3: `memory.dataset_graph_metrics`
| Column | Type | Constraints / Default |
|---|---|---|
| `organization_id` | `UUID` | `NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT` |
| `dataset_id` | `UUID` | `NOT NULL`, composite FK `(organization_id, dataset_id) -> memory.datasets` |
| `num_documents` | `INT` | `NOT NULL DEFAULT 0 CHECK (num_documents >= 0)` |
| `num_chunks` | `INT` | `NOT NULL DEFAULT 0 CHECK (num_chunks >= 0)` |
| `num_nodes` | `INT` | `NOT NULL DEFAULT 0 CHECK (num_nodes >= 0)` |
| `num_edges` | `INT` | `NOT NULL DEFAULT 0 CHECK (num_edges >= 0)` |
| `total_tokens` | `INT` | `NOT NULL DEFAULT 0 CHECK (total_tokens >= 0)` |
| `computed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| PRIMARY KEY | — | `(organization_id, dataset_id)` |
