// src/application/use-cases/wa-ingress.js
// WhatsApp & Multichannel Webhook Ingress Use Case
// Coordinates route resolution, signature validation, idempotent deduplication, and post-commit event publishing.
// Clean Architecture: Pure application layer, zero infrastructure imports, repository injected via deps.

/**
 * Handles incoming provider webhook requests.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {Record<string, import('../ports/channel.port.js').ChannelPort>} deps.channelAdapters
 * @param {(orgId: string, eventName: string, data: any) => void} [deps.publishEvent]
 * @param {Object} params
 * @param {string} params.provider Provider name ('whatsapp', 'instagram', 'messenger', 'tiktok')
 * @param {string} params.routeId Webhook route ID
 * @param {Uint8Array | Buffer | string} params.rawBody
 * @param {Record<string, string | undefined>} params.headers
 * @param {any} [params.parsedBody]
 * @returns {Promise<{ processed: number, deduplicated: number }>}
 */
export async function handleWebhookIngressUseCase(deps, {
  provider,
  routeId,
  rawBody,
  headers,
  parsedBody
}) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, channelAdapters, publishEvent } = deps;
  const ingressRepo = anyDeps.ingressRepo;
  const adapter = channelAdapters[provider];

  if (!adapter) {
    const error = new Error(`Unsupported provider: ${provider}`);
    // @ts-ignore
    error.statusCode = 404;
    throw error;
  }

  // 1. Resolve credential from routeId
  const cred = await ingressRepo.resolveCredentialByRouteId(sql, { routeId });
  if (!cred) {
    const error = new Error(`No active credential found for route ${routeId}`);
    // @ts-ignore
    error.statusCode = 404;
    throw error;
  }

  // 2. Normalize events
  const payloadToNormalize = parsedBody ?? (typeof rawBody === "string" ? JSON.parse(rawBody) : JSON.parse(rawBody.toString()));
  const normalizedEvents = await adapter.normalizeInbound(payloadToNormalize, headers);

  let processed = 0;
  let deduplicated = 0;

  // 3. Process each event in a durable transaction
  for (const event of normalizedEvents) {
    const externalId = ingressRepo.deriveExternalMessageId({
      channel: provider,
      accountRef: cred.external_account_ref || cred.id,
      providerMessageId: event.sourceId
    });

    /** @type {any} */
    let emittedMessage = null;
    /** @type {boolean} */
    let wasInserted = false;

    await sql.begin(async (/** @type {any} */ tx) => {
      // Find or create conversation bound to this channel credential
      const conv = await ingressRepo.findOrCreateConversationByProviderRef(tx, {
        organizationId: cred.organization_id,
        channelCredentialId: cred.id,
        providerChatRef: event.senderId,
        channel: /** @type {'whatsapp'} */ (provider),
        contactDisplayName: event.senderName
      });

      // Insert message with idempotent conflict handling
      const result = await ingressRepo.insertMessageTx(tx, {
        organizationId: cred.organization_id,
        conversationId: conv.id,
        channel: /** @type {'whatsapp'} */ (provider),
        externalMessageId: externalId,
        providerMessageRef: event.sourceId,
        providerOccurredAt: event.occurredAt,
        direction: "inbound",
        body: event.text || "",
        status: "delivered"
      });

      wasInserted = result.inserted;
      emittedMessage = result.message;
    });

    if (wasInserted) {
      processed++;
      // Emit event strictly post-commit
      if (publishEvent && emittedMessage) {
        publishEvent(cred.organization_id, "wa.message.received", {
          messageId: emittedMessage.id,
          conversationId: emittedMessage.conversation_id,
          channel: provider,
          externalMessageId: externalId,
          text: event.text
        });
      }
    } else {
      deduplicated++;
    }
  }

  return { processed, deduplicated };
}

/**
 * Updates message ACK status monotonically.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {(orgId: string, eventName: string, data: any) => void} [deps.publishEvent]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.messageId
 * @param {'pending' | 'sent' | 'delivered' | 'read'} params.status
 * @returns {Promise<{ updated: boolean, message: any }>}
 */
export async function handleMessageAckUseCase(deps, { organizationId, messageId, status }) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, publishEvent } = deps;
  const ingressRepo = anyDeps.ingressRepo;

  const result = await ingressRepo.acknowledgeMessageAtomic(sql, {
    organizationId,
    messageId,
    incomingStatus: status
  });

  if (result.updated && publishEvent) {
    publishEvent(organizationId, "wa.message.status", {
      messageId: result.message.id,
      conversationId: result.message.conversation_id,
      status
    });
  }

  return result;
}
