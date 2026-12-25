-- src/infrastructure/db/migrations/015_wa_audit_truncate_trigger.sql
-- Migration 015: Add missing BEFORE TRUNCATE statement trigger on wa_engine.wa_audit_logs
-- Preserves SHA-256 checksums of already-applied migrations 000-014 and keeps exactly 37 base tables.

DROP TRIGGER IF EXISTS trg_prevent_wa_audit_logs_truncate ON wa_engine.wa_audit_logs;
CREATE TRIGGER trg_prevent_wa_audit_logs_truncate
BEFORE TRUNCATE ON wa_engine.wa_audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION wa_engine.prevent_wa_audit_logs_modification();
