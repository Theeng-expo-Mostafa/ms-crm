-- src/infrastructure/db/migrations/007_wa_sessions.sql
-- WhatsApp Engine Sessions: wa_sessions, wa_auth_state, wa_api_keys
-- Composite tenant isolation, SHA-256 key digests only, chat vs session scope check

CREATE TABLE IF NOT EXISTS wa_engine.wa_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    label VARCHAR(120) NOT NULL CHECK (length(trim(label)) >= 1),
    phone VARCHAR(32) CHECK (phone IS NULL OR length(trim(phone)) >= 1),
    status VARCHAR(32) NOT NULL DEFAULT 'offline' CHECK (status IN ('offline', 'pairing', 'online', 'error')),
    proxy_envelope JSONB CHECK (proxy_envelope IS NULL OR jsonb_typeof(proxy_envelope) = 'object'),
    simulate_typing BOOLEAN NOT NULL DEFAULT false,
    send_pacing JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(send_pacing) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_auth_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL,
    state_key VARCHAR(256) NOT NULL CHECK (length(trim(state_key)) >= 1),
    secret_envelope JSONB NOT NULL CHECK (jsonb_typeof(secret_envelope) = 'object'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, session_id, state_key),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL,
    chat_ref VARCHAR(256) CHECK (chat_ref IS NULL OR length(trim(chat_ref)) >= 1),
    scope VARCHAR(32) NOT NULL CHECK (scope IN ('session', 'chat')),
    key_digest BYTEA UNIQUE NOT NULL CHECK (octet_length(key_digest) = 32),
    revoked_at TIMESTAMPTZ CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    CHECK ((scope = 'chat' AND chat_ref IS NOT NULL) OR (scope = 'session' AND chat_ref IS NULL)),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_wa_api_keys_token_digest 
ON wa_engine.wa_api_keys (key_digest);
