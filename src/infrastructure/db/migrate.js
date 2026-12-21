// src/infrastructure/db/migrate.js
// Transactional Migration Runner with Advisory Locking and Checksum Ledger
// Adheres to DDIA and Clean Architecture:
// - Single dedicated connection with session-level advisory lock
// - Schema comment ledger on crm namespace (keeps exactly 37 application tables)
// - DDL and ledger update commit and roll back atomically together
// - Checksum prefix validation prevents silent schema drift

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import postgres from "postgres";

const ADVISORY_LOCK_ID = 849204918234901; // Deterministic int for ms_crm_migrations

/**
 * @typedef {Object} MigrationRecord
 * @property {string} name
 * @property {string} checksum
 * @property {string} applied_at
 */

/**
 * @typedef {Object} MigrationLedger
 * @property {number} version
 * @property {MigrationRecord[]} migrations
 */

/**
 * Computes SHA-256 hex digest of file text.
 * Normalizes CRLF to LF to prevent Windows/Linux checksum discrepancies.
 * @param {string} content
 * @returns {string}
 */
export function computeChecksum(content) {
  const normalized = content.replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Runs pending migrations transactionally.
 * @param {Object} options
 * @param {string} options.databaseUrl
 * @param {string} [options.migrationsDir]
 * @param {number} [options.expectedServerVersion]
 * @param {boolean} [options.strictVersionCheck]
 * @returns {Promise<{ appliedCount: number, appliedNames: string[], totalApplied: number }>}
 */
export async function runMigrations(options) {
  const {
    databaseUrl,
    migrationsDir = path.resolve(process.cwd(), "src/infrastructure/db/migrations"),
    expectedServerVersion = 180006,
    strictVersionCheck = true
  } = options;

  if (!databaseUrl) {
    throw new Error("Cannot run migrations: databaseUrl is required");
  }

  // Dedicated single connection for the migration run
  const sql = postgres(databaseUrl, {
    max: 1,
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {}
  });

  try {
    // 1. Verify server version and database name
    const [info] = await sql`SELECT current_setting('server_version_num')::int AS version_num, current_database() AS db_name;`;
    if (!info) {
      throw new Error("Unable to retrieve database server information");
    }

    if (strictVersionCheck && info.version_num !== expectedServerVersion) {
      throw new Error(`Server version mismatch: expected ${expectedServerVersion}, got ${info.version_num}`);
    }

    // 2. Acquire session advisory lock
    await sql`SELECT pg_advisory_lock(${ADVISORY_LOCK_ID});`;

    // 3. Read migration files from disk
    const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
    const sqlFiles = entries
      .filter((e) => e.isFile() && e.name.endsWith(".sql"))
      .map((e) => e.name)
      .sort();

    // 4. Retrieve current ledger from schema comment
    /** @type {MigrationLedger} */
    let ledger = { version: 1, migrations: [] };

    const [commentRow] = await sql`
      SELECT obj_description(n.oid, 'pg_namespace') AS comment
      FROM pg_namespace n
      WHERE n.nspname = 'crm';
    `;

    if (commentRow && commentRow.comment) {
      try {
        const parsed = JSON.parse(commentRow.comment);
        if (parsed && Array.isArray(parsed.migrations)) {
          ledger = parsed;
        }
      } catch {
        throw new Error("Corrupted migration ledger in crm schema comment");
      }
    }

    // 5. Verify checksum history prefix
    for (let i = 0; i < ledger.migrations.length; i++) {
      const applied = ledger.migrations[i];
      if (!applied) continue;
      const fileName = sqlFiles[i];
      if (fileName !== applied.name) {
        throw new Error(`Migration history mismatch at index ${i}: expected file ${applied.name}, found ${fileName}`);
      }
      const fileContent = await fs.readFile(path.join(migrationsDir, fileName), "utf8");
      const currentChecksum = computeChecksum(fileContent);
      if (currentChecksum !== applied.checksum) {
        throw new Error(`Migration checksum mismatch for '${fileName}': recorded ${applied.checksum}, current ${currentChecksum}`);
      }
    }

    // 6. Apply unapplied migrations
    const unappliedFiles = sqlFiles.slice(ledger.migrations.length);
    /** @type {string[]} */
    const appliedNames = [];

    for (const fileName of unappliedFiles) {
      const filePath = path.join(migrationsDir, fileName);
      const fileContent = await fs.readFile(filePath, "utf8");
      const checksum = computeChecksum(fileContent);

      // Execute in explicit transaction with ledger update
      await sql.begin(async (tx) => {
        // Execute migration SQL
        await tx.unsafe(fileContent);

        // Update ledger in-transaction
        const updatedLedger = {
          version: 1,
          migrations: [
            ...ledger.migrations,
            {
              name: fileName,
              checksum,
              applied_at: new Date().toISOString()
            }
          ]
        };

        const ledgerJson = JSON.stringify(updatedLedger);
        const escaped = ledgerJson.replace(/'/g, "''");
        await tx.unsafe(`COMMENT ON SCHEMA crm IS '${escaped}';`);
        ledger = updatedLedger;
      });

      appliedNames.push(fileName);
    }

    return {
      appliedCount: appliedNames.length,
      appliedNames,
      totalApplied: ledger.migrations.length
    };
  } finally {
    // 7. Release advisory lock and close client
    try {
      await sql`SELECT pg_advisory_unlock(${ADVISORY_LOCK_ID});`;
    } catch {
      // Ignore unlock error if connection died
    }
    await sql.end({ timeout: 5 });
  }
}
