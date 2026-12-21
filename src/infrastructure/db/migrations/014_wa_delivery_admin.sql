-- src/infrastructure/db/migrations/014_wa_delivery_admin.sql
-- Migration 014: WhatsApp Engine Delivery, Admin & Audit Protection
-- Spec 002 Gate G2
-- Expands API keys permissions, Webhook event types, Template provider link, and makes audit logs append-only

-- 1. wa_engine.wa_api_keys permissions & expiry
ALTER TABLE wa_engine.wa_api_keys
    ADD COLUMN IF NOT EXISTS permissions TEXT[] NOT NULL DEFAULT ARRAY['read', 'send']::TEXT[],
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_wa_api_keys_org_session_active
    ON wa_engine.wa_api_keys (organization_id, session_id)
    WHERE revoked_at IS NULL;

-- 2. wa_engine.wa_webhooks event types & deliveries failure code
ALTER TABLE wa_engine.wa_webhooks
    ADD COLUMN IF NOT EXISTS event_types TEXT[] NOT NULL DEFAULT ARRAY['inbound', 'status', 'session']::TEXT[];

ALTER TABLE wa_engine.wa_webhook_deliveries
    ADD COLUMN IF NOT EXISTS failure_code VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_wa_webhook_deliveries_order
    ON wa_engine.wa_webhook_deliveries (organization_id, webhook_id, attempted_at DESC, id DESC);

-- 3. wa_engine.wa_templates provider link and state
ALTER TABLE wa_engine.wa_templates
    ADD COLUMN IF NOT EXISTS provider_ref TEXT,
    ADD COLUMN IF NOT EXISTS provider_state VARCHAR(32) NOT NULL DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS provider_credential_id UUID;

ALTER TABLE wa_engine.wa_templates
    DROP CONSTRAINT IF EXISTS fk_wa_templates_provider_credential,
    ADD CONSTRAINT fk_wa_templates_provider_credential
        FOREIGN KEY (organization_id, provider_credential_id)
        REFERENCES crm.channel_credentials(organization_id, id) ON DELETE SET NULL;

-- 4. crm.organizations addon settings
ALTER TABLE crm.organizations
    ADD COLUMN IF NOT EXISTS addon_settings JSONB NOT NULL DEFAULT '{}'::JSONB;

-- 5. wa_engine.wa_audit_logs strictly append-only trigger
CREATE OR REPLACE FUNCTION wa_engine.prevent_wa_audit_logs_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'wa_engine.wa_audit_logs is strictly append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_wa_audit_logs_modification ON wa_engine.wa_audit_logs;
CREATE TRIGGER trg_prevent_wa_audit_logs_modification
BEFORE UPDATE OR DELETE ON wa_engine.wa_audit_logs
FOR EACH ROW EXECUTE FUNCTION wa_engine.prevent_wa_audit_logs_modification();

CREATE INDEX IF NOT EXISTS idx_wa_audit_logs_org_occurred
    ON wa_engine.wa_audit_logs (organization_id, occurred_at DESC, id DESC)
    INCLUDE (event_type, session_id);

-- 6. crm.dispatch_outbox gateway tasks claim index
CREATE INDEX IF NOT EXISTS idx_dispatch_outbox_gateway_claim
    ON crm.dispatch_outbox (state, available_at, id)
    WHERE state = 'pending';

