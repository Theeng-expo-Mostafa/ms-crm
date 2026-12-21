-- src/infrastructure/db/migrations/005_inventory.sql
-- Inventory & Reservations: catalog_items, soft_holds
-- DDIA constraints: single hold target check, partial unique indexes for active holds

CREATE TABLE IF NOT EXISTS crm.catalog_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    name VARCHAR(160) NOT NULL CHECK (length(trim(name)) >= 1),
    category VARCHAR(100) NOT NULL CHECK (length(trim(category)) >= 1),
    price NUMERIC(14,2) NOT NULL CHECK (price >= 0),
    currency VARCHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    properties JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(properties) = 'object'),
    status VARCHAR(32) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'SOFT_LOCKED', 'HARD_RESERVED', 'SOLD', 'REVOKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_org_cat_status_price 
ON crm.catalog_items (organization_id, category, status, price);

CREATE TABLE IF NOT EXISTS crm.soft_holds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES crm.organizations(id) ON DELETE RESTRICT,
    catalog_item_id UUID,
    booking_id UUID,
    request_key VARCHAR(128) NOT NULL CHECK (length(trim(request_key)) >= 1),
    status VARCHAR(32) NOT NULL CHECK (status IN ('active', 'expired', 'released', 'confirmed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
    FOREIGN KEY (organization_id, catalog_item_id) REFERENCES crm.catalog_items(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, booking_id) REFERENCES crm.bookings(organization_id, id) ON DELETE RESTRICT,
    CHECK (num_nonnulls(catalog_item_id, booking_id) = 1),
    UNIQUE (organization_id, request_key),
    UNIQUE (organization_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_catalog_hold 
ON crm.soft_holds (organization_id, catalog_item_id) 
WHERE status = 'active' AND catalog_item_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_booking_hold 
ON crm.soft_holds (organization_id, booking_id) 
WHERE status = 'active' AND booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_soft_holds_active_expires 
ON crm.soft_holds (expires_at) 
WHERE status = 'active';
