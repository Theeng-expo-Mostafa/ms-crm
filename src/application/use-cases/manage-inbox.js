// src/application/use-cases/manage-inbox.js
// Use case for managing conversation status and live event emission


/**
 * Updates a conversation status and notifies tenant subscribers after successful commit.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'open' | 'closed'} params.status
 * @param {import('../ports/operations.js').Operations} params.operations
 * @param {{publish: (org: string, name: string, event: import('../ports/events.port.js').CrmChangeEvent) => void}} [params.eventsBus]
 * @returns {Promise<{ changed: boolean, conversation: any } | null>}
 */
export async function updateConversationStatusUseCase({
  organizationId,
  conversationId,
  status,
  operations,
  eventsBus
}) {
  const result = await operations.updateConversationStatus({
    organizationId,
    conversationId,
    status
  });

  if (!result.conversation) {
    return null;
  }

  if (result.changed && eventsBus) {
    eventsBus.publish(organizationId, "crm.changed", {
      resource: "conversation",
      id: conversationId
    });
  }

  return result;
}
