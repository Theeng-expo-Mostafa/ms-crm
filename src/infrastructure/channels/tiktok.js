// src/infrastructure/channels/tiktok.js
// TikTok Business Messaging Channel Adapter
// Implements ChannelPort, conforms to official TikTok Business API contracts,
// and returns sanitized 503 PROVIDER_NOT_CONFIGURED prior to formal partner credentials.

import crypto from "node:crypto";
import { ChannelPort } from "../../application/ports/channel.port.js";

export class TikTokAdapter extends ChannelPort {
  /**
   * @override
   * @param {Uint8Array | Buffer | string} rawPayload
   * @param {Record<string, string | undefined>} headers
   * @param {string | Buffer} secret
   * @returns {Promise<boolean>}
   */
  async validateInbound(rawPayload, headers, secret) {
    const signature = headers["x-tiktok-signature"] || headers["X-TikTok-Signature"];
    if (!signature) return false;

    const hmac = crypto.createHmac("sha256", secret);
    const bodyBuffer = Buffer.isBuffer(rawPayload) ? rawPayload : Buffer.from(rawPayload);
    const calculatedHash = hmac.update(bodyBuffer).digest("hex");

    if (calculatedHash.length !== signature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(calculatedHash), Buffer.from(signature));
  }

  /**
   * @override
   * @param {any} rawPayload
   * @param {Record<string, string | undefined>} headers
   * @returns {Promise<import('../../application/ports/channel.port.js').NormalizedInboundEvent[]>}
   */
  async normalizeInbound(rawPayload, headers) {
    const events = [];
    const entries = rawPayload?.entry || [];

    for (const entry of entries) {
      const messages = entry.messages || [];
      for (const msg of messages) {
        events.push({
          organizationId: "",
          channel: /** @type {'tiktok'} */ ("tiktok"),
          accountRef: entry.business_id || "unknown-tiktok-business",
          sourceId: msg.message_id || `tt_${crypto.randomUUID()}`,
          senderId: msg.sender_id || "unknown",
          text: msg.text || "",
          occurredAt: msg.create_time ? new Date(Number(msg.create_time) * 1000) : new Date(),
          rawMetadata: msg
        });
      }
    }

    return events;
  }

  /**
   * Strictly returns 503 prior to formal production credential authorization.
   *
   * @override
   * @param {import('../../application/ports/channel.port.js').OutboundMessageParams} message
   * @returns {Promise<import('../../application/ports/channel.port.js').OutboundSendResult>}
   */
  async send(message) {
    const error = new Error("TikTok Business Messaging integration is pending provider business verification");
    // @ts-ignore
    error.statusCode = 503;
    // @ts-ignore
    error.code = "PROVIDER_NOT_CONFIGURED";
    throw error;
  }

  /**
   * @override
   * @returns {import('../../application/ports/channel.port.js').ChannelCapabilities}
   */
  capabilities() {
    return {
      channel: "tiktok",
      supportsTemplates: false,
      supportsMedia: false,
      supportsDeliveryReceipts: false,
      supportsReadReceipts: false,
      enforces24hWindow: false
    };
  }
}
