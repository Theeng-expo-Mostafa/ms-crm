import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/inbox.js
// Omnichannel Inbox routes: conversations, messages, and status updates

import { Hono } from "hono";
import { getInboxConversationsView, getConversationMessagesView } from "../../../application/use-cases/get-crm-views.js";
import { updateConversationStatusUseCase } from "../../../application/use-cases/manage-inbox.js";
import { pagination, page, jsonSuccess, jsonError, isUuid } from "../transport.js";

/**
 * Creates inbox router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @param {import('../events-bus.js').EventsBus} params.eventsBus
 * @returns {Hono}
 */
export function createInboxRoutes({ sql, eventsBus }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/inbox/conversations
  router.get("/conversations", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const channel = c.req.query("channel");
    const {limit, cursor, scope} = pagination(c);

    const items = await getInboxConversationsView(operations, {
      organizationId: org.id,
      channel,
      limit: limit + 1,
      cursor
    });
    return jsonSuccess(c, page(items, limit, scope));
  });

  // GET /api/inbox/conversations/:id/messages
  router.get("/conversations/:id/messages", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const conversationId = c.req.param("id");
    if (!isUuid(conversationId)) {
      return jsonError(c, "INVALID_ID", 400);
    }
    const {limit, cursor, scope} = pagination(c);

    const items = await getConversationMessagesView(operations, {
      organizationId: org.id,
      conversationId,
      limit: limit + 1,
      cursor
    });
    return jsonSuccess(c, page(items, limit, scope));
  });

  // PATCH /api/inbox/conversations/:id
  router.patch("/conversations/:id", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const conversationId = c.req.param("id");
    if (!isUuid(conversationId)) {
      return jsonError(c, "INVALID_ID", 400);
    }

    try {
      const body = await c.req.json();
      const { status } = body;

      if (status !== "open" && status !== "closed") {
        return jsonError(c, "INVALID_STATUS", 400);
      }

      const result = await updateConversationStatusUseCase({
        organizationId: org.id,
        conversationId,
        status,
        operations,
        eventsBus
      });

      if (!result) {
        return jsonError(c, "CONVERSATION_NOT_FOUND", 404);
      }

      const { conversation } = result;
      return jsonSuccess(c, {
        conversation: {
          id: conversation.id,
          contactId: conversation.contact_id,
          channel: conversation.channel,
          status: conversation.status,
          lastMessageAt: new Date(conversation.last_message_at).toISOString()
        }
      });
    } catch {
      return jsonError(c, "INVALID_PAYLOAD", 400);
    }
  });

  return router;
}
