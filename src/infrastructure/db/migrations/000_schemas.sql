-- src/infrastructure/db/migrations/000_schemas.sql
-- Create application schemas and initialize migration ledger
-- Schemas: crm, wa_engine, memory
-- Ledger is stored in schema comment on crm namespace to maintain exactly 37 application tables

CREATE SCHEMA IF NOT EXISTS crm;
CREATE SCHEMA IF NOT EXISTS wa_engine;
CREATE SCHEMA IF NOT EXISTS memory;

-- Initialize schema comment ledger if not already initialized
DO $$
BEGIN
  IF obj_description('crm'::regnamespace, 'pg_namespace') IS NULL THEN
    COMMENT ON SCHEMA crm IS '{"version":1,"migrations":[]}';
  END IF;
END $$;
