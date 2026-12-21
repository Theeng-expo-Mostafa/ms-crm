// src/application/ports/channel.port.js
// Clean Architecture Port: Inbound/Outbound Messaging Channel Interface
// Strict Rules: Pure JSDoc contracts, zero external imports (no DB, no Hono, no Meta SDK)

/**
 * @typedef {Object} ChannelCapabilities
 * @property {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} channel
 * @property {boolean} supportsTemplates
 * @property {boolean} supportsMedia
 * @property {boolean} supportsDeliveryReceipts
 * @property {boolean} supportsReadReceipts
 * @property {boolean} enforces24hWindow
 */

/**
 * Normalized Inbound Event DTO.
 * Enforces mandatory accountRef and sourceId.
 *
 * @typedef {Object} NormalizedInboundEvent
 * @property {string} organizationId
 * @property {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} channel
 * @property {string} accountRef Channel credential ID or Baileys session ID
 * @property {string} sourceId External unique message ID or event ID
 * @property {string} senderId External sender identifier (e.g. phone number or IGSID)
 * @property {string} [senderName]
 * @property {string} [text]
 * @property {string} [mediaUrl]
 * @property {string} [mediaType]
 * @property {Date} occurredAt Provider reported occurrence timestamp
 * @property {Record<string, any>} rawMetadata
 */

/**
 * Normalized Outbound Message DTO.
 *
 * @typedef {Object} OutboundMessageParams
 * @property {string} organizationId
 * @property {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} channel
 * @property {string} accountRef Provider account or credential reference
 * @property {string} recipientRef Recipient phone number or platform ID
 * @property {string} [text]
 * @property {string} [templateId]
 * @property {Record<string, string>} [templateVariables]
 * @property {string} idempotencyKey
 */

/**
 * Outbound Send Result DTO.
 *
 * @typedef {Object} OutboundSendResult
 * @property {string} messageId Provider allocated message ID
 * @property {'sent' | 'delivered' | 'pending'} status
 * @property {Date} sentAt
 * @property {number} [retryAfterSeconds]
 */

/**
 * @interface ChannelPort
 */
export class ChannelPort {
  /**
   * Validates cryptographic signature or authentication header of raw webhook payload.
   *
   * @param {Uint8Array | Buffer | string} rawPayload
   * @param {Record<string, string | undefined>} headers
   * @param {string | Buffer} secret
   * @returns {Promise<boolean>}
   */
  async validateInbound(rawPayload, headers, secret) {
    throw new Error("Method not implemented: validateInbound");
  }

  /**
   * Normalizes raw webhook payload into standardized NormalizedInboundEvent DTO.
   *
   * @param {any} rawPayload
   * @param {Record<string, string | undefined>} headers
   * @returns {Promise<NormalizedInboundEvent[]>}
   */
  async normalizeInbound(rawPayload, headers) {
    throw new Error("Method not implemented: normalizeInbound");
  }

  /**
   * Sends an outbound message via this channel provider.
   *
   * @param {OutboundMessageParams} message
   * @returns {Promise<OutboundSendResult>}
   */
  async send(message) {
    throw new Error("Method not implemented: send");
  }

  /**
   * Returns capabilities of this channel adapter.
   * @returns {ChannelCapabilities}
   */
  capabilities() {
    throw new Error("Method not implemented: capabilities");
  }
}
