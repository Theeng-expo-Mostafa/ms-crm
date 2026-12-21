-- src/infrastructure/db/migrations/006_queues.sql
-- Queueing & Delivery: inbound_buffer, dispatch_outbox
-- DDIA constraints: SKIP LOCKED indexes, claim/lease fencing, transactional outbox idempotency

CREATE TABLE IF NOT EXISTS crm.inbound_buffer (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    conversation_id UUID NOT NULL,
    message_id UUID NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'claimed', 'acked')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    available_at TIMESTAMPTZ NOT NULL CHECK (available_at >= received_at),
    claim_token UUID,
    claimed_until TIMESTAMPTZ,
    FOREIGN KEY (organization_id, message_id, conversation_id) REFERENCES crm.messages(organization_id, id, conversation_id) ON DELETE RESTRICT,
    CHECK ((state = 'claimed' AND claim_token IS NOT NULL AND claimed_until IS NOT NULL) OR (state != 'claimed')),
    UNIQUE (organization_id, message_id),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_inbound_buffer_queued 
ON crm.inbound_buffer (organization_id, conversation_id, available_at, received_at, id) 
WHERE state = 'queued';

CREATE INDEX IF NOT EXISTS idx_inbound_buffer_claimed 
ON crm.inbound_buffer (claimed_until) 
WHERE state = 'claimed';

CREATE TABLE IF NOT EXISTS crm.dispatch_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    event_key VARCHAR(160) NOT NULL CHECK (length(trim(event_key)) >= 1),
    event_type VARCHAR(80) NOT NULL CHECK (length(trim(event_type)) >= 1),
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    state VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'leased', 'sent', 'unconfirmed')),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    lease_token UUID,
    leased_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((state = 'leased' AND lease_token IS NOT NULL AND leased_until IS NOT NULL) OR (state != 'leased')),
    UNIQUE (organization_id, event_key),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_dispatch_outbox_pending 
ON crm.dispatch_outbox (available_at, id) 
WHERE state = 'pending';

CREATE INDEX IF NOT EXISTS idx_dispatch_outbox_leased 
ON crm.dispatch_outbox (leased_until) 
WHERE state = 'leased';
