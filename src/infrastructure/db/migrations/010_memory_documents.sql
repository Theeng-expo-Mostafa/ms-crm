-- src/infrastructure/db/migrations/010_memory_documents.sql
-- Memory Documents & Turns: datasets, documents, document_chunks, session_turns
-- DDIA constraints: composite document FK on tenant+dataset, chunk ordering, session turn ordering

CREATE TABLE IF NOT EXISTS memory.datasets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    name VARCHAR(160) NOT NULL CHECK (length(trim(name)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS memory.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    title VARCHAR(256) NOT NULL CHECK (length(trim(title)) >= 1),
    source_ref VARCHAR(1024) NOT NULL CHECK (length(trim(source_ref)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id) REFERENCES memory.datasets(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, dataset_id, id),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS memory.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    dataset_id UUID NOT NULL,
    document_id UUID NOT NULL,
    ordinal INT NOT NULL CHECK (ordinal >= 0),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 65536),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, dataset_id, document_id) REFERENCES memory.documents(organization_id, dataset_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, document_id, ordinal),
    UNIQUE (organization_id, dataset_id, id),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS memory.session_turns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    conversation_id UUID NOT NULL,
    ordinal INT NOT NULL CHECK (ordinal >= 0),
    role VARCHAR(32) NOT NULL CHECK (role IN ('user', 'assistant')),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 65536),
    memory_state VARCHAR(32) NOT NULL DEFAULT 'none' CHECK (memory_state IN ('none', 'remember', 'saved')),
    cost NUMERIC(14,6) NOT NULL DEFAULT 0 CHECK (cost >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, conversation_id) REFERENCES crm.conversations(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, conversation_id, ordinal),
    UNIQUE (organization_id, id)
);
