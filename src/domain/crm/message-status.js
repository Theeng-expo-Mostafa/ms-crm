// src/domain/crm/message-status.js
// Pure domain logic for message status transition invariants
// DDIA rule: Monotonic ACK updates (pending < sent < delivered < read)

/**
 * Message status progression ranks.
 * @type {Readonly<Record<'pending' | 'sent' | 'delivered' | 'read', number>>}
 */
export const MESSAGE_STATUS_RANKS = Object.freeze({
  pending: 1,
  sent: 2,
  delivered: 3,
  read: 4
});

/**
 * Checks if a transition from currentStatus to incomingStatus is valid.
 * An incoming status must have a strictly higher rank to overwrite current status.
 *
 * @param {string} currentStatus
 * @param {string} incomingStatus
 * @returns {boolean}
 */
export function canTransitionMessageStatus(currentStatus, incomingStatus) {
  const currentRank = MESSAGE_STATUS_RANKS[/** @type {keyof typeof MESSAGE_STATUS_RANKS} */ (currentStatus)] ?? 0;
  const incomingRank = MESSAGE_STATUS_RANKS[/** @type {keyof typeof MESSAGE_STATUS_RANKS} */ (incomingStatus)] ?? 0;

  if (incomingRank === 0) {
    return false;
  }
  return incomingRank > currentRank;
}
