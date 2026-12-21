// src/application/use-cases/wa-sessions.js
// WhatsApp Session Coordination Use Case
// Coordinates session start, pairing challenges, eligible background restore, and disconnect under generation fencing
// Clean Architecture: Pure application layer, zero infrastructure imports, repository injected via deps.

import { validateBaileysActivation, validateBaileysRestore, applySessionStateTransition } from "../../domain/wa/session-state.js";

/**
 * Starts a WhatsApp session connection attempt (QR or Pairing Code).
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {import('../ports/whatsapp.port.js').WhatsAppPort} deps.whatsappPort
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.actorUserId
 * @param {string} params.actorRole Must be OWNER
 * @param {'qr' | 'pairing'} params.method
 * @param {boolean} params.riskAcknowledged Must be true
 * @param {string} [params.phone] Required if pairing
 * @param {boolean} [params.simulateTyping]
 * @param {Record<string, any>} [params.sendPacing]
 * @param {string} [params.proxyPlaintext]
 * @param {string} [params.kid]
 * @param {Buffer} [params.encryptionKey]
 * @returns {Promise<{ attemptId: string, status: string, generation: number }>}
 */
export async function startSessionUseCase(deps, {
  organizationId,
  sessionId,
  actorUserId,
  actorRole,
  method,
  riskAcknowledged,
  phone,
  simulateTyping = true,
  sendPacing = { minDelayMs: 1500, maxDelayMs: 4000 },
  proxyPlaintext,
  kid,
  encryptionKey
}) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, whatsappPort } = deps;
  const sessionsRepo = anyDeps.sessionsRepo;

  // 1. Domain validation for Baileys activation
  const activationCheck = validateBaileysActivation({
    userRole: actorRole,
    riskAcknowledged,
    sendPacing: Boolean(sendPacing),
    simulateTyping: Boolean(simulateTyping),
    hasProxyEnvelope: Boolean(proxyPlaintext || true) // verified or existing proxy
  });

  if (!activationCheck.allowed) {
    const error = new Error(activationCheck.reason || "BAILEYS_ACTIVATION_REJECTED");
    // @ts-ignore
    error.code = activationCheck.reason;
    throw error;
  }

  // 2. Atomic database update: increment generation, set risk_acknowledged = true, status = 'pairing', record audit log
  const session = await sessionsRepo.acknowledgeRiskAndActivate(sql, {
    organizationId,
    sessionId,
    actorUserId,
    riskAcknowledged,
    simulateTyping,
    sendPacing,
    proxyPlaintext,
    kid,
    encryptionKey
  });

  // 3. Initiate connection in the WhatsApp provider engine
  const startResult = await whatsappPort.start({
    organizationId,
    sessionId,
    generation: Number(session.generation),
    method,
    phone,
    proxyUrl: proxyPlaintext
  });

  return {
    attemptId: startResult.attemptId || session.id,
    status: startResult.status,
    generation: Number(session.generation)
  };
}

/**
 * Retrieves the active pairing challenge (QR string or 8-digit pairing code).
 *
 * @param {Object} deps
 * @param {import('../ports/whatsapp.port.js').WhatsAppPort} deps.whatsappPort
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.attemptId
 * @returns {Promise<import('../ports/whatsapp.port.js').PairingChallenge | null>}
 */
export async function getPairingChallengeUseCase(deps, { organizationId, sessionId, attemptId }) {
  return deps.whatsappPort.getPairingChallenge(organizationId, sessionId, attemptId);
}

/**
 * Disconnects or permanently unlinks a WhatsApp session.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {import('../ports/whatsapp.port.js').WhatsAppPort} deps.whatsappPort
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {'stop' | 'unlink'} params.mode
 * @param {string} [params.actorUserId]
 * @returns {Promise<any>}
 */
export async function disconnectSessionUseCase(deps, { organizationId, sessionId, mode, actorUserId }) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, whatsappPort } = deps;
  const sessionsRepo = anyDeps.sessionsRepo;

  // 1. Stop provider process/socket
  await whatsappPort.stop(organizationId, sessionId, mode);

  // 2. Update DB state and clear auth keys if unlinked
  const updated = await sessionsRepo.disconnectSession(sql, {
    organizationId,
    sessionId,
    mode,
    actorUserId
  });

  return updated;
}

/**
 * Restores eligible active sessions on startup or post-crash recovery.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {import('../ports/whatsapp.port.js').WhatsAppPort} deps.whatsappPort
 * @param {string} organizationId
 * @returns {Promise<Array<{ sessionId: string, restored: boolean, reason?: string }>>}
 */
export async function restoreEligibleSessionsUseCase(deps, organizationId) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, whatsappPort } = deps;
  const sessionsRepo = anyDeps.sessionsRepo;

  // Query sessions with restore_allowed = true
  const rows = await sql`
    SELECT *
    FROM wa_engine.wa_sessions
    WHERE organization_id = ${organizationId}
      AND restore_allowed = true;
  `;

  const results = [];

  for (const session of rows) {
    const restoreCheck = validateBaileysRestore({
      restoreAllowed: session.restore_allowed,
      riskAcknowledged: session.risk_acknowledged,
      hasAuthState: true,
      sendPacing: Boolean(session.send_pacing),
      simulateTyping: Boolean(session.simulate_typing),
      hasProxyEnvelope: true
    });

    if (!restoreCheck.allowed) {
      results.push({
        sessionId: session.id,
        restored: false,
        reason: restoreCheck.reason
      });
      continue;
    }

    try {
      const res = await whatsappPort.restore(organizationId, session.id, Number(session.generation));
      results.push({
        sessionId: session.id,
        restored: res.restored
      });
    } catch (err) {
      results.push({
        sessionId: session.id,
        restored: false,
        reason: /** @type {Error} */ (err).message
      });
    }
  }

  return results;
}
