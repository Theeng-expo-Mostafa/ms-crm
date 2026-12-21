// src/application/ports/secrets.port.js
// Secret Storage and Context-Bound Envelope Port
// Pure JSDoc contract — zero infrastructure imports

/**
 * @typedef {Object} EncryptedEnvelope
 * @property {1} v - Envelope version
 * @property {string} kid - Key ID used for encryption
 * @property {string} nonce - Base64url 12-byte initialization vector
 * @property {string} tag - Base64url 16-byte authentication tag
 * @property {string} ciphertext - Base64url encrypted payload
 */

/**
 * @typedef {Object} SecretContext
 * @property {string} table - Schema-qualified table name (e.g. 'crm.ai_credentials')
 * @property {string} field - Column name (e.g. 'token')
 * @property {string} organizationId - UUID
 * @property {string} recordId - UUID
 */

/**
 * @typedef {Object} SecretsPort
 * @property {(plaintext: string, context: SecretContext) => Promise<EncryptedEnvelope>} encryptSecret
 * @property {(envelope: EncryptedEnvelope, context: SecretContext) => Promise<string>} decryptSecret
 */

export {};
