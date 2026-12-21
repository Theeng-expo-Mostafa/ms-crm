// src/infrastructure/db/repositories/wa-ingress.js
// WhatsApp & Multichannel Ingress Repository
// DDIA: Idempotent event deduplication, route resolution, and composite tenant isolation

import crypto from "node:crypto";
import { insertMessageTx } from "./inbox.js";

/**
 * Resolves channel credential by unique route ID.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.routeId
 * @returns {Promise<any | null>}
 */
export async function resolveCredentialByRouteId(sql, { routeId }) {
  const [cred] = await sql`
    SELECT id, organization_id, channel, external_account_ref, route_id, created_at
    FROM crm.channel_credentials
    WHERE route_id = ${routeId};
  `;
  return cred ?? null;
}

/**
 * Derives a canonical external message ID from provider raw ID, account, and channel.
 * Truncates and salts with SHA-256 if provider message ref exceeds 128 characters.
 *
 * @param {Object} params
 * @param {string} params.channel
 * @param {string} params.accountRef
 * @param {string} params.providerMessageId
 * @returns {string}
 */
export function deriveExternalMessageId({ channel, accountRef, providerMessageId }) {
  if (providerMessageId.length <= 128) {
    return providerMessageId;
  }
  const digest = crypto
    .createHash("sha256")
    .update(`v1:${channel}:${accountRef}:${providerMessageId}`)
    .digest("hex");
  return `sha256:${digest}`;
}

/**
 * Finds or creates a conversation bound strictly to either a Baileys session or Channel Credential.
 * Uses partial unique indexes to guarantee 1:1 chat mapping per account.
 *
 * @param {any} sql Database connection or transaction handle
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.waSessionId]
 * @param {string} [params.channelCredentialId]
 * @param {string} params.providerChatRef E.g. "201012345678@s.whatsapp.net" or phone number
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} [params.contactDisplayName]
 * @returns {Promise<any>} The conversation row
 */
export async function findOrCreateConversationByProviderRef(sql, {
  organizationId,
  waSessionId,
  channelCredentialId,
  providerChatRef,
  channel,
  contactDisplayName
}) {
  if (waSessionId && channelCredentialId) {
    throw new Error("Conversation cannot be bound to both waSessionId and channelCredentialId (mutually exclusive)");
  }

  const runWithTx = async (/** @type {any} */ tx) => {
    // 1. Try to find existing conversation by providerChatRef
    if (waSessionId) {
      const [existing] = await tx`
        SELECT *
        FROM crm.conversations
        WHERE organization_id = ${organizationId}
          AND wa_session_id = ${waSessionId}
          AND provider_chat_ref = ${providerChatRef};
      `;
      if (existing) return existing;
    } else if (channelCredentialId) {
      const [existing] = await tx`
        SELECT *
        FROM crm.conversations
        WHERE organization_id = ${organizationId}
          AND channel_credential_id = ${channelCredentialId}
          AND provider_chat_ref = ${providerChatRef};
      `;
      if (existing) return existing;
    }

    // 2. Resolve or create Contact
    const [existingContact] = await tx`
      SELECT id FROM crm.contacts
      WHERE organization_id = ${organizationId}
        AND (phone = ${providerChatRef} OR display_name = ${contactDisplayName ?? providerChatRef})
      LIMIT 1;
    `;

    let contactId = existingContact?.id;
    if (!contactId) {
      const [newContact] = await tx`
        INSERT INTO crm.contacts (
          organization_id,
          display_name,
          phone
        ) VALUES (
          ${organizationId},
          ${contactDisplayName ?? providerChatRef},
          ${providerChatRef}
        )
        RETURNING id;
      `;
      contactId = newContact.id;
    }

    // 3. Create conversation bound to account source
    const [conv] = await tx`
      INSERT INTO crm.conversations (
        organization_id,
        contact_id,
        channel,
        wa_session_id,
        channel_credential_id,
        provider_chat_ref,
        status,
        last_message_at
      ) VALUES (
        ${organizationId},
        ${contactId},
        ${channel},
        ${waSessionId ?? null},
        ${channelCredentialId ?? null},
        ${providerChatRef},
        'open',
        now()
      )
      RETURNING *;
    `;

    return conv;
  };

  if (typeof sql.begin === "function") {
    return sql.begin(runWithTx);
  }
  return runWithTx(sql);
}

/**
 * Ingests an inbound or outbound message with provider metadata and deduplication.
 * Uses insertMessageTx within an atomic transaction.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} params.externalMessageId
 * @param {string} [params.providerMessageRef]
 * @param {Date | string} [params.providerOccurredAt]
 * @param {'inbound' | 'outbound'} params.direction
 * @param {string} params.body
 * @param {'pending' | 'sent' | 'delivered' | 'read'} [params.status]
 * @returns {Promise<{ inserted: boolean, message: any }>}
 */
export async function ingestExternalMessage(sql, {
  organizationId,
  conversationId,
  channel,
  externalMessageId,
  providerMessageRef,
  providerOccurredAt,
  direction,
  body,
  status = "delivered"
}) {
  return sql.begin(async (/** @type {any} */ tx) => {
    return insertMessageTx(tx, {
      organizationId,
      conversationId,
      channel,
      externalMessageId,
      providerMessageRef,
      providerOccurredAt,
      direction,
      body,
      status
    });
  });
}

/**
 * Quickly checks if an external message ID already exists within the tenant channel.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.channel
 * @param {string} params.externalMessageId
 * @returns {Promise<boolean>}
 */
export async function existsExternalMessage(sql, { organizationId, channel, externalMessageId }) {
  const [row] = await sql`
    SELECT id
    FROM crm.messages
    WHERE organization_id = ${organizationId}
      AND channel = ${channel}
      AND external_message_id = ${externalMessageId}
    LIMIT 1;
  `;
  return Boolean(row);
}
