// src/application/ports/whatsapp.port.js
// Clean Architecture Port: WhatsApp Provider Adapter Interface
// Strict Rules: Pure JSDoc contracts, zero external imports (no DB, no Hono, no Baileys)

/**
 * @typedef {Object} ProviderCapabilities
 * @property {boolean} supportsQr
 * @property {boolean} supportsPairingCode
 * @property {boolean} supportsNumberCheck
 * @property {boolean} supportsSimulateTyping
 * @property {boolean} supportsSendPacing
 * @property {boolean} supportsProxy
 */

/**
 * @typedef {Object} StartSessionParams
 * @property {string} organizationId
 * @property {string} sessionId
 * @property {number} generation
 * @property {'qr' | 'pairing'} method
 * @property {string} [phone] Required if method is pairing
 * @property {string} [proxyUrl]
 */

/**
 * @typedef {Object} StartSessionResult
 * @property {string} sessionId
 * @property {number} generation
 * @property {'pairing' | 'online' | 'error'} status
 * @property {string} [attemptId]
 */

/**
 * @typedef {Object} PairingChallenge
 * @property {string} attemptId
 * @property {'qr' | 'code'} challengeType
 * @property {string} challengeValue QR string or 8-character pairing code
 * @property {Date} expiresAt
 */

/**
 * @typedef {Object} NumberCheckResult
 * @property {string} phone
 * @property {'registered' | 'unregistered' | 'unsupported'} status
 * @property {string} [jid]
 */

/**
 * @interface WhatsAppPort
 */
export class WhatsAppPort {
  /**
   * Starts a new WhatsApp provider session.
   * @param {StartSessionParams} params
   * @returns {Promise<StartSessionResult>}
   */
  async start(params) {
    throw new Error("Method not implemented: start");
  }

  /**
   * Retrieves the current temporary pairing challenge (QR or Code).
   * @param {string} organizationId
   * @param {string} sessionId
   * @param {string} attemptId
   * @returns {Promise<PairingChallenge | null>}
   */
  async getPairingChallenge(organizationId, sessionId, attemptId) {
    throw new Error("Method not implemented: getPairingChallenge");
  }

  /**
   * Disconnects and stops an active session.
   * @param {string} organizationId
   * @param {string} sessionId
   * @param {'stop' | 'unlink'} mode
   * @returns {Promise<void>}
   */
  async stop(organizationId, sessionId, mode) {
    throw new Error("Method not implemented: stop");
  }

  /**
   * Restores an authorized existing session from persisted state.
   * @param {string} organizationId
   * @param {string} sessionId
   * @param {number} generation
   * @returns {Promise<{ restored: boolean }>}
   */
  async restore(organizationId, sessionId, generation) {
    throw new Error("Method not implemented: restore");
  }

  /**
   * Verifies whether an E.164 phone number is registered on WhatsApp.
   * @param {string} organizationId
   * @param {string} sessionId
   * @param {string} phone E.164 phone number
   * @returns {Promise<NumberCheckResult>}
   */
  async numberCheck(organizationId, sessionId, phone) {
    throw new Error("Method not implemented: numberCheck");
  }

  /**
   * Returns capabilities supported by this provider adapter.
   * @returns {ProviderCapabilities}
   */
  capabilities() {
    throw new Error("Method not implemented: capabilities");
  }
}
