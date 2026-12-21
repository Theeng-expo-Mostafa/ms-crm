// src/application/use-cases/ingest-message.js
// Use case for atomic inbound/outbound message ingestion


/**
 * Ingests a message and notifies conversation subscribers if inserted.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} [params.externalMessageId]
 * @param {'inbound' | 'outbound'} params.direction
 * @param {string} params.body
 * @param {'pending' | 'sent' | 'delivered' | 'read'} [params.status]
 * @param {import('../ports/operations.js').Operations} params.operations
 * @param {{publish: (org: string, name: string, event: import('../ports/events.port.js').CrmChangeEvent) => void}} [params.eventsBus]
 * @returns {Promise<{ inserted: boolean, message: any }>}
 */
export async function ingestMessageUseCase({
  organizationId,
  conversationId,
  channel,
  externalMessageId,
  direction,
  body,
  status,
  operations,
  eventsBus
}) {
  const result = await operations.ingestMessageAtomic({
    organizationId,
    conversationId,
    channel,
    externalMessageId,
    direction,
    body,
    status
  });

  if (result.inserted && eventsBus) {
    eventsBus.publish(organizationId, "crm.changed", {
      resource: "conversation",
      id: conversationId
    });
  }

  return result;
}
