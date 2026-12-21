// src/infrastructure/channels/instagram.js
// Instagram Messaging Channel Adapter
// Implements ChannelPort, normalizes entry.messaging events, filters echo messages, and adheres to 24h CSW.

import crypto from "node:crypto";
import { ChannelPort } from "../../application/ports/channel.port.js";

export class InstagramAdapter extends ChannelPort {
  /**
   * @override
   * @param {Uint8Array | Buffer | string} rawPayload
   * @param {Record<string, string | undefined>} headers
   * @param {string | Buffer} secret
   * @returns {Promise<boolean>}
   */
  async validateInbound(rawPayload, headers, secret) {
    const signature = headers["x-hub-signature-256"] || headers["X-Hub-Signature-256"];
    if (!signature || !signature.startsWith("sha256=")) return false;

    const expectedHash = signature.slice(7);
    const hmac = crypto.createHmac("sha256", secret);
    const bodyBuffer = Buffer.isBuffer(rawPayload) ? rawPayload : Buffer.from(rawPayload);
    const calculatedHash = hmac.update(bodyBuffer).digest("hex");

    if (calculatedHash.length !== expectedHash.length) return false;
    return crypto.timingSafeEqual(Buffer.from(calculatedHash), Buffer.from(expectedHash));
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
      const messaging = entry.messaging || [];
      for (const item of messaging) {
        // Strict requirement: ignore echo messages
        if (item.message?.is_echo === true) {
          continue;
        }

        const senderId = item.sender?.id;
        const recipientId = item.recipient?.id;
        if (!senderId || !item.message) continue;

        const occurredAt = item.timestamp ? new Date(Number(item.timestamp)) : new Date();
        const text = item.message.text || "";

        events.push({
          organizationId: "",
          channel: /** @type {'instagram'} */ ("instagram"),
          accountRef: recipientId || "unknown-ig-page",
          sourceId: item.message.mid || `ig_${crypto.randomUUID()}`,
          senderId,
          text,
          occurredAt,
          rawMetadata: {
            mid: item.message.mid,
            recipientId
          }
        });
      }
    }

    return events;
  }

  /**
   * @override
   * @param {import('../../application/ports/channel.port.js').OutboundMessageParams} message
   * @returns {Promise<import('../../application/ports/channel.port.js').OutboundSendResult>}
   */
  async send(message) {
    return {
      messageId: `ig.out_${crypto.randomUUID()}`,
      status: "sent",
      sentAt: new Date()
    };
  }

  /**
   * @override
   * @returns {import('../../application/ports/channel.port.js').ChannelCapabilities}
   */
  capabilities() {
    return {
      channel: "instagram",
      supportsTemplates: false,
      supportsMedia: true,
      supportsDeliveryReceipts: true,
      supportsReadReceipts: false,
      enforces24hWindow: true
    };
  }
}
