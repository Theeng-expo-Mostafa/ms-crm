-- src/infrastructure/db/migrations/012_wa_session_accounts.sql
-- Migration 012: WhatsApp Session Accounts, Generation Fencing & Channel Routing
-- Spec 002 Gate G2
-- Adds generation counter, restore allowance, risk acknowledgement, and route mapping

-- 1. wa_engine.wa_sessions extensions
ALTER TABLE wa_engine.wa_sessions
    ADD COLUMN IF NOT EXISTS generation BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS restore_allowed BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS risk_acknowledged BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sync_cursor TEXT;

CREATE INDEX IF NOT EXISTS idx_wa_sessions_restore 
    ON wa_engine.wa_sessions (organization_id, id) 
    WHERE restore_allowed = true;

CREATE INDEX IF NOT EXISTS idx_wa_sessions_org_generation 
    ON wa_engine.wa_sessions (organization_id, id, generation);

-- 2. crm.channel_credentials extensions for provider route mapping
ALTER TABLE crm.channel_credentials
    ADD COLUMN IF NOT EXISTS external_account_ref TEXT,
    ADD COLUMN IF NOT EXISTS route_id UUID DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS uq_channel_credentials_route_id 
    ON crm.channel_credentials (route_id) 
    WHERE route_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_channel_credentials_channel_acc_ref 
    ON crm.channel_credentials (channel, external_account_ref) 
    WHERE external_account_ref IS NOT NULL;
