// scripts/init-dbs.mjs
// فحص وإنشاء قواعد البيانات الثلاث: vocero_db, openwa_db, cognee_db
import postgres from "postgres";

const defaultUrl = "postgresql://postgres@127.0.0.1:5432/postgres";
console.log("[init-dbs] Connecting to PostgreSQL at 127.0.0.1:5432...");

const sql = postgres(defaultUrl, { max: 1 });

try {
  const existingDbs = await sql`SELECT datname FROM pg_database WHERE datistemplate = false;`;
  const dbNames = existingDbs.map((r) => r.datname);
  console.log("[init-dbs] Existing databases:", dbNames);

  for (const targetDb of ["vocero_db", "openwa_db", "cognee_db"]) {
    if (!dbNames.includes(targetDb)) {
      console.log(`[init-dbs] Creating database: ${targetDb}...`);
      await sql.unsafe(`CREATE DATABASE ${targetDb};`);
      console.log(`[init-dbs] Created ${targetDb} successfully.`);
    } else {
      console.log(`[init-dbs] Database ${targetDb} already exists.`);
    }
  }

  // فحص cognee_db ومحاولة إضافة pgvector إن أمكن
  const cogneeSql = postgres("postgresql://postgres@127.0.0.1:5432/cognee_db", { max: 1 });
  try {
    await cogneeSql.unsafe(`CREATE EXTENSION IF NOT EXISTS vector;`);
    console.log("[init-dbs] pgvector extension enabled in cognee_db.");
  } catch (err) {
    console.log("[init-dbs] Notice: pgvector not pre-compiled locally; Cognee will use LanceDB vector store on Windows.");
  } finally {
    await cogneeSql.end();
  }

  const finalDbs = await sql`SELECT datname FROM pg_database WHERE datistemplate = false;`;
  console.log("[init-dbs] Final database list:", finalDbs.map((r) => r.datname));
} catch (err) {
  console.error("[init-dbs] Error:", err.message);
  process.exit(1);
} finally {
  await sql.end();
}
