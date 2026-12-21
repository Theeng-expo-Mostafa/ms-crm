// src/infrastructure/http/routes/wa-ingress.js
// Multichannel Provider Webhook Ingress HTTP Routes
// Endpoints: GET/POST /hooks/providers/:provider/:routeId
// DDIA: Raw byte signature verification, 256 KiB size limit, durable 200 ACK only after transactional insert.

import { Hono } from "hono";
import { handleWebhookIngressUseCase } from "../../../application/use-cases/wa-ingress.js";
import { resolveCredentialByRouteId, findOrCreateConversationByProviderRef, deriveExternalMessageId } from "../../db/repositories/wa-ingress.js";
import { insertMessageTx, acknowledgeMessageAtomic } from "../../db/repositories/inbox.js";

/**
 * Creates Provider Webhooks Router.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {Record<string, import('../../../application/ports/channel.port.js').ChannelPort>} deps.channelAdapters
 * @param {(orgId: string, eventName: string, data: any) => void} [deps.publishEvent]
 * @returns {Hono}
 */
export function createWaIngressRoutes(deps) {
  const router = new Hono();
  const ingressRepo = {
    resolveCredentialByRouteId,
    findOrCreateConversationByProviderRef,
    deriveExternalMessageId,
    insertMessageTx,
    acknowledgeMessageAtomic
  };
  const extendedDeps = { ...deps, ingressRepo };

  // GET /hooks/providers/:provider/:routeId (Meta Challenge Verification)
  router.get("/:provider/:routeId", async (c) => {
    const provider = c.req.param("provider");
    const query = c.req.query();

    // Meta challenge verification
    const mode = query["hub.mode"];
    const challenge = query["hub.challenge"];

    if (mode === "subscribe" && challenge) {
      return c.text(challenge, 200);
    }

    return c.text("Invalid verification challenge", 400);
  });

  // POST /hooks/providers/:provider/:routeId (Webhook Event Ingestion)
  router.post("/:provider/:routeId", async (c) => {
    const provider = c.req.param("provider");
    const routeId = c.req.param("routeId");

    // 1. Enforce 256 KiB max payload constraint
    const contentLength = parseInt(c.req.header("content-length") || "0", 10);
    if (contentLength > 256 * 1024) {
      return c.json({ error: { code: "PAYLOAD_TOO_LARGE" } }, 413);
    }

    // 2. Read raw body as text/buffer
    let rawBody = "";
    /** @type {any} */
    let parsedBody = null;
    try {
      rawBody = await c.req.text();
      parsedBody = JSON.parse(rawBody);
    } catch {
      return c.json({ error: { code: "INVALID_JSON" } }, 400);
    }

    // 3. Process ingress use case
    try {
      const result = await handleWebhookIngressUseCase(extendedDeps, {
        provider,
        routeId,
        rawBody,
        headers: c.req.header(),
        parsedBody
      });

      return c.json({ status: "ok", ...result }, 200);
    } catch (err) {
      const error = /** @type {any} */ (err);
      const status = error.statusCode || 500;
      return c.json({ error: { code: error.message } }, status >= 500 ? 503 : status);
    }
  });

  return router;
}
