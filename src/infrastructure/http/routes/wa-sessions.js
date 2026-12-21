// src/infrastructure/http/routes/wa-sessions.js
// WhatsApp Session Management HTTP Routes
// Endpoints: GET /api/wa/sessions, POST /api/wa/sessions, PATCH /api/wa/sessions/:id,
// POST /api/wa/sessions/:id/connect (requires OWNER + risk_acknowledged: true),
// GET /api/wa/sessions/:id/pairing, POST /api/wa/sessions/:id/disconnect,
// POST /api/wa/number-check.

import { Hono } from "hono";
import { jsonSuccess, jsonError, isUuid, pagination, page } from "../transport.js";
import { startSessionUseCase, getPairingChallengeUseCase, disconnectSessionUseCase } from "../../../application/use-cases/wa-sessions.js";
import {
  listSessions,
  getSession,
  createSession,
  acknowledgeRiskAndActivate,
  updateSessionState,
  disconnectSession
} from "../../db/repositories/wa-sessions.js";

/**
 * Creates WhatsApp Sessions Router.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {import('../../../application/ports/whatsapp.port.js').WhatsAppPort} deps.whatsappPort
 * @returns {Hono}
 */
export function createWaSessionsRoutes(deps) {
  const router = new Hono();
  const sessionsRepo = { getSession, acknowledgeRiskAndActivate, updateSessionState, disconnectSession, listSessions, createSession };
  const extendedDeps = { ...deps, sessionsRepo };
  const { sql, whatsappPort } = deps;

  // GET /api/wa/sessions (STAFF / OWNER)
  router.get("/", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const status = c.req.query("status");
    const { limit, cursor, scope } = pagination(c);

    const items = await listSessions(sql, {
      organizationId: org.id,
      status,
      limit: limit + 1,
      cursor
    });

    return jsonSuccess(c, page(items, limit, scope));
  });

  // POST /api/wa/sessions (OWNER only)
  router.post("/", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") {
      return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    }

    const body = await c.req.json().catch(() => ({}));
    if (!body.label || typeof body.label !== "string" || !body.label.trim()) {
      return jsonError(c, "LABEL_REQUIRED", 400);
    }

    const session = await createSession(sql, {
      organizationId: org.id,
      label: body.label.trim(),
      proxyPlaintext: body.proxyRef,
      simulateTyping: body.simulateTyping ?? false,
      sendPacing: body.sendPacing ?? {}
    });

    return jsonSuccess(c, session, 201);
  });

  // GET /api/wa/sessions/:id
  router.get("/:id", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);

    const session = await getSession(sql, { organizationId: org.id, sessionId: id });
    if (!session) return jsonError(c, "NOT_FOUND", 404);

    return jsonSuccess(c, session);
  });

  // POST /api/wa/sessions/:id/connect (OWNER only)
  router.post("/:id/connect", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") {
      return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    }

    const sessionId = c.req.param("id");
    if (!isUuid(sessionId)) return jsonError(c, "INVALID_ID", 400);

    const body = await c.req.json().catch(() => ({}));
    const method = body.method;
    if (method !== "qr" && method !== "pairing") {
      return jsonError(c, "INVALID_METHOD", 400);
    }

    if (body.risk_acknowledged !== true) {
      return jsonError(c, "RISK_ACKNOWLEDGEMENT_REQUIRED", 400);
    }

    try {
      const result = await startSessionUseCase(extendedDeps, {
        organizationId: org.id,
        sessionId,
        actorUserId: member.user_id,
        actorRole: member.role,
        method,
        riskAcknowledged: true,
        phone: body.phone,
        simulateTyping: true,
        sendPacing: { minDelayMs: 1500, maxDelayMs: 4000 }
      });

      return jsonSuccess(c, result, 202);
    } catch (err) {
      const error = /** @type {any} */ (err);
      return jsonError(c, error.code || error.message, error.statusCode || 409);
    }
  });

  // GET /api/wa/sessions/:id/pairing (OWNER only)
  router.get("/:id/pairing", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") {
      return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    }

    const sessionId = c.req.param("id");
    const attemptId = c.req.query("attemptId") || "";

    const challenge = await getPairingChallengeUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId,
      attemptId
    });

    if (!challenge) {
      return jsonError(c, "CHALLENGE_EXPIRED_OR_NOT_FOUND", 404);
    }

    return jsonSuccess(c, challenge);
  });

  // POST /api/wa/sessions/:id/disconnect (OWNER only)
  router.post("/:id/disconnect", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") {
      return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    }

    const sessionId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const mode = body.mode === "unlink" ? "unlink" : "stop";

    const updated = await disconnectSessionUseCase(extendedDeps, {
      organizationId: org.id,
      sessionId,
      mode,
      actorUserId: member.user_id
    });

    return jsonSuccess(c, updated);
  });

  // POST /api/wa/number-check (OWNER only)
  router.post("/number-check", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const member = /** @type {any} */ (c).get("member");
    if (member?.role !== "OWNER") {
      return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    }

    const body = await c.req.json().catch(() => ({}));
    if (!body.sessionId || !body.phone) {
      return jsonError(c, "SESSION_AND_PHONE_REQUIRED", 400);
    }

    const result = await whatsappPort.numberCheck(org.id, body.sessionId, body.phone);
    return jsonSuccess(c, result);
  });

  return router;
}
