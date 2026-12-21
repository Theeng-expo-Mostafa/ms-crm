// src/infrastructure/db/repositories/secrets.js
// Mapping repository for encrypted envelope persistence in database tables
// DDIA & Clean Architecture: Context-bound AES-256-GCM encryption before persistence

import { encryptEnvelope, decryptEnvelope } from "../../crypto/aes-256-gcm.js";

/**
 * Prepares an encrypted envelope for an entity record.
 *
 * @param {Object} params
 * @param {string} params.plaintext
 * @param {string} params.kid Active key ID
 * @param {Buffer} params.key Active 32-byte key Buffer
 * @param {string} params.schemaQualifiedTable e.g. "crm.ai_credentials"
 * @param {string} params.field e.g. "secret_envelope"
 * @param {string} params.organizationId Tenant UUID
 * @param {string} params.recordId Target record UUID
 * @returns {import('../../crypto/aes-256-gcm.js').SecretEnvelope}
 */
export function sealSecretEnvelope({
  plaintext,
  kid,
  key,
  schemaQualifiedTable,
  field,
  organizationId,
  recordId
}) {
  return encryptEnvelope(plaintext, kid, key, {
    schemaQualifiedTable,
    field,
    organizationId,
    recordId
  });
}

/**
 * Unseals an encrypted envelope from an entity record.
 *
 * @param {Object} params
 * @param {import('../../crypto/aes-256-gcm.js').SecretEnvelope} params.envelope
 * @param {Record<string, Buffer>} params.keys
 * @param {string} params.schemaQualifiedTable
 * @param {string} params.field
 * @param {string} params.organizationId
 * @param {string} params.recordId
 * @returns {string} Plaintext UTF-8 string
 */
export function unsealSecretEnvelope({
  envelope,
  keys,
  schemaQualifiedTable,
  field,
  organizationId,
  recordId
}) {
  return decryptEnvelope(envelope, keys, {
    schemaQualifiedTable,
    field,
    organizationId,
    recordId
  });
}
