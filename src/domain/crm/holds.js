// src/domain/crm/holds.js
// Pure domain logic for inventory and booking soft hold evaluations
// DDIA: Exact single target, clock-based expiry, idempotent replay

/**
 * @typedef {'active' | 'expired' | 'released' | 'confirmed'} HoldStatus
 */

/**
 * @typedef {Object} ExistingHoldRecord
 * @property {string} request_key
 * @property {string | null} [catalog_item_id]
 * @property {string | null} [booking_id]
 * @property {HoldStatus} status
 * @property {Date | string | number} expires_at
 */

/**
 * Validates if an existing hold is currently active against a given clock timestamp.
 *
 * @param {Object} hold
 * @param {HoldStatus} hold.status
 * @param {Date | string | number} hold.expires_at
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isHoldActive(hold, now = new Date()) {
  if (hold.status !== "active") {
    return false;
  }
  const expiryTime = new Date(hold.expires_at).getTime();
  const currentTime = now.getTime();
  return expiryTime > currentTime;
}

/**
 * Evaluates whether a requested hold can be acquired or replayed.
 *
 * @param {Object} params
 * @param {string} [params.catalogItemId]
 * @param {string} [params.bookingId]
 * @param {string} params.requestKey
 * @param {Array<ExistingHoldRecord>} params.existingHolds
 * @param {Date} [params.now]
 * @returns {{ action: 'acquire' | 'replay' | 'conflict_active' | 'conflict_key_mismatch' | 'invalid_target', existingHold?: ExistingHoldRecord, error?: string }}
 */
export function evaluateHoldRequest({ catalogItemId, bookingId, requestKey, existingHolds, now = new Date() }) {
  const hasCatalog = Boolean(catalogItemId);
  const hasBooking = Boolean(bookingId);

  // Constraint: num_nonnulls(catalog_item_id, booking_id) = 1
  if ((hasCatalog && hasBooking) || (!hasCatalog && !hasBooking)) {
    return { action: "invalid_target", error: "Exactly one of catalogItemId or bookingId must be provided" };
  }

  // Check if this request_key already exists
  const matchingKey = existingHolds.find((h) => h.request_key === requestKey);
  if (matchingKey) {
    const sameCatalog = matchingKey.catalog_item_id === (catalogItemId ?? null);
    const sameBooking = matchingKey.booking_id === (bookingId ?? null);

    if (sameCatalog && sameBooking) {
      return { action: "replay", existingHold: matchingKey };
    }
    return { action: "conflict_key_mismatch", error: "Request key already used for a different resource" };
  }

  // Check if target resource is currently held by an active unexpired hold
  const activeHoldOnTarget = existingHolds.find((h) => {
    const matchesTarget =
      (hasCatalog && h.catalog_item_id === catalogItemId) ||
      (hasBooking && h.booking_id === bookingId);
    return matchesTarget && isHoldActive(h, now);
  });

  if (activeHoldOnTarget) {
    return { action: "conflict_active", existingHold: activeHoldOnTarget, error: "Resource is currently held" };
  }

  return { action: "acquire" };
}
