// src/application/use-cases/get-crm-views.js
// Composed read operations for all 5 CRM projections yielding agreed DTOs
// Contract:
// - Conversation = { id, contactId, contactName, channel, status, lastMessageAt }
// - Message = { id, conversationId, direction, body, status, createdAt }
// - Lead = { id, contactId, stageId, title, createdAt }
// - Contact = { id, displayName, phone, email }
// - Booking = { id, contactId, title, startsAt, endsAt, status }



/**
 * Gets inbox conversations DTOs.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string, channel?: string, limit?: number, cursor?: string[] }} params
 */
export async function getInboxConversationsView(operations, { organizationId, channel, limit, cursor }) {
  const rows = await operations.listConversations({ organizationId, channel, limit, cursor });
  return rows.map((r) => ({
    sortKey: r.sort_key ?? r.display_name,
    id: r.id,
    contactId: r.contact_id,
    contactName: r.contact_name,
    channel: r.channel,
    status: r.status,
    lastMessageAt: new Date(r.last_message_at).toISOString()
  }));
}

/**
 * Gets conversation messages DTOs.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string, conversationId: string, limit?: number, cursor?: string[] }} params
 */
export async function getConversationMessagesView(operations, { organizationId, conversationId, limit, cursor }) {
  const rows = await operations.listMessages({ organizationId, conversationId, limit, cursor });
  return rows.map((r) => ({
    sortKey: r.sort_key ?? r.display_name,
    id: r.id,
    conversationId: r.conversation_id,
    direction: r.direction,
    body: r.body ?? null,
    status: r.status,
    createdAt: new Date(r.created_at).toISOString()
  }));
}

/**
 * Gets pipeline stages with leads DTOs.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string }} params
 */
export async function getPipelineView(operations, { organizationId }) {
  const stages = await operations.listStages({ organizationId });
  const result = [];
  for (const s of stages) {
    const leads = await operations.listLeadsByStage({ organizationId, stageId: s.id, limit: 100 });
    result.push({
      id: s.id,
      name: s.name,
      position: s.position,
      leads: leads.map((l) => ({
        id: l.id,
        contactId: l.contact_id,
        stageId: l.stage_id,
        title: l.title,
        createdAt: new Date(l.created_at).toISOString()
      }))
    });
  }
  return result;
}

/**
 * Gets contacts list DTOs.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string, query?: string, limit?: number, cursor?: string[] }} params
 */
export async function getContactsView(operations, { organizationId, query, limit, cursor }) {
  const rows = await operations.listContacts({ organizationId, query, limit, cursor });
  return rows.map((r) => ({
    sortKey: r.sort_key ?? r.display_name,
    id: r.id,
    displayName: r.display_name,
    phone: r.phone ?? null,
    email: r.email ?? null
  }));
}

/**
 * Gets bookings list DTOs.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string, from: Date, to: Date, limit?: number, cursor?: string[] }} params
 */
export async function getBookingsView(operations, { organizationId, from, to, limit, cursor }) {
  const rows = await operations.listBookings({ organizationId, from, to, limit, cursor });
  return rows.map((r) => ({
    sortKey: r.sort_key ?? r.display_name,
    id: r.id,
    contactId: r.contact_id,
    title: r.title,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    status: r.status
  }));
}

/**
 * Gets business results counts DTO.
 * @param {import('../ports/operations.js').Operations} operations
 * @param {{ organizationId: string, from: Date, to: Date }} params
 */
export async function getResultsView(operations, { organizationId, from, to }) {
  const counts = await operations.getResultsCounts({ organizationId, from, to });
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    counts
  };
}
