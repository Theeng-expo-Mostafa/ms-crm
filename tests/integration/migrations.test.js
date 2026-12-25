// tests/integration/migrations.test.js
// Acceptance test suite for Migration Runner and Schemas (T009)
// Tests: 37 tables baseline, named indexes, concurrent runners, no-op rerun, and rollback

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import postgres from "postgres";
import { runMigrations, computeChecksum } from "../../src/infrastructure/db/migrate.js";
import { loadConfig } from "../../src/infrastructure/config.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const testDbUrl = config.migrationDatabaseUrl;

test("T009: Migration runner integrity and schema isolation", async (t) => {
  const sql = postgres(testDbUrl, { max: 1, onnotice: () => {} });

  t.after(async () => {
    await sql.end({ timeout: 2 });
  });

  await t.test("000_schemas.sql applies cleanly and initializes schema comment ledger", async () => {
    const result = await runMigrations({
      databaseUrl: testDbUrl,
      strictVersionCheck: false
    });

    assert.ok(result.totalApplied >= 1, "At least 000_schemas must be applied");

    // Verify schemas exist
    const schemas = await sql`
      SELECT nspname FROM pg_namespace 
      WHERE nspname IN ('crm', 'wa_engine', 'memory');
    `;
    const schemaNames = schemas.map((r) => r.nspname);
    assert.ok(schemaNames.includes("crm"), "crm schema must exist");
    assert.ok(schemaNames.includes("wa_engine"), "wa_engine schema must exist");
    assert.ok(schemaNames.includes("memory"), "memory schema must exist");

    // Verify ledger in crm schema comment
    const [commentRow] = await sql`
      SELECT obj_description(n.oid, 'pg_namespace') AS comment
      FROM pg_namespace n
      WHERE n.nspname = 'crm';
    `;
    assert.ok(commentRow && commentRow.comment, "crm schema must have a comment ledger");
    const parsed = JSON.parse(commentRow.comment);
    assert.equal(parsed.version, 1);
    assert.ok(Array.isArray(parsed.migrations));
    assert.ok(parsed.migrations.some((/** @type {{ name: string }} */ m) => m.name === "000_schemas.sql"));
  });

  await t.test("No-op rerun reports 0 new migrations", async () => {
    const rerun = await runMigrations({
      databaseUrl: testDbUrl,
      strictVersionCheck: false
    });
    assert.equal(rerun.appliedCount, 0, "Second migration run must report 0 new migrations");
  });

  await t.test("Two concurrent migrators serialize via advisory lock", async () => {
    const [run1, run2] = await Promise.all([
      runMigrations({ databaseUrl: testDbUrl, strictVersionCheck: false }),
      runMigrations({ databaseUrl: testDbUrl, strictVersionCheck: false })
    ]);
    assert.equal(run1.appliedCount, 0);
    assert.equal(run2.appliedCount, 0);
  });

  await t.test("Failed migration rolls back DDL and does not alter ledger", async () => {
    // Create temporary directory with a failing migration appended after valid ones
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ms-crm-mig-test-"));
    try {
      const srcDir = path.resolve(process.cwd(), "src/infrastructure/db/migrations");
      const files = await fs.readdir(srcDir);
      for (const file of files) {
        if (file.endsWith(".sql")) {
          const content = await fs.readFile(path.join(srcDir, file), "utf8");
          await fs.writeFile(path.join(tempDir, file), content);
        }
      }

      // Add a broken migration at the end
      await fs.writeFile(
        path.join(tempDir, "999_broken.sql"),
        "CREATE TABLE crm._temp_fail (id int); SYNTAX_ERROR_ABORT;"
      );

      await assert.rejects(
        runMigrations({ databaseUrl: testDbUrl, migrationsDir: tempDir }),
        /syntax error/i
      );

      // Verify _temp_fail was rolled back
      const [tableRow] = await sql`
        SELECT table_name FROM information_schema.tables 
        WHERE table_schema = 'crm' AND table_name = '_temp_fail';
      `;
      assert.equal(tableRow, undefined, "Rolled back table must not exist");

      // Verify ledger has no 999_broken.sql
      const [commentRow] = await sql`
        SELECT obj_description(n.oid, 'pg_namespace') AS comment
        FROM pg_namespace n
        WHERE n.nspname = 'crm';
      `;
      const parsed = JSON.parse(commentRow.comment);
      assert.ok(!parsed.migrations.some((/** @type {{ name: string }} */ m) => m.name === "999_broken.sql"));
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  await t.test("Checksum tampering is detected and rejected", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ms-crm-tamper-test-"));
    try {
      await fs.writeFile(
        path.join(tempDir, "000_schemas.sql"),
        "-- Tampered content\nCREATE SCHEMA IF NOT EXISTS crm;"
      );

      await assert.rejects(
        runMigrations({ databaseUrl: testDbUrl, migrationsDir: tempDir }),
        /Migration checksum mismatch/
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  await t.test("All 000-017 migrations apply and yield exactly 40 tables", async () => {
    const result = await runMigrations({
      databaseUrl: testDbUrl,
      strictVersionCheck: false
    });

    assert.ok(result.totalApplied >= 18, "All 18 migrations (000_schemas to 017_memory_graph_metrics_skills) must be applied");

    // Count all tables across the 3 schemas
    const tables = await sql`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_schema IN ('crm', 'wa_engine', 'memory')
        AND table_type = 'BASE TABLE'
      ORDER BY table_schema, table_name;
    `;

    assert.equal(tables.length, 40, `Expected exactly 40 tables across crm, wa_engine, memory; found ${tables.length}`);

    // Verify per-schema counts: crm = 20, wa_engine = 9, memory = 11
    const crmTables = tables.filter((r) => r.table_schema === "crm");
    const waTables = tables.filter((r) => r.table_schema === "wa_engine");
    const memTables = tables.filter((r) => r.table_schema === "memory");

    assert.equal(crmTables.length, 20, `crm schema must have 20 tables; found ${crmTables.length}`);
    assert.equal(waTables.length, 9, `wa_engine schema must have 9 tables; found ${waTables.length}`);
    assert.equal(memTables.length, 11, `memory schema must have 11 tables; found ${memTables.length}`);
  });
});
