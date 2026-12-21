-- src/infrastructure/db/migrations/009_wa_admin.sql
-- WhatsApp Engine Administration: wa_templates, wa_automation_rules, wa_audit_logs, wa_message_stats
-- Bilingual templates, audit trail, bucketed stats with composite constraints

CREATE TABLE IF NOT EXISTS wa_engine.wa_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    locale VARCHAR(10) NOT NULL CHECK (locale IN ('ar', 'en')),
    body VARCHAR(4096) NOT NULL CHECK (length(trim(body)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, name, locale),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_automation_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
    enabled BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID,
    event_type VARCHAR(80) NOT NULL CHECK (length(trim(event_type)) >= 1),
    details JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS wa_engine.wa_message_stats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL,
    bucket_start TIMESTAMPTZ NOT NULL,
    direction VARCHAR(32) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    message_type VARCHAR(64) NOT NULL CHECK (length(trim(message_type)) >= 1),
    total BIGINT NOT NULL DEFAULT 0 CHECK (total >= 0),
    FOREIGN KEY (organization_id, session_id) REFERENCES wa_engine.wa_sessions(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, session_id, bucket_start, direction, message_type),
    UNIQUE (organization_id, id)
);
