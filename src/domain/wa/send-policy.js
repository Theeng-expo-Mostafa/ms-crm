// src/domain/wa/send-policy.js
// Pure domain policies for messaging eligibility, 24-hour Customer Service Window, and rate limiting
// Clean Architecture & DDIA:
// - Zero external dependencies (no DB, no Hono, no Baileys, no node:crypto, no direct clock calls)
// - Time is passed explicitly as a parameter to keep functions purely deterministic and testable
// - Strict 24h Customer Service Window (CSW) enforcement for Meta messaging channels
// - Mandatory Deterministic Guard validation for Agent and Automation outbound messages

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

export const SUPPORTED_CHANNELS = Object.freeze(["whatsapp", "instagram", "messenger", "tiktok"]);

/**
 * Checks whether a channel is supported by the gateway.
 * @param {string} channel
 * @returns {boolean}
 */
export function isChannelSupported(channel) {
  return SUPPORTED_CHANNELS.includes(channel);
}

/**
 * Evaluates the 24-hour Customer Service Window (CSW) for Meta channels.
 *
 * @param {Object} params
 * @param {Date | number | null | undefined} params.lastInboundAt
 * @param {Date | number} params.now Current reference time passed in
 * @returns {{ inWindow: boolean, windowExpiresAt: Date | null, reasonCode?: string }}
 */
export function checkCustomerServiceWindow({ lastInboundAt, now }) {
  if (!lastInboundAt) {
    return {
      inWindow: false,
      windowExpiresAt: null,
      reasonCode: "NO_INBOUND_MESSAGE"
    };
  }

  const lastInboundMs = lastInboundAt instanceof Date ? lastInboundAt.getTime() : Number(lastInboundAt);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);

  if (isNaN(lastInboundMs) || isNaN(nowMs)) {
    return {
      inWindow: false,
      windowExpiresAt: null,
      reasonCode: "INVALID_TIMESTAMP"
    };
  }

  const expiresMs = lastInboundMs + CUSTOMER_SERVICE_WINDOW_MS;
  const inWindow = nowMs <= expiresMs;

  return {
    inWindow,
    windowExpiresAt: new Date(expiresMs),
    reasonCode: inWindow ? undefined : "WINDOW_EXPIRED"
  };
}

/**
 * Validates template approval status.
 *
 * @param {Object} template
 * @param {string} [template.provider_state]
 * @param {string} [template.status]
 * @returns {{ approved: boolean, reasonCode?: string }}
 */
export function checkTemplateStatus(template) {
  if (!template) {
    return { approved: false, reasonCode: "TEMPLATE_NOT_FOUND" };
  }

  const state = (template.provider_state || template.status || "").toLowerCase();
  if (state !== "approved") {
    return { approved: false, reasonCode: "TEMPLATE_NOT_APPROVED" };
  }

  return { approved: true };
}

/**
 * Validates rate limit backoff respecting provider Retry-After header.
 *
 * @param {Object} params
 * @param {Date | number | null | undefined} params.retryAfter
 * @param {Date | number} params.now
 * @returns {{ allowed: boolean, remainingMs: number }}
 */
export function checkRateLimitBackoff({ retryAfter, now }) {
  if (!retryAfter) {
    return { allowed: true, remainingMs: 0 };
  }

  const retryMs = retryAfter instanceof Date ? retryAfter.getTime() : Number(retryAfter);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);

  if (nowMs < retryMs) {
    return {
      allowed: false,
      remainingMs: Math.max(0, retryMs - nowMs)
    };
  }

  return { allowed: true, remainingMs: 0 };
}

/**
 * Comprehensive outbound message policy checker.
 *
 * @param {Object} params
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {'human' | 'agent' | 'automation'} params.senderType
 * @param {string} [params.text] Plaintext message body
 * @param {Object} [params.template] Pre-approved template entity
 * @param {boolean} [params.hasGuardVerification] Deterministic guard pass flag
 * @param {Date | number | null | undefined} [params.lastInboundAt]
 * @param {Date | number | null | undefined} [params.retryAfter]
 * @param {Date | number} params.now
 * @param {boolean} [params.isBaileysChannel]
 * @param {Object} [params.baileysSession]
 * @param {boolean} [params.baileysSession.risk_acknowledged]
 * @param {boolean} [params.baileysSession.send_pacing]
 * @param {boolean} [params.baileysSession.simulate_typing]
 * @returns {{
 *   canSend: boolean,
 *   canSendText: boolean,
 *   canSendTemplate: boolean,
 *   windowExpiresAt: Date | null,
 *   reasonCode?: string
 * }}
 */
export function evaluateSendPolicy({
  channel,
  senderType,
  text,
  template,
  hasGuardVerification,
  lastInboundAt,
  retryAfter,
  now,
  isBaileysChannel = false,
  baileysSession
}) {
  if (!isChannelSupported(channel)) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: null,
      reasonCode: "UNSUPPORTED_CHANNEL"
    };
  }

  // 1. Check rate limit backoff (Retry-After)
  const rateLimit = checkRateLimitBackoff({ retryAfter, now });
  if (!rateLimit.allowed) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: null,
      reasonCode: "RATE_LIMITED"
    };
  }

  // 2. Deterministic Guard check: AI agents and automations MUST pass the guard
  if ((senderType === "agent" || senderType === "automation") && hasGuardVerification !== true) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: null,
      reasonCode: "GUARD_VERIFICATION_REQUIRED"
    };
  }

  // 3. Message content validation
  const hasText = typeof text === "string" && text.trim().length > 0;
  if (hasText && text.length > 65536) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: null,
      reasonCode: "MESSAGE_TOO_LARGE"
    };
  }

  // 4. Baileys specific policy checks
  if (isBaileysChannel) {
    if (!baileysSession || baileysSession.risk_acknowledged !== true) {
      return {
        canSend: false,
        canSendText: false,
        canSendTemplate: false,
        windowExpiresAt: null,
        reasonCode: "BAILEYS_RISK_NOT_ACKNOWLEDGED"
      };
    }

    if (baileysSession.send_pacing !== true || baileysSession.simulate_typing !== true) {
      return {
        canSend: false,
        canSendText: false,
        canSendTemplate: false,
        windowExpiresAt: null,
        reasonCode: "BAILEYS_PACING_REQUIRED"
      };
    }

    return {
      canSend: hasText,
      canSendText: true,
      canSendTemplate: false,
      windowExpiresAt: null
    };
  }

  // 5. Official Meta Cloud channels (WhatsApp, Instagram, Messenger) Customer Service Window
  const csw = checkCustomerServiceWindow({ lastInboundAt, now });

  if (csw.inWindow) {
    // Within 24 hours: freeform text or templates are both allowed
    return {
      canSend: Boolean(hasText || template),
      canSendText: true,
      canSendTemplate: Boolean(template ? checkTemplateStatus(template).approved : true),
      windowExpiresAt: csw.windowExpiresAt
    };
  }

  // Outside 24 hours: Freeform text is STRICTLY FORBIDDEN
  if (hasText && !template) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: true,
      windowExpiresAt: csw.windowExpiresAt,
      reasonCode: "OUTSIDE_CUSTOMER_SERVICE_WINDOW"
    };
  }

  // Outside 24 hours: Only approved templates allowed
  if (!template) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: csw.windowExpiresAt,
      reasonCode: "OUTSIDE_CUSTOMER_SERVICE_WINDOW"
    };
  }

  const tplCheck = checkTemplateStatus(template);
  if (!tplCheck.approved) {
    return {
      canSend: false,
      canSendText: false,
      canSendTemplate: false,
      windowExpiresAt: csw.windowExpiresAt,
      reasonCode: tplCheck.reasonCode
    };
  }

  return {
    canSend: true,
    canSendText: false,
    canSendTemplate: true,
    windowExpiresAt: csw.windowExpiresAt
  };
}
