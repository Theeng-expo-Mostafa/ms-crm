-- src/infrastructure/db/migrations/003_sales.sql
-- Sales Pipeline: pipeline_stages, leads, lead_stage_events, bookings
-- DDIA constraints: unique stage positions, covering lead order, append-only history trigger

CREATE TABLE IF NOT EXISTS crm.pipeline_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) >= 1),
    position INT NOT NULL CHECK (position >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, position),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS crm.leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    contact_id UUID NOT NULL,
    stage_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL CHECK (length(trim(title)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, contact_id) REFERENCES crm.contacts(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, stage_id) REFERENCES crm.pipeline_stages(organization_id, id) ON DELETE RESTRICT,
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_leads_org_stage_created ON crm.leads (organization_id, stage_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_leads_org_created ON crm.leads (organization_id, created_at);

CREATE TABLE IF NOT EXISTS crm.lead_stage_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    lead_id UUID NOT NULL,
    from_stage_id UUID,
    to_stage_id UUID NOT NULL,
    actor_user_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, lead_id) REFERENCES crm.leads(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, from_stage_id) REFERENCES crm.pipeline_stages(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, to_stage_id) REFERENCES crm.pipeline_stages(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, actor_user_id) REFERENCES crm.members(organization_id, user_id) ON DELETE RESTRICT,
    CHECK (from_stage_id IS NULL OR from_stage_id != to_stage_id),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_lead_stage_events_org_lead_created ON crm.lead_stage_events (organization_id, lead_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION crm.prevent_lead_stage_events_modification() 
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'lead_stage_events is strictly append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lead_stage_events_row ON crm.lead_stage_events;
CREATE TRIGGER trg_lead_stage_events_row
BEFORE UPDATE OR DELETE ON crm.lead_stage_events
FOR EACH ROW EXECUTE FUNCTION crm.prevent_lead_stage_events_modification();

DROP TRIGGER IF EXISTS trg_lead_stage_events_truncate ON crm.lead_stage_events;
CREATE TRIGGER trg_lead_stage_events_truncate
BEFORE TRUNCATE ON crm.lead_stage_events
FOR EACH STATEMENT EXECUTE FUNCTION crm.prevent_lead_stage_events_modification();

CREATE TABLE IF NOT EXISTS crm.bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    contact_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL CHECK (length(trim(title)) >= 1),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'confirmed', 'cancelled', 'completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, contact_id) REFERENCES crm.contacts(organization_id, id) ON DELETE RESTRICT,
    CHECK (ends_at > starts_at),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_org_starts ON crm.bookings (organization_id, starts_at, id);
