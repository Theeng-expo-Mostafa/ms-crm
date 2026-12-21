// src/infrastructure/db/client.js
// PostgreSQL 18.6 Client Factory and Singleton Pool via postgres.js
// Adheres to DDIA and Clean Architecture:
// - Explicit role and database configuration
// - Bounded connection pool with graceful cleanup
// - Pure SQL queries with parameter binding (zero ORM overhead)

import postgres from "postgres";

/** @type {ReturnType<typeof postgres> | null} */
let defaultSql = null;

/**
 * Creates a standalone postgres.js client instance.
 * @param {string} connectionUrl
 * @param {import("postgres").Options<{}>} [options]
 * @returns {ReturnType<typeof postgres>}
 */
export function createClient(connectionUrl, options = {}) {
  if (!connectionUrl || typeof connectionUrl !== "string") {
    throw new Error("Cannot create DB client: invalid connection URL");
  }

  return postgres(connectionUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {}, // Suppress notices in normal operation
    ...options
  });
}

/**
 * Returns the default application database client singleton.
 * @param {string} [connectionUrl]
 * @param {import("postgres").Options<{}>} [options]
 * @returns {ReturnType<typeof postgres>}
 */
export function getDb(connectionUrl, options = {}) {
  if (!defaultSql) {
    const url = connectionUrl || process.env.MS_CRM_DATABASE_URL || "postgresql://postgres@127.0.0.1:5432/ms_crm_db";
    defaultSql = createClient(url, options);
  }
  return defaultSql;
}

/**
 * Closes the default database connection pool gracefully.
 * @returns {Promise<void>}
 */
export async function closeDb() {
  if (defaultSql) {
    const sql = defaultSql;
    defaultSql = null;
    await sql.end({ timeout: 5 });
  }
}
