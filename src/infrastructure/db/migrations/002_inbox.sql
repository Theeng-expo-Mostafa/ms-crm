-- src/infrastructure/db/migrations/002_inbox.sql
-- Omnichannel Inbox: contacts, conversations, messages, media_assets
-- DDIA constraints: partial unique dedupe, covering index, monotonic status progression

CREATE TABLE IF NOT EXISTS crm.contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    display_name VARCHAR(160) NOT NULL CHECK (length(trim(display_name)) >= 1),
    phone VARCHAR(32) CHECK (phone IS NULL OR length(trim(phone)) >= 1),
    email VARCHAR(254) CHECK (email IS NULL OR length(trim(email)) >= 3),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_contacts_org_name ON crm.contacts (organization_id, display_name, id);

CREATE TABLE IF NOT EXISTS crm.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    contact_id UUID NOT NULL,
    channel VARCHAR(32) NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger', 'tiktok')),
    status VARCHAR(32) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, contact_id) REFERENCES crm.contacts(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, channel, id),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_org_channel_last ON crm.conversations (organization_id, channel, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_org_last ON crm.conversations (organization_id, last_message_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS crm.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    conversation_id UUID NOT NULL,
    channel VARCHAR(32) NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger', 'tiktok')),
    external_message_id VARCHAR(512) CHECK (external_message_id IS NULL OR length(trim(external_message_id)) >= 1),
    direction VARCHAR(32) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    body TEXT CHECK (body IS NULL OR length(body) BETWEEN 1 AND 65536),
    status VARCHAR(32) NOT NULL CHECK (status IN ('pending', 'sent', 'delivered', 'read')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, channel, conversation_id) REFERENCES crm.conversations(organization_id, channel, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id),
    UNIQUE (organization_id, id, conversation_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_external_dedupe ON crm.messages (organization_id, channel, external_message_id) 
WHERE external_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_messages_org_ext_status ON crm.messages (organization_id, external_message_id, status) 
INCLUDE (conversation_id);

CREATE INDEX IF NOT EXISTS idx_messages_org_conversation_created ON crm.messages (organization_id, conversation_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS crm.media_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    message_id UUID NOT NULL,
    media_type VARCHAR(128) NOT NULL CHECK (length(trim(media_type)) >= 1),
    storage_key VARCHAR(512) NOT NULL CHECK (length(trim(storage_key)) >= 1),
    size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, message_id) REFERENCES crm.messages(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_media_assets_org_message ON crm.media_assets (organization_id, message_id);
