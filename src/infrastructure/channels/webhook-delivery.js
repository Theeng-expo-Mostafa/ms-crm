// src/infrastructure/channels/webhook-delivery.js
// Outbound Webhook Delivery Engine with HMAC-SHA256 Signatures and SSRF Protection
// Complies with Spec 002 Gate G3 contracts: HTTPS enforcement, private network rejection, no redirects, 5s timeout.

import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";

/**
 * Checks whether an IP address or hostname belongs to a private, loopback, or cloud metadata network.
 * Prevents SSRF attacks on internal infrastructure.
 *
 * @param {string} hostname
 * @returns {boolean} True if forbidden/private
 */
export function isForbiddenHost(hostname) {
  const host = hostname.toLowerCase().trim();

  // 1. Loopback and localhost
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".localhost")) {
    return true;
  }

  // 2. Cloud metadata endpoints
  if (host === "169.254.169.254" || host.startsWith("metadata.")) {
    return true;
  }

  // 3. IPv4 Private Subnets
  const ipParts = host.split(".").map(Number);
  if (ipParts.length === 4 && ipParts.every((p) => !isNaN(p) && p >= 0 && p <= 255)) {
    const [b0, b1] = ipParts;
    // 10.0.0.0/8
    if (b0 === 10) return true;
    // 172.16.0.0/12
    if (b0 === 172 && b1 !== undefined && b1 >= 16 && b1 <= 31) return true;
    // 192.168.0.0/16
    if (b0 === 192 && b1 === 168) return true;
    // 127.0.0.0/8
    if (b0 === 127) return true;
    // 0.0.0.0/8
    if (b0 === 0) return true;
  }

  return false;
}

/**
 * Computes the HMAC-SHA256 signature over timestamp and serialized payload.
 * Format: sha256=hex_digest of `${timestamp}.${payload}`
 *
 * @param {string} secret Plaintext webhook signing secret
 * @param {number | string} timestamp Milliseconds or epoch seconds
 * @param {string} payload Serialized JSON body
 * @returns {string} Hex signature string
 */
export function signWebhookPayload(secret, timestamp, payload) {
  const content = `${timestamp}.${payload}`;
  return crypto.createHmac("sha256", secret).update(content).digest("hex");
}

/**
 * Delivers an outbound webhook payload securely over HTTPS with SSRF defense.
 *
 * @param {Object} params
 * @param {string} params.targetUrl
 * @param {string} params.secret Webhook signing secret
 * @param {string} params.eventId
 * @param {Record<string, any>} params.payload
 * @param {number} [params.timeoutMs] Default 5000ms
 * @param {typeof fetch} [params.fetchFn] Injected fetch for unit testing
 * @returns {Promise<{
 *   success: boolean,
 *   httpStatus?: number,
 *   retryAfterSeconds?: number,
 *   failureCode?: string
 * }>}
 */
export async function deliverWebhook({
  targetUrl,
  secret,
  eventId,
  payload,
  timeoutMs = 5000,
  fetchFn = globalThis.fetch
}) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return { success: false, failureCode: "INVALID_URL" };
  }

  // 1. Enforce HTTPS strictly
  if (parsedUrl.protocol !== "https:") {
    return { success: false, failureCode: "HTTPS_REQUIRED" };
  }

  // 2. Reject private network and localhost (SSRF Guard)
  if (isForbiddenHost(parsedUrl.hostname)) {
    return { success: false, failureCode: "FORBIDDEN_HOST" };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const serializedBody = JSON.stringify(payload);
  const signature = signWebhookPayload(secret, timestamp, serializedBody);

  const headers = {
    "Content-Type": "application/json",
    "X-MSCRM-Event-Id": eventId,
    "X-MSCRM-Timestamp": String(timestamp),
    "X-MSCRM-Signature": `sha256=${signature}`
  };

  try {
    const response = await fetchFn(targetUrl, {
      method: "POST",
      headers,
      body: serializedBody,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error" // Reject redirects strictly
    });

    const status = response.status;

    if (status >= 200 && status < 300) {
      return { success: true, httpStatus: status };
    }

    // Check for Retry-After header
    let retryAfterSeconds = undefined;
    const retryHeader = response.headers?.get("retry-after");
    if (retryHeader) {
      const parsedSec = parseInt(retryHeader, 10);
      if (!isNaN(parsedSec)) {
        retryAfterSeconds = parsedSec;
      }
    }

    return {
      success: false,
      httpStatus: status,
      retryAfterSeconds,
      failureCode: `HTTP_${status}`
    };
  } catch (err) {
    const errorMsg = /** @type {Error} */ (err).name || "NETWORK_ERROR";
    return {
      success: false,
      failureCode: errorMsg === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR"
    };
  }
}
