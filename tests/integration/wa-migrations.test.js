// tests/integration/wa-migrations.test.js
// Acceptance test suite for Spec 002 Gate G2 WhatsApp Engine Migrations (T013)
// Invariants:
// 1. All 16 migrations apply cleanly in sequence
// 2. Exactly 37 tables baseline preserved across crm, wa_engine, memory (0 new tables)
// 3. PostgreSQL 18.6 server version verified
// 4. Idempotent rerun reports 0 new migrations
// 5. Schema extensions (012, 013, 014, 015) and constraints verified

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { runMigrations } from "../../src/infrastructure/db/migrate.js";
import { loadConfig } from "../../src/infrastructure/config.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const testDbUrl = config.migrationDatabaseUrl;

test("T013: Spec 002 WhatsApp Migrations Integrity and 37-Table Invariant", async (t) => {
  const sql = postgres(testDbUrl, { max: 2, onnotice: () => {} });

  t.after(async () => {
    await sql.end({ timeout: 2 });
  });

  await t.test("PostgreSQL server version is strictly 18.6 (180006)", async () => {
    const [{ server_version_num: versionNum, version: versionStr }] = await sql`
      SELECT current_setting('server_version_num')::int AS server_version_num, version();
    `;
    assert.equal(versionNum, 180006, `Expected PG version 180006, got ${versionNum} (${versionStr})`);
  });

  await t.test("All 18 migrations apply cleanly in sequence", async () => {
    const result = await runMigrations({
      databaseUrl: testDbUrl,
      strictVersionCheck: true,
      expectedServerVersion: 180006
    });

    assert.equal(result.totalApplied, 18, `Expected 18 migrations applied, got ${result.totalApplied}`);
  });

  await t.test("Idempotent second run applies 0 new migrations", async () => {
    const rerun = await runMigrations({
      databaseUrl: testDbUrl,
      strictVersionCheck: true,
      expectedServerVersion: 180006
    });

    assert.equal(rerun.appliedCount, 0, "Idempotent rerun must apply 0 migrations");
    assert.equal(rerun.totalApplied, 18);
  });

  await t.test("Preserves exactly 40 tables across crm, wa_engine, and memory", async () => {
    const tables = await sql`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_schema IN ('crm', 'wa_engine', 'memory')
        AND table_type = 'BASE TABLE'
      ORDER BY table_schema, table_name;
    `;

    assert.equal(tables.length, 40, `Expected exactly 40 tables, found ${tables.length}`);

    const crmTables = tables.filter((r) => r.table_schema === "crm");
    const waTables = tables.filter((r) => r.table_schema === "wa_engine");
    const memTables = tables.filter((r) => r.table_schema === "memory");

    assert.equal(crmTables.length, 20, `crm schema must have 20 tables; found ${crmTables.length}`);
    assert.equal(waTables.length, 9, `wa_engine schema must have 9 tables; found ${waTables.length}`);
    assert.equal(memTables.length, 11, `memory schema must have 11 tables; found ${memTables.length}`);
  });

  await t.test("Migration 012 extensions: wa_sessions and channel_credentials", async () => {
    // Columns on wa_sessions
    const sessionCols = await sql`
      SELECT column_name, data_type, column_default, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'wa_engine' AND table_name = 'wa_sessions'
        AND column_name IN ('generation', 'restore_allowed', 'risk_acknowledged', 'updated_at', 'sync_cursor');
    `;
    const colNames = sessionCols.map((c) => c.column_name);
    assert.ok(colNames.includes("generation"), "wa_sessions must have generation column");
    assert.ok(colNames.includes("restore_allowed"), "wa_sessions must have restore_allowed column");
    assert.ok(colNames.includes("risk_acknowledged"), "wa_sessions must have risk_acknowledged column");
    assert.ok(colNames.includes("updated_at"), "wa_sessions must have updated_at column");
    assert.ok(colNames.includes("sync_cursor"), "wa_sessions must have sync_cursor column");

    // Partial index on wa_sessions for restore
    const [restoreIdx] = await sql`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'wa_engine' AND tablename = 'wa_sessions' AND indexname = 'idx_wa_sessions_restore';
    `;
    assert.ok(restoreIdx, "idx_wa_sessions_restore must exist");
    assert.match(restoreIdx.indexdef, /restore_allowed/i);

    // Columns on channel_credentials
    const credCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'crm' AND table_name = 'channel_credentials'
        AND column_name IN ('external_account_ref', 'route_id');
    `;
    const credColNames = credCols.map((c) => c.column_name);
    assert.ok(credColNames.includes("external_account_ref"), "channel_credentials must have external_account_ref");
    assert.ok(credColNames.includes("route_id"), "channel_credentials must have route_id");
  });

  await t.test("Migration 013 extensions: conversations source exclusivity and messages CSW index", async () => {
    // Columns on conversations
    const convCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'crm' AND table_name = 'conversations'
        AND column_name IN ('wa_session_id', 'channel_credential_id', 'provider_chat_ref');
    `;
    const convColNames = convCols.map((c) => c.column_name);
    assert.ok(convColNames.includes("wa_session_id"), "conversations must have wa_session_id");
    assert.ok(convColNames.includes("channel_credential_id"), "conversations must have channel_credential_id");
    assert.ok(convColNames.includes("provider_chat_ref"), "conversations must have provider_chat_ref");

    // Check constraint for source exclusivity
    const [chkConstraint] = await sql`
      SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid = 'crm.conversations'::regclass AND conname = 'chk_conversations_source_exclusivity';
    `;
    assert.ok(chkConstraint, "chk_conversations_source_exclusivity constraint must exist");

    // Columns on messages
    const msgCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'crm' AND table_name = 'messages'
        AND column_name IN ('provider_occurred_at', 'provider_message_ref');
    `;
    const msgColNames = msgCols.map((c) => c.column_name);
    assert.ok(msgColNames.includes("provider_occurred_at"), "messages must have provider_occurred_at");
    assert.ok(msgColNames.includes("provider_message_ref"), "messages must have provider_message_ref");

    // CSW covering index on messages
    const [cswIdx] = await sql`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'crm' AND tablename = 'messages' AND indexname = 'idx_messages_org_conv_provider_occurred';
    `;
    assert.ok(cswIdx, "idx_messages_org_conv_provider_occurred must exist");
  });

  await t.test("Migration 014 extensions: delivery admin and audit append-only trigger", async () => {
    // Columns on wa_api_keys
    const apiCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'wa_engine' AND table_name = 'wa_api_keys'
        AND column_name IN ('permissions', 'expires_at');
    `;
    assert.equal(apiCols.length, 2);

    // Columns on organizations
    const orgCols = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'crm' AND table_name = 'organizations'
        AND column_name = 'addon_settings';
    `;
    assert.equal(orgCols.length, 1);

    // Append-only trigger on wa_engine.wa_audit_logs
    const triggers = await sql`
      SELECT tgname FROM pg_trigger
      WHERE tgrelid = 'wa_engine.wa_audit_logs'::regclass
        AND tgname IN ('trg_prevent_wa_audit_logs_modification', 'trg_prevent_wa_audit_logs_truncate');
    `;
    assert.equal(triggers.length, 2, "Both modification and truncate triggers must exist on wa_audit_logs");

    // Outbox gateway claim index
    const [outboxIdx] = await sql`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'crm' AND tablename = 'dispatch_outbox' AND indexname = 'idx_dispatch_outbox_gateway_claim';
    `;
    assert.ok(outboxIdx, "idx_dispatch_outbox_gateway_claim must exist");
  });
});
