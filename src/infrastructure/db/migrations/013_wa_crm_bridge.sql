-- src/infrastructure/db/migrations/013_wa_crm_bridge.sql
-- Migration 013: WhatsApp and CRM Bridge (Conversations & Messages)
-- Spec 002 Gate G2
-- Links conversations to either Baileys session or Channel Credential (mutually exclusive)
-- Adds provider timestamp and provider message reference to messages

-- 1. crm.conversations extensions
ALTER TABLE crm.conversations
    ADD COLUMN IF NOT EXISTS wa_session_id UUID,
    ADD COLUMN IF NOT EXISTS channel_credential_id UUID,
    ADD COLUMN IF NOT EXISTS provider_chat_ref TEXT;

-- Composite foreign keys ensuring strict tenant boundary isolation
ALTER TABLE crm.conversations
    DROP CONSTRAINT IF EXISTS fk_conversations_wa_session,
    ADD CONSTRAINT fk_conversations_wa_session
        FOREIGN KEY (organization_id, wa_session_id) 
        REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE SET NULL;

ALTER TABLE crm.conversations
    DROP CONSTRAINT IF EXISTS fk_conversations_channel_credential,
    ADD CONSTRAINT fk_conversations_channel_credential
        FOREIGN KEY (organization_id, channel_credential_id) 
        REFERENCES crm.channel_credentials(organization_id, id) ON DELETE SET NULL;

ALTER TABLE crm.conversations
    DROP CONSTRAINT IF EXISTS chk_conversations_source_exclusivity,
    ADD CONSTRAINT chk_conversations_source_exclusivity
        CHECK (wa_session_id IS NULL OR channel_credential_id IS NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_conversations_org_wa_session_chat_ref
    ON crm.conversations (organization_id, wa_session_id, provider_chat_ref)
    WHERE wa_session_id IS NOT NULL AND provider_chat_ref IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_conversations_org_cred_chat_ref
    ON crm.conversations (organization_id, channel_credential_id, provider_chat_ref)
    WHERE channel_credential_id IS NOT NULL AND provider_chat_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_org_wa_session
    ON crm.conversations (organization_id, wa_session_id, last_message_at DESC, id DESC)
    WHERE wa_session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_org_cred
    ON crm.conversations (organization_id, channel_credential_id, last_message_at DESC, id DESC)
    WHERE channel_credential_id IS NOT NULL;

-- 2. crm.messages extensions
ALTER TABLE crm.messages
    ADD COLUMN IF NOT EXISTS provider_occurred_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS provider_message_ref TEXT;

-- Covering partial index for Customer Service Window (24h CSW) check
CREATE INDEX IF NOT EXISTS idx_messages_org_conv_provider_occurred
    ON crm.messages (organization_id, conversation_id, provider_occurred_at DESC)
    WHERE direction = 'inbound' AND provider_occurred_at IS NOT NULL;
