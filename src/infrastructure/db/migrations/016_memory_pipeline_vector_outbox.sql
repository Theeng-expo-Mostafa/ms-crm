-- src/infrastructure/db/migrations/016_memory_pipeline_vector_outbox.sql
-- Migration 016: Memory Pipeline Runs, Bilingual FTS, Session Telemetry & Vector Index Outbox
-- Spec 004 (004-memory-graphrag) — Forward-Only Additive DDIA Migration
-- References: DDIA Ch. 3 (GIN tsvector, keyset & partial indexes), Ch. 4 (evolution), Ch. 7/9 (SKIP LOCKED + lease_epoch), Ch. 11/12 (zero dual writes)

-- 1. Extend memory.datasets
ALTER TABLE memory.datasets
    ADD COLUMN IF NOT EXISTS description TEXT CHECK (description IS NULL OR length(description) <= 4096),
    ADD COLUMN IF NOT EXISTS processing_status VARCHAR(32) NOT NULL DEFAULT 'ready'
        CHECK (processing_status IN ('ready', 'processing', 'error')),
    ADD COLUMN IF NOT EXISTS error_reason TEXT CHECK (error_reason IS NULL OR length(error_reason) <= 2048),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_memory_datasets_org_updated
    ON memory.datasets (organization_id, updated_at DESC, id DESC);

-- 2. Extend memory.documents
ALTER TABLE memory.documents
    ADD COLUMN IF NOT EXISTS mime_type VARCHAR(128) NOT NULL DEFAULT 'text/plain',
    ADD COLUMN IF NOT EXISTS content_hash BYTEA CHECK (content_hash IS NULL OR octet_length(content_hash) = 32),
    ADD COLUMN IF NOT EXISTS token_count INT NOT NULL DEFAULT 0 CHECK (token_count >= 0),
    ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'ready'
        CHECK (status IN ('pending', 'processing', 'ready', 'error'));

CREATE INDEX IF NOT EXISTS idx_memory_documents_org_dataset_created
    ON memory.documents (organization_id, dataset_id, created_at DESC, id DESC);

-- 3. Extend memory.document_chunks (System of Record + Bilingual GIN FTS)
ALTER TABLE memory.document_chunks
    ADD COLUMN IF NOT EXISTS chunk_hash BYTEA CHECK (chunk_hash IS NULL OR octet_length(chunk_hash) = 32),
    ADD COLUMN IF NOT EXISTS token_count INT NOT NULL DEFAULT 0 CHECK (token_count >= 0),
    ADD COLUMN IF NOT EXISTS embedding_version VARCHAR(64) NOT NULL DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED;

CREATE INDEX IF NOT EXISTS idx_document_chunks_search_tsv
    ON memory.document_chunks USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS idx_document_chunks_org_dataset_doc
    ON memory.document_chunks (organization_id, dataset_id, document_id, ordinal);

-- 4. Extend memory.session_turns (Token, Latency, Channel & Trace Telemetry)
ALTER TABLE memory.session_turns
    ADD COLUMN IF NOT EXISTS model_name VARCHAR(128) CHECK (model_name IS NULL OR length(trim(model_name)) >= 1),
    ADD COLUMN IF NOT EXISTS tokens_in INT NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
    ADD COLUMN IF NOT EXISTS tokens_out INT NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
    ADD COLUMN IF NOT EXISTS latency_ms INT NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    ADD COLUMN IF NOT EXISTS channel_prefix VARCHAR(64) CHECK (channel_prefix IS NULL OR length(trim(channel_prefix)) >= 1),
    ADD COLUMN IF NOT EXISTS trace JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(trace) = 'object');

CREATE INDEX IF NOT EXISTS idx_session_turns_org_created
    ON memory.session_turns (organization_id, created_at DESC, id DESC);

-- 5. New Table: memory.pipeline_runs
CREATE TABLE IF NOT EXISTS memory.pipeline_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    pipeline_type VARCHAR(32) NOT NULL CHECK (pipeline_type IN ('ingest', 'cognify', 'memify', 'reindex')),
    status VARCHAR(32) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    chunks_processed INT NOT NULL DEFAULT 0 CHECK (chunks_processed >= 0),
    nodes_created INT NOT NULL DEFAULT 0 CHECK (nodes_created >= 0),
    edges_created INT NOT NULL DEFAULT 0 CHECK (edges_created >= 0),
    tokens_used INT NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
    duration_ms INT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    error_reason TEXT CHECK (error_reason IS NULL OR length(error_reason) <= 2048),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ CHECK (completed_at IS NULL OR completed_at >= created_at),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_pipeline_runs_org_created
    ON memory.pipeline_runs (organization_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_pipeline_runs_org_dataset
    ON memory.pipeline_runs (organization_id, dataset_id, created_at DESC);

-- 6. New Table: memory.vector_index_outbox (Transactional Outbox — Zero Dual Writes)
-- Intentionally omits restricting FKs on dataset_id/document_id/chunk_id so 'delete' tombstones survive source row removal.
CREATE TABLE IF NOT EXISTS memory.vector_index_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    document_id UUID NOT NULL,
    chunk_id UUID NOT NULL,
    chunk_hash BYTEA CHECK (chunk_hash IS NULL OR octet_length(chunk_hash) = 32),
    embedding_version VARCHAR(64) NOT NULL DEFAULT 'v1',
    op VARCHAR(16) NOT NULL CHECK (op IN ('upsert', 'delete')),
    state VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'leased', 'retry', 'done', 'failed')),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    lease_epoch BIGINT NOT NULL DEFAULT 0 CHECK (lease_epoch >= 0),
    leased_until TIMESTAMPTZ,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 1024),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ,
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_vector_outbox_claim
    ON memory.vector_index_outbox (next_attempt_at, created_at, id)
    WHERE state IN ('pending', 'retry');

CREATE INDEX IF NOT EXISTS idx_vector_outbox_org_chunk
    ON memory.vector_index_outbox (organization_id, chunk_id, state);
