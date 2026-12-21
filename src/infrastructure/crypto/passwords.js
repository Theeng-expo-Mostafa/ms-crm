// src/infrastructure/crypto/passwords.js
// Password hashing and token management
// - scrypt: N=131072 (2^17), r=8, p=1, maxmem=256MB, salt >= 16 bytes
// - Opaque tokens: 32 random bytes (base64url)
// - Token digest: SHA-256 (32 bytes Buffer)
// - Bounded hashing queue: max 1 in-flight scrypt job per process

import crypto from "node:crypto";
import { promisify } from "node:util";

/** @type {(password: string | Buffer, salt: string | Buffer, keylen: number, options: crypto.ScryptOptions) => Promise<Buffer>} */
// @ts-ignore
const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_OPTIONS = {
  N: 131072, // 2^17
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024 // 256 MiB
};
const SALT_BYTES = 16;
const KEYLEN_BYTES = 32;

// In-flight hashing concurrency queue: maximum 1 concurrent scrypt job
let pending = 0;
let inFlightJob = Promise.resolve();

/**
 * Executes a function serialized through the bounded hashing queue.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function serializeHashingJob(fn) {
  if (pending >= 4) throw new Error("HASH_BUSY");
  pending++;
  const current = inFlightJob;
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  inFlightJob = next;
  try {
    await current;
    return await fn();
  } finally {
    // @ts-ignore
    release?.();
    pending--;
  }
}

/**
 * Generates an opaque random 32-byte session token encoded as base64url.
 * @returns {string}
 */
export function generateOpaqueToken() {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Computes the SHA-256 digest of an opaque token.
 * @param {string} token
 * @returns {Buffer} Exactly 32-byte Buffer
 */
export function hashToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest();
}

/**
 * Hashes a plaintext password using bounded scrypt profile.
 * Format: scrypt$N=131072,r=8,p=1$<saltB64url>$<hashB64url>
 *
 * @param {string} password Plaintext password (max 1024 bytes)
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") > 1024) {
    throw new Error("Password exceeds maximum allowed length of 1024 UTF-8 bytes");
  }

  const salt = crypto.randomBytes(SALT_BYTES);
  return serializeHashingJob(async () => {
    const derivedKey = /** @type {Buffer} */ (await scryptAsync(password, salt, KEYLEN_BYTES, SCRYPT_OPTIONS));
    const saltB64 = salt.toString("base64url");
    const hashB64 = derivedKey.toString("base64url");
    return `scrypt$N=${SCRYPT_OPTIONS.N},r=${SCRYPT_OPTIONS.r},p=${SCRYPT_OPTIONS.p}$${saltB64}$${hashB64}`;
  });
}

/**
 * Dummy verifier used for timing-safe constant-time rejection on absent accounts.
 */
export const DUMMY_VERIFIER =
  "scrypt$N=131072,r=8,p=1$MDAwMDAwMDAwMDAwMDAwMA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/**
 * Verifies a plaintext password against a stored scrypt verifier.
 *
 * @param {string} password Plaintext password
 * @param {string} verifier Stored verifier string
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, verifier) {
  if (typeof password !== "string" || typeof verifier !== "string") {
    return false;
  }

  const parts = verifier.split("$");
  if (parts.length !== 4 || parts[0] !== "scrypt") {
    return false;
  }

  const [, paramsStr, saltB64, expectedHashB64] = parts;
  if (paramsStr !== "N=131072,r=8,p=1" || !saltB64 || !expectedHashB64) {
    return false;
  }

  const salt = Buffer.from(saltB64, "base64url");
  const expectedHash = Buffer.from(expectedHashB64, "base64url");

  if (salt.length !== SALT_BYTES || expectedHash.length !== KEYLEN_BYTES) return false;
  return serializeHashingJob(async () => {
    try {
      const derivedKey = /** @type {Buffer} */ (await scryptAsync(password, salt, expectedHash.length, SCRYPT_OPTIONS));
      if (derivedKey.length !== expectedHash.length) {
        return false;
      }
      return crypto.timingSafeEqual(derivedKey, expectedHash);
    } catch {
      return false;
    }
  });
}
