// src/infrastructure/db/repositories/inbox.js
// Scoped reads and atomic ingest/acknowledgement repository for Omnichannel Inbox
// DDIA: Idempotent partial-unique deduplication, covering reads, monotonic status update

import { MESSAGE_STATUS_RANKS } from "../../../domain/crm/message-status.js";

/**
 * Lists scoped conversations ordered by last message recency.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.channel]
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */
export async function listConversations(sql, { organizationId, channel, limit = 50, cursor }) {
  if (channel) {
    return cursor
      ? sql`
          SELECT c.*, c.last_message_at::text AS sort_key, ct.display_name AS contact_name, ct.phone AS contact_phone
          FROM crm.conversations c
          JOIN crm.contacts ct ON ct.organization_id = c.organization_id AND ct.id = c.contact_id
          WHERE c.organization_id = ${organizationId}
            AND c.channel = ${channel}
            AND (c.last_message_at, c.id) < (${cursor[0]}, ${cursor[1]})
          ORDER BY c.last_message_at DESC, c.id DESC
          LIMIT ${limit};
        `
      : sql`
          SELECT c.*, c.last_message_at::text AS sort_key, ct.display_name AS contact_name, ct.phone AS contact_phone
          FROM crm.conversations c
          JOIN crm.contacts ct ON ct.organization_id = c.organization_id AND ct.id = c.contact_id
          WHERE c.organization_id = ${organizationId}
            AND c.channel = ${channel}
          ORDER BY c.last_message_at DESC, c.id DESC
          LIMIT ${limit};
        `;
  }

  return cursor
    ? sql`
        SELECT c.*, c.last_message_at::text AS sort_key, ct.display_name AS contact_name, ct.phone AS contact_phone
        FROM crm.conversations c
        JOIN crm.contacts ct ON ct.organization_id = c.organization_id AND ct.id = c.contact_id
        WHERE c.organization_id = ${organizationId}
          AND (c.last_message_at, c.id) < (${cursor[0]}, ${cursor[1]})
        ORDER BY c.last_message_at DESC, c.id DESC
        LIMIT ${limit};
      `
    : sql`
        SELECT c.*, c.last_message_at::text AS sort_key, ct.display_name AS contact_name, ct.phone AS contact_phone
        FROM crm.conversations c
        JOIN crm.contacts ct ON ct.organization_id = c.organization_id AND ct.id = c.contact_id
        WHERE c.organization_id = ${organizationId}
        ORDER BY c.last_message_at DESC, c.id DESC
        LIMIT ${limit};
      `;
}

/**
 * Lists scoped messages for a conversation ordered by creation time descending.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */
export async function listMessages(sql, { organizationId, conversationId, limit = 50, cursor }) {
  return cursor
    ? sql`
        SELECT m.*, m.created_at::text AS sort_key
        FROM crm.messages m
        WHERE m.organization_id = ${organizationId}
          AND m.conversation_id = ${conversationId}
          AND (m.created_at, m.id) < (${cursor[0]}, ${cursor[1]})
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ${limit};
      `
    : sql`
        SELECT m.*, m.created_at::text AS sort_key
        FROM crm.messages m
        WHERE m.organization_id = ${organizationId}
          AND m.conversation_id = ${conversationId}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ${limit};
      `;
}

/**
 * Updates conversation status only when it actually changes.
 * A same-state request performs no write and reports `changed: false`.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'open' | 'closed'} params.status
 * @returns {Promise<{ changed: boolean, conversation: any }>}
 */
export async function updateConversationStatus(sql, { organizationId, conversationId, status }) {
  const [row] = await sql`
    UPDATE crm.conversations
    SET status = ${status}
    WHERE organization_id = ${organizationId}
      AND id = ${conversationId}
      AND status IS DISTINCT FROM ${status}
    RETURNING *;
  `;

  if (row) {
    return { changed: true, conversation: row };
  }

  const [existing] = await sql`
    SELECT * FROM crm.conversations
    WHERE organization_id = ${organizationId}
      AND id = ${conversationId};
  `;
  return { changed: false, conversation: existing ?? null };
}

/**
 * Shared transactional write unit for inserting a message inside an existing transaction.
 * Guarantees that only a new row advances last_message_at or enqueues inbound_buffer.
 *
 * @param {any} tx An active transaction handle or Sql instance
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} [params.externalMessageId]
 * @param {string} [params.providerMessageRef]
 * @param {Date | string} [params.providerOccurredAt]
 * @param {'inbound' | 'outbound'} params.direction
 * @param {string} params.body
 * @param {'pending' | 'sent' | 'delivered' | 'read'} [params.status]
 * @returns {Promise<{ inserted: boolean, message: any }>}
 */
export async function insertMessageTx(tx, {
  organizationId,
  conversationId,
  channel,
  externalMessageId,
  providerMessageRef,
  providerOccurredAt,
  direction,
  body,
  status = "pending"
}) {
  // Attempt idempotent insert
  const [insertedRow] = await tx`
    INSERT INTO crm.messages (
      organization_id,
      conversation_id,
      channel,
      external_message_id,
      provider_message_ref,
      provider_occurred_at,
      direction,
      body,
      status
    ) VALUES (
      ${organizationId},
      ${conversationId},
      ${channel},
      ${externalMessageId ?? null},
      ${providerMessageRef ?? null},
      ${providerOccurredAt ?? null},
      ${direction},
      ${body},
      ${status}
    )
    ON CONFLICT (organization_id, channel, external_message_id) 
    WHERE external_message_id IS NOT NULL 
    DO NOTHING
    RETURNING *;
  `;

  if (insertedRow) {
    // Advance last_message_at only on new message
    await tx`
      UPDATE crm.conversations
      SET last_message_at = GREATEST(last_message_at, ${insertedRow.created_at})
      WHERE organization_id = ${organizationId}
        AND id = ${conversationId};
    `;

    // Enqueue to inbound buffer if inbound
    if (direction === "inbound") {
      await tx`
        INSERT INTO crm.inbound_buffer (
          organization_id,
          conversation_id,
          message_id,
          state,
          received_at,
          available_at
        ) VALUES (
          ${organizationId},
          ${conversationId},
          ${insertedRow.id},
          'queued',
          ${insertedRow.created_at},
          ${insertedRow.created_at}
        );
      `;
    }

    return { inserted: true, message: insertedRow };
  }

  // On duplicate conflict, fetch existing message
  const [existingRow] = await tx`
    SELECT * FROM crm.messages
    WHERE organization_id = ${organizationId}
      AND channel = ${channel}
      AND external_message_id = ${externalMessageId};
  `;

  return { inserted: false, message: existingRow };
}

/**
 * Ingests a message atomically.
 * Wraps insertMessageTx in a managed database transaction.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} [params.externalMessageId]
 * @param {string} [params.providerMessageRef]
 * @param {Date | string} [params.providerOccurredAt]
 * @param {'inbound' | 'outbound'} params.direction
 * @param {string} params.body
 * @param {'pending' | 'sent' | 'delivered' | 'read'} [params.status]
 * @returns {Promise<{ inserted: boolean, message: any }>}
 */
export async function ingestMessageAtomic(sql, params) {
  return sql.begin((tx) => insertMessageTx(tx, params));
}

/**
 * Acknowledges a message status update monotonically.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.messageId
 * @param {'pending' | 'sent' | 'delivered' | 'read'} params.incomingStatus
 * @returns {Promise<{ updated: boolean, message: any }>}
 */
export async function acknowledgeMessageAtomic(sql, { organizationId, messageId, incomingStatus }) {
  const incomingRank = MESSAGE_STATUS_RANKS[incomingStatus] ?? 0;
  if (incomingRank === 0) {
    throw new Error(`Invalid status: ${incomingStatus}`);
  }

  const [row] = await sql`
    UPDATE crm.messages
    SET status = ${incomingStatus}
    WHERE organization_id = ${organizationId}
      AND id = ${messageId}
      AND (
        CASE status
          WHEN 'pending' THEN 1
          WHEN 'sent' THEN 2
          WHEN 'delivered' THEN 3
          WHEN 'read' THEN 4
          ELSE 0
        END
      ) < ${incomingRank}
    RETURNING *;
  `;

  if (row) {
    return { updated: true, message: row };
  }

  const [existing] = await sql`
    SELECT * FROM crm.messages
    WHERE organization_id = ${organizationId}
      AND id = ${messageId};
  `;

  return { updated: false, message: existing };
}
