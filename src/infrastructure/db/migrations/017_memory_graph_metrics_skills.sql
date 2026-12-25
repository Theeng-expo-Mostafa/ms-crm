-- src/infrastructure/db/migrations/017_memory_graph_metrics_skills.sql
-- Migration 017: Memory Graph Enrichment, Dataset Graph Metrics, Skills & API Key Metadata
-- Spec 004 (004-memory-graphrag) — Forward-Only Additive DDIA Migration
-- References: DDIA Ch. 2 (graph metadata), Ch. 3 (pre-computed metrics & partial indexes), Ch. 4 (forward-only additive evolution)

-- 1. Extend memory.graph_nodes
ALTER TABLE memory.graph_nodes
    ADD COLUMN IF NOT EXISTS node_kind VARCHAR(32) NOT NULL DEFAULT 'entity'
        CHECK (node_kind IN ('entity', 'document', 'chunk', 'summary', 'context', 'type')),
    ADD COLUMN IF NOT EXISTS importance REAL NOT NULL DEFAULT 0.5
        CHECK (importance >= 0 AND importance <= 1),
    ADD COLUMN IF NOT EXISTS properties JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(properties) = 'object');

CREATE INDEX IF NOT EXISTS idx_graph_nodes_org_dataset_kind
    ON memory.graph_nodes (organization_id, dataset_id, node_kind, importance DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_graph_nodes_org_dataset_entity_label
    ON memory.graph_nodes (organization_id, dataset_id, entity_type, lower(label))
    WHERE node_kind = 'entity';

-- 2. Extend memory.graph_edges
ALTER TABLE memory.graph_edges
    ADD COLUMN IF NOT EXISTS edge_class VARCHAR(32) NOT NULL DEFAULT 'semantic'
        CHECK (edge_class IN ('structural', 'semantic')),
    ADD COLUMN IF NOT EXISTS provenance_document_id UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'memory.graph_edges'::regclass
          AND conname = 'fk_graph_edges_provenance_doc'
    ) THEN
        ALTER TABLE memory.graph_edges
            ADD CONSTRAINT fk_graph_edges_provenance_doc
            FOREIGN KEY (organization_id, dataset_id, provenance_document_id)
            REFERENCES memory.documents(organization_id, dataset_id, id)
            ON DELETE RESTRICT;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_graph_edges_org_dataset_provenance
    ON memory.graph_edges (organization_id, dataset_id, provenance_document_id)
    WHERE provenance_document_id IS NOT NULL;

-- 3. Extend memory.skills
ALTER TABLE memory.skills
    ADD COLUMN IF NOT EXISTS version VARCHAR(32) NOT NULL DEFAULT '1.0.0'
        CHECK (length(trim(version)) >= 1),
    ADD COLUMN IF NOT EXISTS maintainer VARCHAR(160)
        CHECK (maintainer IS NULL OR length(trim(maintainer)) >= 1),
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS declared_tools TEXT[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_memory_skills_org_active
    ON memory.skills (organization_id, dataset_id, updated_at DESC)
    WHERE is_active = true;

-- 4. Extend memory.memory_api_keys
ALTER TABLE memory.memory_api_keys
    ADD COLUMN IF NOT EXISTS label VARCHAR(160) NOT NULL DEFAULT 'Memory Key'
        CHECK (length(trim(label)) >= 1),
    ADD COLUMN IF NOT EXISTS scopes TEXT[] NOT NULL DEFAULT ARRAY['read']::text[],
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'memory.memory_api_keys'::regclass
          AND conname = 'chk_memory_api_keys_expires_after_created'
    ) THEN
        ALTER TABLE memory.memory_api_keys
            ADD CONSTRAINT chk_memory_api_keys_expires_after_created
            CHECK (expires_at IS NULL OR expires_at > created_at);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_memory_api_keys_org_active
    ON memory.memory_api_keys (organization_id, created_at DESC)
    WHERE revoked_at IS NULL;

-- 5. New Table: memory.dataset_graph_metrics (Derived Materialized Summary)
CREATE TABLE IF NOT EXISTS memory.dataset_graph_metrics (
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    num_documents INT NOT NULL DEFAULT 0 CHECK (num_documents >= 0),
    num_chunks INT NOT NULL DEFAULT 0 CHECK (num_chunks >= 0),
    num_nodes INT NOT NULL DEFAULT 0 CHECK (num_nodes >= 0),
    num_edges INT NOT NULL DEFAULT 0 CHECK (num_edges >= 0),
    total_tokens INT NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, dataset_id),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT
);
