// tests/unit/domain.test.js
// Unit tests for pure CRM domain rules (T024)
// Tests: Monotonic message status rank, pipeline validation, soft hold evaluation

import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionMessageStatus, MESSAGE_STATUS_RANKS } from "../../src/domain/crm/message-status.js";
import { validateLeadStageMove } from "../../src/domain/crm/pipeline.js";
import { isHoldActive, evaluateHoldRequest } from "../../src/domain/crm/holds.js";

test("T024: Pure CRM Domain Transition Invariants", async (t) => {
  await t.test("Message status: Strict rank monotonicity", () => {
    assert.equal(MESSAGE_STATUS_RANKS.pending < MESSAGE_STATUS_RANKS.sent, true);
    assert.equal(MESSAGE_STATUS_RANKS.sent < MESSAGE_STATUS_RANKS.delivered, true);
    assert.equal(MESSAGE_STATUS_RANKS.delivered < MESSAGE_STATUS_RANKS.read, true);

    assert.equal(canTransitionMessageStatus("pending", "sent"), true);
    assert.equal(canTransitionMessageStatus("sent", "delivered"), true);
    assert.equal(canTransitionMessageStatus("delivered", "read"), true);

    // Regressive transitions MUST be rejected
    assert.equal(canTransitionMessageStatus("read", "delivered"), false, "Delivered cannot regress read");
    assert.equal(canTransitionMessageStatus("read", "sent"), false, "Sent cannot regress read");
    assert.equal(canTransitionMessageStatus("delivered", "sent"), false, "Sent cannot regress delivered");
    assert.equal(canTransitionMessageStatus("delivered", "pending"), false, "Pending cannot regress delivered");

    // Same rank is not a forward progression
    assert.equal(canTransitionMessageStatus("read", "read"), false);
    assert.equal(canTransitionMessageStatus("sent", "sent"), false);

    // Invalid status returns false
    assert.equal(canTransitionMessageStatus("pending", "unknown"), false);
  });

  await t.test("Pipeline: Lead stage transitions and no-op detection", () => {
    const move = validateLeadStageMove({
      leadId: "lead-1",
      currentStageId: "stage-1",
      targetStageId: "stage-2",
      actorUserId: "user-1"
    });
    assert.equal(move.isValid, true);
    assert.equal(move.isNoOp, false);

    const noOpMove = validateLeadStageMove({
      leadId: "lead-1",
      currentStageId: "stage-1",
      targetStageId: "stage-1",
      actorUserId: "user-1"
    });
    assert.equal(noOpMove.isValid, true);
    assert.equal(noOpMove.isNoOp, true, "Same source and target stage is a valid no-op");

    const invalidMove = validateLeadStageMove({
      leadId: "",
      targetStageId: "stage-2",
      actorUserId: "user-1"
    });
    assert.equal(invalidMove.isValid, false);
  });

  await t.test("Holds: Single target enforcement and clock-based expiry", () => {
    const now = new Date("2026-11-22T12:00:00Z");

    const activeHold = {
      status: /** @type {const} */ ("active"),
      expires_at: new Date("2026-11-22T12:15:00Z")
    };
    assert.equal(isHoldActive(activeHold, now), true);

    const expiredHold = {
      status: /** @type {const} */ ("active"),
      expires_at: new Date("2026-11-22T11:59:00Z")
    };
    assert.equal(isHoldActive(expiredHold, now), false, "Past expires_at is not active");

    const releasedHold = {
      status: /** @type {const} */ ("released"),
      expires_at: new Date("2026-11-22T12:15:00Z")
    };
    assert.equal(isHoldActive(releasedHold, now), false, "Released status is not active even before expires_at");
  });

  await t.test("Holds: Acquisition, idempotent replay, and conflict arbitration", () => {
    const now = new Date("2026-11-22T12:00:00Z");
    const existingHolds = [
      {
        request_key: "key-1",
        catalog_item_id: "item-100",
        booking_id: null,
        status: /** @type {const} */ ("active"),
        expires_at: new Date("2026-11-22T12:15:00Z")
      }
    ];

    // Replay with identical key and target
    const replay = evaluateHoldRequest({
      catalogItemId: "item-100",
      requestKey: "key-1",
      existingHolds,
      now
    });
    assert.equal(replay.action, "replay");
    assert.equal(replay.existingHold?.request_key, "key-1");

    // Key reuse with different target is rejected
    const keyConflict = evaluateHoldRequest({
      catalogItemId: "item-999",
      requestKey: "key-1",
      existingHolds,
      now
    });
    assert.equal(keyConflict.action, "conflict_key_mismatch");

    // Competing request on active item is rejected
    const itemConflict = evaluateHoldRequest({
      catalogItemId: "item-100",
      requestKey: "key-2",
      existingHolds,
      now
    });
    assert.equal(itemConflict.action, "conflict_active");

    // New request on different available item is allowed
    const freshAcquire = evaluateHoldRequest({
      catalogItemId: "item-200",
      requestKey: "key-3",
      existingHolds,
      now
    });
    assert.equal(freshAcquire.action, "acquire");

    // Both catalog and booking target provided is rejected
    const doubleTarget = evaluateHoldRequest({
      catalogItemId: "item-200",
      bookingId: "booking-1",
      requestKey: "key-4",
      existingHolds,
      now
    });
    assert.equal(doubleTarget.action, "invalid_target");
  });
});
