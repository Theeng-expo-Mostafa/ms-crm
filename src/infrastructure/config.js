// src/infrastructure/config.js
// Configuration loader and validator for MS - CRM
// Adheres to Clean Architecture and DDIA security constraints:
// - Fails closed on invalid configuration
// - Never leaks secrets or credentials in error messages or logs
// - Supports explicit test profiles on loopback

/**
 * @typedef {Object} EncryptionKeyConfig
 * @property {string} activeKeyId
 * @property {Record<string, Buffer>} keys
 */

/**
 * @typedef {Object} AppConfig
 * @property {string} env
 * @property {string} origin
 * @property {number} port
 * @property {string} databaseUrl
 * @property {string} migrationDatabaseUrl
 * @property {string} activeKeyId
 * @property {Record<string, Buffer>} encryptionKeys
 * @property {boolean} isProduction
 * @property {boolean} isTest
 */

/**
 * Validates base64url or base64 string and converts to 32-byte Buffer.
 * @param {string} raw
 * @param {string} kid
 * @returns {Buffer}
 */
function parseKeyBuffer(raw, kid) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error(`Invalid encryption key for kid '${kid}': must be non-empty string`);
  }
  // Try base64url first, then base64
  let buf = Buffer.from(raw, "base64url");
  if (buf.length !== 32) {
    buf = Buffer.from(raw, "base64");
  }
  if (buf.length !== 32) {
    throw new Error(`Invalid encryption key for kid '${kid}': must decode to exactly 32 bytes (got ${buf.length})`);
  }
  return buf;
}

/**
 * Validates and normalizes database URL.
 * @param {string | undefined} url
 * @param {string} name
 * @param {boolean} isTest
 * @returns {string}
 */
function validateDatabaseUrl(url, name, isTest) {
  if (!url || typeof url !== "string") {
    if (isTest) {
      return "postgresql://postgres@127.0.0.1:5432/ms_crm_test";
    }
    throw new Error(`Configuration error: missing required database URL: ${name}`);
  }
  const trimmed = url.trim();
  if (!trimmed.startsWith("postgresql://") && !trimmed.startsWith("postgres://")) {
    throw new Error(`Configuration error: ${name} must be a valid postgresql:// connection URL`);
  }
  if (isTest) {
    const target = new URL(trimmed);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
        target.pathname !== "/ms_crm_test" || target.search || target.hash) {
      throw new Error("Test connections require a loopback ms_crm_test database");
    }
  }
  return trimmed;
}

/**
 * Validates HTTP/HTTPS origin URL.
 * @param {string | undefined} origin
 * @param {boolean} isTest
 * @returns {string}
 */
function validateOrigin(origin, isTest) {
  if (!origin || typeof origin !== "string") {
    if (isTest) {
      return "http://127.0.0.1:3000";
    }
    throw new Error("Configuration error: missing required MS_CRM_ORIGIN");
  }
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("MS_CRM_ORIGIN must use http or https protocol");
    }
    return parsed.origin;
  } catch {
    throw new Error("Configuration error: invalid MS_CRM_ORIGIN format");
  }
}

/**
 * Loads and validates configuration from environment or provided overrides.
 * @param {Record<string, string | undefined>} [overrides]
 * @returns {AppConfig}
 */
export function loadConfig(overrides = {}) {
  try {
    process.loadEnvFile?.();
  } catch {}
  const envSource = { ...process.env, ...overrides };
  const env = (envSource.MS_CRM_ENV || "development").toLowerCase();
  const isProduction = env === "production";
  const isTest = env === "test";

  const port = parseInt(envSource.PORT || envSource.MS_CRM_PORT || "3000", 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    throw new Error("Configuration error: invalid PORT number");
  }

  const origin = validateOrigin(envSource.MS_CRM_ORIGIN, isTest);

  // Database URLs
  const databaseUrl = validateDatabaseUrl(
    isTest ? envSource.MS_CRM_TEST_APP_DATABASE_URL : envSource.MS_CRM_DATABASE_URL,
    "MS_CRM_DATABASE_URL",
    isTest
  );

  const migrationDatabaseUrl = validateDatabaseUrl(
    isTest ? envSource.MS_CRM_TEST_DATABASE_URL : (envSource.MS_CRM_MIGRATION_DATABASE_URL || envSource.MS_CRM_DATABASE_URL),
    "MS_CRM_MIGRATION_DATABASE_URL",
    isTest
  );

  // Encryption keys (AES-256-GCM requires 32-byte keys)
  let activeKeyId = envSource.MS_CRM_ACTIVE_KEY_ID;
  let rawKeysJson = envSource.MS_CRM_ENCRYPTION_KEYS;

  /** @type {Record<string, Buffer>} */
  const encryptionKeys = {};

  if (isTest && (!activeKeyId || !rawKeysJson)) {
    // Controlled loopback test profile fallback
    activeKeyId = "test-k1";
    // 32-byte predictable test key
    encryptionKeys[activeKeyId] = Buffer.alloc(32, 0x5a);
  } else {
    if (!activeKeyId || typeof activeKeyId !== "string" || !activeKeyId.trim()) {
      throw new Error("Configuration error: missing MS_CRM_ACTIVE_KEY_ID");
    }
    activeKeyId = activeKeyId.trim();

    if (!rawKeysJson || typeof rawKeysJson !== "string") {
      throw new Error("Configuration error: missing MS_CRM_ENCRYPTION_KEYS JSON map");
    }

    try {
      const parsedKeys = JSON.parse(rawKeysJson);
      if (typeof parsedKeys !== "object" || parsedKeys === null || Array.isArray(parsedKeys)) {
        throw new Error("MS_CRM_ENCRYPTION_KEYS must be a JSON object mapping key IDs to base64url keys");
      }
      for (const [kid, keyVal] of Object.entries(parsedKeys)) {
        encryptionKeys[kid] = parseKeyBuffer(keyVal, kid);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("Invalid encryption key") || msg.startsWith("MS_CRM_ENCRYPTION_KEYS")) {
        throw err;
      }
      throw new Error("Configuration error: MS_CRM_ENCRYPTION_KEYS must be valid JSON");
    }

    if (!encryptionKeys[activeKeyId]) {
      throw new Error(`Configuration error: active key '${activeKeyId}' not found in MS_CRM_ENCRYPTION_KEYS`);
    }
  }

  return Object.freeze({
    env,
    origin,
    port,
    databaseUrl,
    migrationDatabaseUrl,
    activeKeyId,
    encryptionKeys: Object.freeze(encryptionKeys),
    isProduction,
    isTest
  });
}
