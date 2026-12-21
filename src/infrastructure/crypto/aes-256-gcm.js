// src/infrastructure/crypto/aes-256-gcm.js
// Context-bound AES-256-GCM envelope encryption and decryption
// Contract:
// Envelope shape: { v: 1, kid: string, nonce: string, tag: string, ciphertext: string } (all base64url)
// Canonical AAD: JSON.stringify([1, kid, schemaQualifiedTable, field, organizationId, recordId])

import crypto from "node:crypto";

const ENVELOPE_VERSION = 1;
const NONCE_LENGTH_BYTES = 12; // 96 bits
const TAG_LENGTH_BYTES = 16;   // 128 bits
const KEY_LENGTH_BYTES = 32;   // 256 bits

/**
 * @typedef {Object} SecretEnvelope
 * @property {1} v
 * @property {string} kid
 * @property {string} nonce
 * @property {string} tag
 * @property {string} ciphertext
 */

/**
 * @typedef {Object} EnvelopeContext
 * @property {string} schemaQualifiedTable e.g. "crm.ai_credentials"
 * @property {string} field e.g. "secret_envelope"
 * @property {string} organizationId UUID
 * @property {string} recordId UUID
 */

/**
 * Builds canonical UTF-8 JSON AAD representation.
 * @param {string} kid
 * @param {EnvelopeContext} context
 * @returns {Buffer}
 */
export function buildCanonicalAad(kid, context) {
  const { schemaQualifiedTable, field, organizationId, recordId } = context;
  if (!schemaQualifiedTable || !field || !organizationId || !recordId) {
    throw new Error("Invalid AAD context: all context properties must be non-empty strings");
  }
  const payload = [ENVELOPE_VERSION, kid, schemaQualifiedTable, field, organizationId, recordId];
  return Buffer.from(JSON.stringify(payload), "utf8");
}

/**
 * Encrypts a plaintext secret into a context-bound AES-256-GCM envelope.
 *
 * @param {string | Buffer} plaintext
 * @param {string} kid
 * @param {Buffer} key 32-byte key
 * @param {EnvelopeContext} context
 * @returns {SecretEnvelope}
 */
export function encryptEnvelope(plaintext, kid, key, context) {
  if (!Buffer.isBuffer(key) || key.length !== KEY_LENGTH_BYTES) {
    throw new Error(`Invalid encryption key: must be a 32-byte Buffer (got ${key?.length})`);
  }
  if (!kid || typeof kid !== "string") {
    throw new Error("Invalid kid: must be a non-empty string");
  }

  const nonce = crypto.randomBytes(NONCE_LENGTH_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce, {
    authTagLength: TAG_LENGTH_BYTES
  });

  const aad = buildCanonicalAad(kid, context);
  cipher.setAAD(aad);

  const plainBuf = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, "utf8");
  const ciphertext = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    kid,
    nonce: nonce.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: ciphertext.toString("base64url")
  };
}

/**
 * Decrypts a context-bound AES-256-GCM envelope.
 * Fails closed if tag, key, envelope version, or context do not match.
 *
 * @param {SecretEnvelope} envelope
 * @param {Record<string, Buffer>} keys Key map indexed by kid
 * @param {EnvelopeContext} context
 * @returns {string} Plaintext string in UTF-8
 */
export function decryptEnvelope(envelope, keys, context) {
  if (!envelope || envelope.v !== ENVELOPE_VERSION) {
    throw new Error("Invalid or unsupported envelope version");
  }

  const { kid, nonce: nonceB64, tag: tagB64, ciphertext: cipherB64 } = envelope;
  if (!kid || !nonceB64 || !tagB64 || !cipherB64) {
    throw new Error("Malformed envelope structure: missing required fields");
  }

  const key = keys[kid];
  if (!key || !Buffer.isBuffer(key) || key.length !== KEY_LENGTH_BYTES) {
    throw new Error(`Decryption failed: unknown or invalid key ID '${kid}'`);
  }

  const nonce = Buffer.from(nonceB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(cipherB64, "base64url");

  if (nonce.length !== NONCE_LENGTH_BYTES) {
    throw new Error("Invalid envelope nonce length");
  }
  if (tag.length !== TAG_LENGTH_BYTES) {
    throw new Error("Invalid envelope auth tag length");
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce, {
    authTagLength: TAG_LENGTH_BYTES
  });

  const aad = buildCanonicalAad(kid, context);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (err) {
    throw new Error("Decryption failed: auth tag mismatch, corrupted data, or invalid context");
  }
}
