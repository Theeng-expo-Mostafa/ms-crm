-- src/infrastructure/db/migrations/011_memory_graph.sql
-- Knowledge Graph & Memory Skills: graph_nodes, graph_edges, skills, memory_api_keys
-- Recursive traversal indexes, weighted edges, dataset-scoped composite keys

CREATE TABLE IF NOT EXISTS memory.graph_nodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    source_chunk_id UUID,
    entity_type VARCHAR(80) NOT NULL CHECK (length(trim(entity_type)) >= 1),
    label VARCHAR(256) NOT NULL CHECK (length(trim(label)) >= 1),
    community_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, dataset_id, source_chunk_id) REFERENCES memory.document_chunks(organization_id, dataset_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, dataset_id, id),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS memory.graph_edges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    from_node_id UUID NOT NULL,
    to_node_id UUID NOT NULL,
    relation_type VARCHAR(80) NOT NULL CHECK (length(trim(relation_type)) >= 1),
    weight NUMERIC(6,5) NOT NULL CHECK (weight >= 0 AND weight <= 1),
    explanation VARCHAR(4096) CHECK (explanation IS NULL OR length(trim(explanation)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, dataset_id, from_node_id) REFERENCES memory.graph_nodes(organization_id, dataset_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, dataset_id, to_node_id) REFERENCES memory.graph_nodes(organization_id, dataset_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, dataset_id, from_node_id, to_node_id, relation_type),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_graph_edges_org_dataset_from 
ON memory.graph_edges (organization_id, dataset_id, from_node_id);

CREATE INDEX IF NOT EXISTS idx_graph_edges_org_dataset_to 
ON memory.graph_edges (organization_id, dataset_id, to_node_id);

CREATE TABLE IF NOT EXISTS memory.skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 65536),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS memory.memory_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID,
    key_digest BYTEA UNIQUE NOT NULL CHECK (octet_length(key_digest) = 32),
    revoked_at TIMESTAMPTZ CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_memory_api_keys_digest 
ON memory.memory_api_keys (key_digest);
