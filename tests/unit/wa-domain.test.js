// tests/unit/wa-domain.test.js
// Unit tests for WhatsApp pure domain invariants: session state transitions, Baileys risk gating, and send policy
// Clean Architecture & DDIA:
// - Deterministic execution with fixed timestamps (zero flaky Date.now() dependencies)
// - Verifies SC-001 (Baileys OWNER risk gate), SC-003 (24h CSW & Deterministic Guard)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SESSION_STATES,
  isValidStateTransition,
  validateBaileysActivation,
  validateBaileysRestore,
  applySessionStateTransition,
  incrementSessionGeneration
} from "../../src/domain/wa/session-state.js";
import {
  checkCustomerServiceWindow,
  checkTemplateStatus,
  checkRateLimitBackoff,
  evaluateSendPolicy,
  isChannelSupported
} from "../../src/domain/wa/send-policy.js";

test("T003 [Domain]: Session State Machine & Generation Fencing", () => {
  // 1. Valid transitions
  assert.equal(isValidStateTransition("offline", "pairing"), true);
  assert.equal(isValidStateTransition("pairing", "online"), true);
  assert.equal(isValidStateTransition("online", "offline"), true);
  assert.equal(isValidStateTransition("online", "error"), true);
  assert.equal(isValidStateTransition("error", "pairing"), true);
  assert.equal(isValidStateTransition("error", "offline"), true);

  // 2. Invalid transitions
  assert.equal(isValidStateTransition("online", "pairing"), false);

  // 3. Generation fencing: stale generation rejected
  const session = { status: SESSION_STATES.ONLINE, generation: 3 };
  const staleEvent = { targetStatus: SESSION_STATES.OFFLINE, generation: 2 };
  const staleResult = applySessionStateTransition(session, staleEvent);
  assert.equal(staleResult.error, "STALE_GENERATION");
  assert.equal(staleResult.nextStatus, SESSION_STATES.ONLINE);

  // 4. Generation matching transition accepted
  const validEvent = { targetStatus: SESSION_STATES.OFFLINE, generation: 3 };
  const validResult = applySessionStateTransition(session, validEvent);
  assert.equal(validResult.error, undefined);
  assert.equal(validResult.nextStatus, SESSION_STATES.OFFLINE);
  assert.equal(validResult.nextGeneration, 3);

  // 5. Generation incrementing helper
  assert.equal(incrementSessionGeneration(0), 1);
  assert.equal(incrementSessionGeneration(5), 6);
});

test("T003 [Domain]: Baileys Activation & Restore Safety Constraints (SC-001)", () => {
  const validActivationParams = {
    userRole: "OWNER",
    riskAcknowledged: true,
    sendPacing: true,
    simulateTyping: true,
    hasProxyEnvelope: true
  };

  // Full compliance passes
  assert.deepEqual(validateBaileysActivation(validActivationParams), { allowed: true });

  // Rejection when role is not OWNER
  assert.deepEqual(
    validateBaileysActivation({ ...validActivationParams, userRole: "STAFF" }),
    { allowed: false, reason: "BAILEYS_OWNER_ROLE_REQUIRED" }
  );

  // Rejection when risk is not acknowledged
  assert.deepEqual(
    validateBaileysActivation({ ...validActivationParams, riskAcknowledged: false }),
    { allowed: false, reason: "BAILEYS_RISK_ACKNOWLEDGEMENT_REQUIRED" }
  );

  // Rejection when pacing is missing
  assert.deepEqual(
    validateBaileysActivation({ ...validActivationParams, sendPacing: false }),
    { allowed: false, reason: "BAILEYS_SEND_PACING_REQUIRED" }
  );

  // Rejection when simulate typing is missing
  assert.deepEqual(
    validateBaileysActivation({ ...validActivationParams, simulateTyping: false }),
    { allowed: false, reason: "BAILEYS_SIMULATE_TYPING_REQUIRED" }
  );

  // Rejection when proxy envelope is missing
  assert.deepEqual(
    validateBaileysActivation({ ...validActivationParams, hasProxyEnvelope: false }),
    { allowed: false, reason: "BAILEYS_ENCRYPTED_PROXY_REQUIRED" }
  );

  // Restore checks
  const validRestoreParams = {
    restoreAllowed: true,
    riskAcknowledged: true,
    hasAuthState: true,
    sendPacing: true,
    simulateTyping: true,
    hasProxyEnvelope: true
  };

  assert.deepEqual(validateBaileysRestore(validRestoreParams), { allowed: true });

  assert.deepEqual(
    validateBaileysRestore({ ...validRestoreParams, restoreAllowed: false }),
    { allowed: false, reason: "RESTORE_NOT_PERMITTED" }
  );

  assert.deepEqual(
    validateBaileysRestore({ ...validRestoreParams, hasAuthState: false }),
    { allowed: false, reason: "MISSING_AUTH_STATE" }
  );
});

test("T004 [Domain]: 24-Hour Customer Service Window (CSW) with Fixed Timestamps (SC-003)", () => {
  const fixedNow = new Date("2026-11-22T12:00:00.000Z");

  // Inbound 2 hours ago (within 24h window)
  const recentInbound = new Date("2026-11-22T10:00:00.000Z");
  const inWindowRes = checkCustomerServiceWindow({ lastInboundAt: recentInbound, now: fixedNow });
  assert.equal(inWindowRes.inWindow, true);
  assert.equal(inWindowRes.windowExpiresAt?.toISOString(), "2026-11-23T10:00:00.000Z");

  // Inbound 26 hours ago (outside 24h window)
  const expiredInbound = new Date("2026-11-21T10:00:00.000Z");
  const expiredRes = checkCustomerServiceWindow({ lastInboundAt: expiredInbound, now: fixedNow });
  assert.equal(expiredRes.inWindow, false);
  assert.equal(expiredRes.reasonCode, "WINDOW_EXPIRED");

  // No inbound message recorded
  const noInboundRes = checkCustomerServiceWindow({ lastInboundAt: null, now: fixedNow });
  assert.equal(noInboundRes.inWindow, false);
  assert.equal(noInboundRes.reasonCode, "NO_INBOUND_MESSAGE");
});

test("T004 [Domain]: Send Policy Evaluation (CSW, Templates, and Deterministic Guard)", () => {
  const fixedNow = new Date("2026-11-22T12:00:00.000Z");
  const recentInbound = new Date("2026-11-22T10:00:00.000Z");
  const expiredInbound = new Date("2026-11-21T10:00:00.000Z");

  const approvedTemplate = { id: "t1", status: "approved" };
  const pendingTemplate = { id: "t2", status: "pending" };

  // 1. Channel unsupported
  const unsupp = evaluateSendPolicy({
    channel: /** @type {any} */ ("unsupported_ch"),
    senderType: "human",
    text: "Hello",
    now: fixedNow
  });
  assert.equal(unsupp.canSend, false);
  assert.equal(unsupp.reasonCode, "UNSUPPORTED_CHANNEL");

  // 2. Within CSW: freeform text allowed
  const withinCsw = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    text: "Hello, customer!",
    lastInboundAt: recentInbound,
    now: fixedNow
  });
  assert.equal(withinCsw.canSend, true);
  assert.equal(withinCsw.canSendText, true);

  // 3. Outside CSW: freeform text strictly forbidden
  const outsideCswText = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    text: "Hello, customer!",
    lastInboundAt: expiredInbound,
    now: fixedNow
  });
  assert.equal(outsideCswText.canSend, false);
  assert.equal(outsideCswText.canSendText, false);
  assert.equal(outsideCswText.reasonCode, "OUTSIDE_CUSTOMER_SERVICE_WINDOW");

  // 4. Outside CSW: approved template allowed
  const outsideCswTpl = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    template: approvedTemplate,
    lastInboundAt: expiredInbound,
    now: fixedNow
  });
  assert.equal(outsideCswTpl.canSend, true);
  assert.equal(outsideCswTpl.canSendTemplate, true);

  // 5. Outside CSW: pending template rejected
  const outsideCswPendingTpl = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    template: pendingTemplate,
    lastInboundAt: expiredInbound,
    now: fixedNow
  });
  assert.equal(outsideCswPendingTpl.canSend, false);
  assert.equal(outsideCswPendingTpl.reasonCode, "TEMPLATE_NOT_APPROVED");

  // 6. Deterministic Guard: Agent without guard verification rejected
  const agentNoGuard = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "agent",
    text: "Automated agent response",
    hasGuardVerification: false,
    lastInboundAt: recentInbound,
    now: fixedNow
  });
  assert.equal(agentNoGuard.canSend, false);
  assert.equal(agentNoGuard.reasonCode, "GUARD_VERIFICATION_REQUIRED");

  // 7. Deterministic Guard: Agent with guard verification allowed
  const agentWithGuard = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "agent",
    text: "Automated agent response",
    hasGuardVerification: true,
    lastInboundAt: recentInbound,
    now: fixedNow
  });
  assert.equal(agentWithGuard.canSend, true);

  // 8. Rate limit backoff (Retry-After)
  const rateLimited = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    text: "Hello",
    lastInboundAt: recentInbound,
    retryAfter: new Date("2026-11-22T12:05:00.000Z"), // 5 min in future
    now: fixedNow
  });
  assert.equal(rateLimited.canSend, false);
  assert.equal(rateLimited.reasonCode, "RATE_LIMITED");

  // 9. Baileys channel policy
  const baileysOk = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    text: "Hello from Baileys",
    isBaileysChannel: true,
    baileysSession: {
      risk_acknowledged: true,
      send_pacing: true,
      simulate_typing: true
    },
    now: fixedNow
  });
  assert.equal(baileysOk.canSend, true);
  assert.equal(baileysOk.canSendText, true);

  const baileysUnacknowledged = evaluateSendPolicy({
    channel: "whatsapp",
    senderType: "human",
    text: "Hello from Baileys",
    isBaileysChannel: true,
    baileysSession: {
      risk_acknowledged: false,
      send_pacing: true,
      simulate_typing: true
    },
    now: fixedNow
  });
  assert.equal(baileysUnacknowledged.canSend, false);
  assert.equal(baileysUnacknowledged.reasonCode, "BAILEYS_RISK_NOT_ACKNOWLEDGED");
});
