-- src/infrastructure/db/migrations/004_configuration.sql
-- Configuration: agent_profiles, ai_credentials, channel_credentials, guardrail_rules
-- Encrypted secret envelopes, tenant uniqueness per provider/channel

CREATE TABLE IF NOT EXISTS crm.agent_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    settings JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS crm.ai_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    provider VARCHAR(64) NOT NULL CHECK (length(trim(provider)) >= 1),
    secret_envelope JSONB NOT NULL CHECK (jsonb_typeof(secret_envelope) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, provider),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS crm.channel_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    channel VARCHAR(32) NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger', 'tiktok')),
    secret_envelope JSONB NOT NULL CHECK (jsonb_typeof(secret_envelope) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, channel),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS crm.guardrail_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    rule_type VARCHAR(32) NOT NULL CHECK (rule_type IN ('forbidden_word', 'policy')),
    rule_value VARCHAR(1024) NOT NULL CHECK (length(trim(rule_value)) >= 1),
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, rule_type, rule_value),
    UNIQUE (organization_id, id)
);
