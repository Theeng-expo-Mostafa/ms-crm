// src/domain/wa/session-state.js
// Pure domain entity logic for WhatsApp Baileys and provider session state transitions
// Clean Architecture & DDIA:
// - Zero external dependencies (no DB, no Hono, no Baileys, no node:crypto, no Date.now())
// - Strict state machine: offline -> pairing -> online -> error
// - Monotonic generation checks to prevent stale worker concurrency and split-brain
// - Explicit Baileys safety guard: OWNER role + risk_acknowledged === true + controls

/**
 * Valid session lifecycle states.
 * @typedef {'offline' | 'pairing' | 'online' | 'error'} SessionState
 */

export const SESSION_STATES = Object.freeze({
  OFFLINE: "offline",
  PAIRING: "pairing",
  ONLINE: "online",
  ERROR: "error"
});

/**
 * Valid state transition matrix.
 * @type {Record<string, ReadonlyArray<string>>}
 */
const ALLOWED_TRANSITIONS = Object.freeze({
  offline: Object.freeze(["pairing", "online", "error"]),
  pairing: Object.freeze(["online", "offline", "error"]),
  online: Object.freeze(["offline", "error"]),
  error: Object.freeze(["offline", "pairing"])
});

/**
 * Checks whether a state transition is logically permitted.
 *
 * @param {SessionState} from
 * @param {SessionState} to
 * @returns {boolean}
 */
export function isValidStateTransition(from, to) {
  if (from === to) return true; // Idempotent no-op
  const allowed = ALLOWED_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
}

/**
 * Validates whether a Baileys session can be activated in development or production.
 * Strict rules:
 * 1. Actor role MUST be OWNER.
 * 2. risk_acknowledged MUST be true.
 * 3. send_pacing MUST be enabled.
 * 4. simulate_typing MUST be enabled.
 * 5. proxy_envelope MUST be present (encrypted proxy configured).
 *
 * @param {Object} params
 * @param {string} params.userRole
 * @param {boolean} params.riskAcknowledged
 * @param {boolean} params.sendPacing
 * @param {boolean} params.simulateTyping
 * @param {boolean} params.hasProxyEnvelope
 * @returns {{ allowed: boolean, reason?: string }}
 */
export function validateBaileysActivation({
  userRole,
  riskAcknowledged,
  sendPacing,
  simulateTyping,
  hasProxyEnvelope
}) {
  if (userRole !== "OWNER") {
    return {
      allowed: false,
      reason: "BAILEYS_OWNER_ROLE_REQUIRED"
    };
  }

  if (riskAcknowledged !== true) {
    return {
      allowed: false,
      reason: "BAILEYS_RISK_ACKNOWLEDGEMENT_REQUIRED"
    };
  }

  if (sendPacing !== true) {
    return {
      allowed: false,
      reason: "BAILEYS_SEND_PACING_REQUIRED"
    };
  }

  if (simulateTyping !== true) {
    return {
      allowed: false,
      reason: "BAILEYS_SIMULATE_TYPING_REQUIRED"
    };
  }

  if (hasProxyEnvelope !== true) {
    return {
      allowed: false,
      reason: "BAILEYS_ENCRYPTED_PROXY_REQUIRED"
    };
  }

  return { allowed: true };
}

/**
 * Validates whether an existing Baileys session can be restored on startup or reconnection.
 *
 * @param {Object} params
 * @param {boolean} params.restoreAllowed
 * @param {boolean} params.riskAcknowledged
 * @param {boolean} params.hasAuthState
 * @param {boolean} params.sendPacing
 * @param {boolean} params.simulateTyping
 * @param {boolean} params.hasProxyEnvelope
 * @returns {{ allowed: boolean, reason?: string }}
 */
export function validateBaileysRestore({
  restoreAllowed,
  riskAcknowledged,
  hasAuthState,
  sendPacing,
  simulateTyping,
  hasProxyEnvelope
}) {
  if (restoreAllowed !== true) {
    return {
      allowed: false,
      reason: "RESTORE_NOT_PERMITTED"
    };
  }

  if (riskAcknowledged !== true) {
    return {
      allowed: false,
      reason: "BAILEYS_RISK_NOT_ACKNOWLEDGED"
    };
  }

  if (hasAuthState !== true) {
    return {
      allowed: false,
      reason: "MISSING_AUTH_STATE"
    };
  }

  if (sendPacing !== true || simulateTyping !== true || hasProxyEnvelope !== true) {
    return {
      allowed: false,
      reason: "INSUFFICIENT_SAFETY_CONTROLS"
    };
  }

  return { allowed: true };
}

/**
 * Applies a session state transition under strict generation fencing.
 *
 * @param {Object} currentSession
 * @param {SessionState} currentSession.status
 * @param {number} currentSession.generation
 * @param {Object} event
 * @param {SessionState} event.targetStatus
 * @param {number} event.generation Event source generation
 * @returns {{ nextStatus: SessionState, nextGeneration: number, error?: string }}
 */
export function applySessionStateTransition(currentSession, event) {
  // 1. Generation check: reject any event originating from an older or obsolete generation
  if (event.generation < currentSession.generation) {
    return {
      nextStatus: currentSession.status,
      nextGeneration: currentSession.generation,
      error: "STALE_GENERATION"
    };
  }

  // 2. Validate state machine transition
  if (!isValidStateTransition(currentSession.status, event.targetStatus)) {
    return {
      nextStatus: currentSession.status,
      nextGeneration: currentSession.generation,
      error: "INVALID_STATE_TRANSITION"
    };
  }

  // 3. Normal transition
  return {
    nextStatus: event.targetStatus,
    nextGeneration: Math.max(currentSession.generation, event.generation)
  };
}

/**
 * Computes next generation counter upon explicit reconnection or stop.
 * @param {number} currentGeneration
 * @returns {number}
 */
export function incrementSessionGeneration(currentGeneration) {
  return (currentGeneration || 0) + 1;
}
