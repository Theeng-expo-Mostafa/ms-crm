-- src/infrastructure/db/migrations/001_identity.sql
-- Identity & Access Management: organizations, users, members, sessions
-- Adheres to DDIA and Clean Architecture: composite tenant keys, token digests only

CREATE TABLE IF NOT EXISTS crm.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(64) UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,64}$'),
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(254) UNIQUE NOT NULL CHECK (length(trim(email)) >= 3 AND email = lower(trim(email))),
    password_verifier VARCHAR(512) NOT NULL CHECK (length(password_verifier) >= 1),
    display_name VARCHAR(120) NOT NULL CHECK (length(trim(display_name)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES crm.users(id) ON DELETE RESTRICT,
    role VARCHAR(32) NOT NULL CHECK (role IN ('OWNER', 'STAFF')),
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, user_id),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS crm.sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL,
    token_digest BYTEA UNIQUE NOT NULL CHECK (octet_length(token_digest) = 32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
    revoked_at TIMESTAMPTZ CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    FOREIGN KEY (organization_id, user_id) REFERENCES crm.members(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_sessions_org_user ON crm.sessions (organization_id, user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_digest ON crm.sessions (token_digest);
