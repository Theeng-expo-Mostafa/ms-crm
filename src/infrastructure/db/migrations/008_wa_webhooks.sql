-- src/infrastructure/db/migrations/008_wa_webhooks.sql
-- WhatsApp Engine Webhooks: wa_webhooks, wa_webhook_deliveries
-- Delivery attempt tracking, HTTPS target verification, composite tenant FKs

CREATE TABLE IF NOT EXISTS wa_engine.wa_webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL,
    target_url VARCHAR(2048) NOT NULL CHECK (target_url ~* '^https://'),
    signing_secret JSONB NOT NULL CHECK (jsonb_typeof(signing_secret) = 'object'),
    active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    webhook_id UUID NOT NULL,
    external_event_id VARCHAR(160) NOT NULL CHECK (length(trim(external_event_id)) >= 1),
    state VARCHAR(32) NOT NULL CHECK (state IN ('pending', 'succeeded', 'failed')),
    attempt INT NOT NULL CHECK (attempt >= 1),
    http_status INT CHECK (http_status IS NULL OR http_status BETWEEN 100 AND 599),
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, webhook_id) REFERENCES wa_engine.wa_webhooks(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, webhook_id, external_event_id, attempt),
    UNIQUE (organization_id, id)
);
