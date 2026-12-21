// scripts/init-dbs.js
import postgres from "postgres";

async function main() {
  const sql = postgres("postgresql://postgres@127.0.0.1:5432/postgres", { max: 1 });
  try {
    const dbs = await sql`SELECT datname FROM pg_database WHERE datname IN ('ms_crm_db', 'ms_crm_test');`;
    const names = dbs.map((d) => d.datname);
    console.log("Existing databases:", names);

    if (!names.includes("ms_crm_db")) {
      await sql.unsafe("CREATE DATABASE ms_crm_db;");
      console.log("Created database: ms_crm_db");
    }
    if (!names.includes("ms_crm_test")) {
      await sql.unsafe("CREATE DATABASE ms_crm_test;");
      console.log("Created database: ms_crm_test");
    }
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch((err) => {
  console.error("Init DB failed:", err);
  process.exit(1);
});
