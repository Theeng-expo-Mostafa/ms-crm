// src/infrastructure/http/routes/wa-admin.js
// WhatsApp Gateway Admin HTTP Routes
// Covers Dashboard, API Keys, Webhooks & Deliveries, Templates, Infrastructure, Add-ons, and Audit Logs.

import { Hono } from "hono";
import { jsonSuccess, jsonError, isUuid, pagination, page } from "../transport.js";
import {
  createApiKeyUseCase,
  listApiKeysUseCase,
  revokeApiKeyUseCase,
  createWebhookUseCase,
  listWebhooksUseCase,
  redriveWebhookDeliveryUseCase,
  upsertTemplateUseCase,
  listTemplatesUseCase,
  listAuditLogsUseCase,
  getInfrastructureStatusUseCase
} from "../../../application/use-cases/wa-admin.js";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  createWebhook,
  listWebhooks,
  listWebhookDeliveries,
  recordWebhookDelivery,
  upsertTemplate,
  listTemplates,
  recordAuditLog,
  listAuditLogs
} from "../../db/repositories/wa-admin.js";

/**
 * Creates WhatsApp Gateway Admin Router.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {string} [deps.kid]
 * @param {Buffer} [deps.encryptionKey]
 * @returns {Hono}
 */
export function createWaAdminRoutes(deps) {
  const router = new Hono();
  const { sql } = deps;
  const adminRepo = {
    createApiKey,
    listApiKeys,
    revokeApiKey,
    createWebhook,
    listWebhooks,
    listWebhookDeliveries,
    recordWebhookDelivery,
    upsertTemplate,
    listTemplates,
    recordAuditLog,
    listAuditLogs
  };
  const extendedDeps = { ...deps, adminRepo };

  // GET /api/wa/dashboard (STAFF / OWNER)
  router.get("/dashboard", async (c) => {
    const org = /** @type {any} */ (c).get("organization");

    const [msgCounts] = await sql`
      SELECT 
        COUNT(*) AS total_messages,
        COUNT(*) FILTER (WHERE direction = 'inbound') AS inbound_count,
        COUNT(*) FILTER (WHERE direction = 'outbound') AS outbound_count,
        COUNT(*) FILTER (WHERE status = 'read') AS read_count
      FROM crm.messages
      WHERE organization_id = ${org.id};
    `;

    const [activeSessionsCount] = await sql`
      SELECT COUNT(*) AS count
      FROM wa_engine.wa_sessions
      WHERE organization_id = ${org.id}
        AND status = 'online';
    `;

    return jsonSuccess(c, {
      counts: {
        totalMessages: Number(msgCounts?.total_messages || 0),
        inbound: Number(msgCounts?.inbound_count || 0),
        outbound: Number(msgCounts?.outbound_count || 0),
        read: Number(msgCounts?.read_count || 0),
        activeSessions: Number(activeSessionsCount?.count || 0)
      },
      buckets: [],
      asOf: new Date().toISOString()
    });
  });

  // GET /api/wa/api-keys (OWNER only)
  router.get("/api-keys", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const sessionId = c.req.query("sessionId");
    if (!sessionId) return jsonError(c, "SESSION_ID_REQUIRED", 400);

    const keys = await listApiKeysUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId
    });

    return jsonSuccess(c, { items: keys });
  });

  // POST /api/wa/api-keys (OWNER only)
  router.post("/api-keys", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const body = await c.req.json().catch(() => ({}));
    if (!body.sessionId || !body.scope) {
      return jsonError(c, "SESSION_ID_AND_SCOPE_REQUIRED", 400);
    }

    const result = await createApiKeyUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId: body.sessionId,
      scope: body.scope,
      chatRef: body.chatRef,
      permissions: body.permissions || ["read", "send"],
      expiresAt: body.expiresAt
    });

    return jsonSuccess(c, result, 201);
  });

  // DELETE /api/wa/api-keys/:id (OWNER only)
  router.delete("/api-keys/:id", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const id = c.req.param("id");
    await revokeApiKeyUseCase(extendedDeps, { organizationId: org.id, apiKeyId: id });
    return c.body(null, 204);
  });

  // GET /api/wa/webhooks (OWNER only)
  router.get("/webhooks", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const sessionId = c.req.query("sessionId");
    if (!sessionId) return jsonError(c, "SESSION_ID_REQUIRED", 400);

    const hooks = await listWebhooksUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId
    });

    return jsonSuccess(c, { items: hooks });
  });

  // POST /api/wa/webhooks (OWNER only)
  router.post("/webhooks", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const body = await c.req.json().catch(() => ({}));
    if (!body.sessionId || !body.targetUrl) {
      return jsonError(c, "SESSION_ID_AND_TARGET_URL_REQUIRED", 400);
    }

    try {
      const hook = await createWebhookUseCase(extendedDeps, {
        organizationId: org.id,
        sessionId: body.sessionId,
        targetUrl: body.targetUrl,
        eventTypes: body.eventTypes
      });

      return jsonSuccess(c, hook, 201);
    } catch (err) {
      const error = /** @type {any} */ (err);
      return jsonError(c, error.message, error.statusCode || 400);
    }
  });

  // GET /api/wa/webhooks/:id/deliveries (OWNER only)
  router.get("/webhooks/:id/deliveries", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const webhookId = c.req.param("id");
    const items = await listWebhookDeliveries(sql, { organizationId: org.id, webhookId });
    return jsonSuccess(c, { items });
  });

  // POST /api/wa/webhooks/:id/redrive (OWNER only)
  router.post("/webhooks/:id/redrive", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const webhookId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    if (!body.eventId) return jsonError(c, "EVENT_ID_REQUIRED", 400);

    const result = await redriveWebhookDeliveryUseCase(extendedDeps, {
      organizationId: org.id,
      webhookId,
      eventId: body.eventId
    });

    return jsonSuccess(c, result, 202);
  });

  // GET /api/wa/templates (STAFF / OWNER)
  router.get("/templates", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const locale = c.req.query("locale");
    const providerState = c.req.query("providerState");

    const templates = await listTemplatesUseCase(extendedDeps, {
      organizationId: org.id,
      locale: /** @type {any} */ (locale),
      providerState
    });

    return jsonSuccess(c, { items: templates });
  });

  // POST /api/wa/templates (OWNER only)
  router.post("/templates", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const body = await c.req.json().catch(() => ({}));
    if (!body.name || !body.locale || !body.body) {
      return jsonError(c, "NAME_LOCALE_AND_BODY_REQUIRED", 400);
    }

    const template = await upsertTemplateUseCase(extendedDeps, {
      organizationId: org.id,
      name: body.name,
      locale: body.locale,
      body: body.body,
      providerRef: body.providerRef,
      providerState: body.providerState || "draft"
    });

    return jsonSuccess(c, template, 201);
  });

  // GET /api/wa/infrastructure (OWNER only)
  router.get("/infrastructure", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const status = await getInfrastructureStatusUseCase(extendedDeps, org.id);
    return jsonSuccess(c, status);
  });

  // GET /api/wa/add-ons (OWNER only)
  router.get("/add-ons", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const [orgRow] = await sql`
      SELECT addon_settings FROM crm.organizations WHERE id = ${org.id};
    `;

    return jsonSuccess(c, {
      catalogue: [
        { id: "baileys", name: "WhatsApp Baileys Engine", version: "1.0.0", status: "active" },
        { id: "meta", name: "Meta Cloud API Gateway", version: "v21.0", status: "active" },
        { id: "omnichannel", name: "Instagram & Messenger Bridge", version: "1.0.0", status: "active" }
      ],
      settings: orgRow?.addon_settings || {}
    });
  });

  // PUT /api/wa/add-ons/:id (OWNER only)
  router.put("/add-ons/:id", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const addonId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const [updated] = await sql`
      UPDATE crm.organizations
      SET addon_settings = jsonb_set(
        COALESCE(addon_settings, '{}'::jsonb),
        ARRAY[${addonId}],
        ${sql.json(body)}
      )
      WHERE id = ${org.id}
      RETURNING addon_settings;
    `;

    return jsonSuccess(c, { id: addonId, settings: updated.addon_settings });
  });

  // GET /api/wa/audit-logs (OWNER only)
  router.get("/audit-logs", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);

    const sessionId = c.req.query("sessionId");
    const eventType = c.req.query("eventType");

    const logs = await listAuditLogsUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId,
      eventType
    });

    return jsonSuccess(c, { items: logs });
  });

  return router;
}
