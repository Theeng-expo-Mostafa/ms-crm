// src/infrastructure/http/routes/wa-chats.js
// WhatsApp Gateway Chats and Outbound Messaging HTTP Routes
// Endpoints: GET /api/wa/chats/:chatId/policy, POST /api/wa/chats/:chatId/messages,
// and Bearer authenticated /api/wa-integrations/:sessionId/chats/:chatId/messages.

import { Hono } from "hono";
import { jsonSuccess, jsonError, isUuid, pagination, page } from "../transport.js";
import { dispatchOutboundMessageUseCase } from "../../../application/use-cases/wa-dispatch.js";
import { evaluateSendPolicy } from "../../../domain/wa/send-policy.js";
import { authenticateApiKey } from "../../db/repositories/wa-admin.js";
import { enqueueGatewayTask, completeGatewayTask, failGatewayTask } from "../../db/repositories/wa-dispatch.js";

/**
 * Creates WhatsApp Chats and Outbound Messaging Router.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {Record<string, import('../../../application/ports/channel.port.js').ChannelPort>} deps.channelAdapters
 * @param {import('../../../application/ports/wa-gateway.port.js').IDeterministicGuard} [deps.deterministicGuard]
 * @param {import('../../../application/ports/wa-gateway.port.js').IClock} [deps.clock]
 * @param {(orgId: string, eventName: string, data: any) => void} [deps.publishEvent]
 * @returns {Hono}
 */
export function createWaChatsRoutes(deps) {
  const router = new Hono();
  const dispatchRepo = { enqueueGatewayTask, completeGatewayTask, failGatewayTask };
  const extendedDeps = { ...deps, dispatchRepo };
  const { sql, clock } = deps;

  // GET /api/wa/chats/:chatId/policy (STAFF / OWNER)
  router.get("/:chatId/policy", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const chatId = c.req.param("chatId");
    if (!isUuid(chatId)) return jsonError(c, "INVALID_ID", 400);

    const [conv] = await sql`
      SELECT c.*,
        (
          SELECT provider_occurred_at
          FROM crm.messages m
          WHERE m.organization_id = ${org.id}
            AND m.conversation_id = c.id
            AND m.direction = 'inbound'
            AND m.provider_occurred_at IS NOT NULL
          ORDER BY m.provider_occurred_at DESC
          LIMIT 1
        ) AS last_inbound_at
      FROM crm.conversations c
      WHERE c.organization_id = ${org.id}
        AND c.id = ${chatId};
    `;

    if (!conv) return jsonError(c, "NOT_FOUND", 404);

    const now = clock ? clock.now() : new Date();
    const policy = evaluateSendPolicy({
      channel: conv.channel,
      senderType: "human",
      hasGuardVerification: true,
      lastInboundAt: conv.last_inbound_at,
      now,
      isBaileysChannel: Boolean(conv.wa_session_id)
    });

    return jsonSuccess(c, {
      provider: conv.channel,
      canSendText: policy.canSendText,
      canSendTemplate: policy.canSendTemplate,
      windowExpiresAt: policy.windowExpiresAt,
      reasonCode: policy.reasonCode
    });
  });

  // POST /api/wa/chats/:chatId/messages (STAFF / OWNER)
  router.post("/:chatId/messages", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    const chatId = c.req.param("chatId");
    if (!isUuid(chatId)) return jsonError(c, "INVALID_ID", 400);

    const idempotencyKey = c.req.header("Idempotency-Key") || c.req.header("idempotency-key");
    if (!idempotencyKey) {
      return jsonError(c, "IDEMPOTENCY_KEY_REQUIRED", 400);
    }

    const body = await c.req.json().catch(() => ({}));
    if (!body.text && !body.templateId) {
      return jsonError(c, "TEXT_OR_TEMPLATE_REQUIRED", 400);
    }

    try {
      const result = await dispatchOutboundMessageUseCase(extendedDeps, {
        organizationId: org.id,
        conversationId: chatId,
        actorUserId: member?.user_id || "system",
        senderType: "human",
        text: body.text,
        templateId: body.templateId,
        idempotencyKey
      });

      return jsonSuccess(c, result, 202);
    } catch (err) {
      const error = /** @type {any} */ (err);
      return jsonError(c, error.code || error.message, error.statusCode || 422);
    }
  });

  return router;
}

/**
 * Creates External Integration Bearer Authenticated Router.
 * Mounted at /api/wa-integrations.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {Record<string, import('../../../application/ports/channel.port.js').ChannelPort>} deps.channelAdapters
 * @returns {Hono}
 */
export function createWaIntegrationRoutes(deps) {
  const router = new Hono();
  const dispatchRepo = { enqueueGatewayTask, completeGatewayTask, failGatewayTask };
  const extendedDeps = { ...deps, dispatchRepo };
  const { sql } = deps;

  // Bearer Token Middleware for /api/wa-integrations/*
  router.use("*", async (c, next) => {
    const authHeader = c.req.header("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonError(c, "UNAUTHORIZED", 401);
    }

    const token = authHeader.slice(7).trim();
    const keyInfo = await authenticateApiKey(sql, { token });
    if (!keyInfo) {
      return jsonError(c, "INVALID_OR_REVOKED_API_KEY", 401);
    }

    /** @type {any} */ (c).set("apiKeyInfo", keyInfo);
    /** @type {any} */ (c).set("organization", { id: keyInfo.organizationId });
    await next();
  });

  // GET /api/wa-integrations/:sessionId/chats/:chatId/messages
  router.get("/:sessionId/chats/:chatId/messages", async (c) => {
    const keyInfo = /** @type {any} */ (c).get("apiKeyInfo");
    const sessionId = c.req.param("sessionId");
    const chatId = c.req.param("chatId");

    if (keyInfo.sessionId !== sessionId) {
      return jsonError(c, "FORBIDDEN_SESSION_MISMATCH", 403);
    }
    if (keyInfo.scope === "chat" && keyInfo.chatRef !== chatId) {
      return jsonError(c, "FORBIDDEN_CHAT_MISMATCH", 403);
    }

    const messages = await sql`
      SELECT id, channel, direction, body, status, created_at
      FROM crm.messages
      WHERE organization_id = ${keyInfo.organizationId}
        AND conversation_id = ${chatId}
      ORDER BY created_at DESC
      LIMIT 50;
    `;

    return jsonSuccess(c, { items: messages });
  });

  // POST /api/wa-integrations/:sessionId/chats/:chatId/messages
  router.post("/:sessionId/chats/:chatId/messages", async (c) => {
    const keyInfo = /** @type {any} */ (c).get("apiKeyInfo");
    const sessionId = c.req.param("sessionId");
    const chatId = c.req.param("chatId");

    if (keyInfo.sessionId !== sessionId) {
      return jsonError(c, "FORBIDDEN_SESSION_MISMATCH", 403);
    }
    if (keyInfo.scope === "chat" && keyInfo.chatRef !== chatId) {
      return jsonError(c, "FORBIDDEN_CHAT_MISMATCH", 403);
    }
    if (!keyInfo.permissions?.includes("send")) {
      return jsonError(c, "FORBIDDEN_INSUFFICIENT_PERMISSIONS", 403);
    }

    const idempotencyKey = c.req.header("Idempotency-Key") || `int_${crypto.randomUUID()}`;
    const body = await c.req.json().catch(() => ({}));

    try {
      const result = await dispatchOutboundMessageUseCase(extendedDeps, {
        organizationId: keyInfo.organizationId,
        conversationId: chatId,
        actorUserId: "api_key",
        senderType: "automation",
        text: body.text,
        templateId: body.templateId,
        idempotencyKey
      });

      return jsonSuccess(c, result, 202);
    } catch (err) {
      const error = /** @type {any} */ (err);
      return jsonError(c, error.code || error.message, error.statusCode || 422);
    }
  });

  return router;
}
