// scripts/verify-dbs.mjs
import postgres from "postgres";

const dbs = ["vocero_db", "openwa_db", "cognee_db"];
console.log("=== Verifying PostgreSQL 18.6 Databases ===");

for (const dbName of dbs) {
  const url = `postgresql://postgres@127.0.0.1:5432/${dbName}`;
  const sql = postgres(url, { max: 1 });
  try {
    const res = await sql`SELECT current_database(), current_user, version();`;
    const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;`;
    console.log(`[OK] Connected to ${dbName} | Tables count: ${tables.length}`);
    if (tables.length > 0) {
      console.log(`     Sample tables: ${tables.slice(0, 8).map(t => t.table_name).join(", ")}...`);
    }
  } catch (err) {
    console.error(`[FAIL] ${dbName}:`, err.message);
  } finally {
    await sql.end();
  }
}
