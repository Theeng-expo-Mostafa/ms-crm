// scripts/docker-entrypoint.js
// Single-PID Docker entrypoint for MS - CRM
// Runs idempotent transactional migrations (when enabled) before starting the server.

import { loadConfig } from "../src/infrastructure/config.js";
import { runMigrations } from "../src/infrastructure/db/migrate.js";

const MAX_ATTEMPTS = 15;
const RETRY_DELAY_MS = 2000;

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns true if the error is a non-retryable schema/ledger mismatch.
 * @param {string} message
 * @returns {boolean}
 */
function isFatalMigrationError(message) {
  return (
    message.includes("Server version mismatch") ||
    message.includes("Migration history mismatch") ||
    message.includes("Migration checksum mismatch") ||
    message.includes("Corrupted migration ledger")
  );
}

async function start() {
  const config = loadConfig();
  const autoMigrate = (process.env.MS_CRM_AUTO_MIGRATE ?? "true").toLowerCase() !== "false";
  const strictVersionCheck = (process.env.MS_CRM_MIGRATION_STRICT_VERSION ?? "false").toLowerCase() === "true";
  const expectedServerVersion = parseInt(process.env.MS_CRM_EXPECTED_PG_VERSION || "180006", 10);

  if (autoMigrate) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        console.log(`[entrypoint] Running migrations (attempt ${attempt}/${MAX_ATTEMPTS})...`);
        const result = await runMigrations({
          databaseUrl: config.migrationDatabaseUrl,
          expectedServerVersion: Number.isFinite(expectedServerVersion) ? expectedServerVersion : 180006,
          strictVersionCheck
        });
        console.log(
          `[entrypoint] Migrations ready (applied: ${result.appliedCount}, total: ${result.totalApplied}).`
        );
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (isFatalMigrationError(message) || attempt === MAX_ATTEMPTS) {
          console.error(`[entrypoint] Fatal migration failure: ${message}`);
          process.exit(1);
        }
        console.warn(
          `[entrypoint] Database not ready yet (${message}). Retrying in ${RETRY_DELAY_MS}ms...`
        );
        await delay(RETRY_DELAY_MS);
      }
    }
  } else {
    console.log("[entrypoint] MS_CRM_AUTO_MIGRATE=false — skipping startup migrations.");
  }

  await import("../src/main.js");
}

start().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[entrypoint] Fatal startup error: ${message}`);
  process.exit(1);
});
