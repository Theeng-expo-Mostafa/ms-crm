// scripts/migrate.js
// CLI runner for database migrations
import { loadConfig } from "../src/infrastructure/config.js";
import { runMigrations } from "../src/infrastructure/db/migrate.js";

async function main() {
  const config = loadConfig();
  console.log(`[migrate] Connecting to ${config.migrationDatabaseUrl.replace(/:[^:@]+@/, ":***@")}...`);

  const result = await runMigrations({
    databaseUrl: config.migrationDatabaseUrl,
    expectedServerVersion: 180006,
    strictVersionCheck: true
  });

  if (result.appliedCount === 0) {
    console.log(`[migrate] Database is up to date (${result.totalApplied} total migrations applied).`);
  } else {
    console.log(`[migrate] Successfully applied ${result.appliedCount} migration(s):`);
    for (const name of result.appliedNames) {
      console.log(`  - ${name}`);
    }
  }
}

main().catch((err) => {
  console.error("[migrate] Migration failed:", err.message);
  process.exit(1);
});
