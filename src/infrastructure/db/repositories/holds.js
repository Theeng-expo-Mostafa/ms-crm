// src/infrastructure/db/repositories/holds.js
// Atomic soft holds acquisition, replay, and expiration
// DDIA: Database clock comparisons, partial unique constraint arbitration, idempotent request replay

/**
 * Acquires a new soft hold or replays an existing hold idempotently.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.catalogItemId]
 * @param {string} [params.bookingId]
 * @param {string} params.requestKey
 * @param {number} [params.ttlSeconds] Default 900 (15 minutes)
 * @returns {Promise<{ status: 'acquired' | 'replayed' | 'conflict_active' | 'conflict_key_mismatch', hold?: any, error?: string }>}
 */
export async function acquireOrReplayHold(sql, {
  organizationId,
  catalogItemId,
  bookingId,
  requestKey,
  ttlSeconds = 900
}) {
  const hasCatalog = Boolean(catalogItemId);
  const hasBooking = Boolean(bookingId);

  if ((hasCatalog && hasBooking) || (!hasCatalog && !hasBooking)) {
    throw new Error("Exactly one of catalogItemId or bookingId must be provided");
  }

  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([organizationId, requestKey])}, 0))`;
    // 1. Check if requestKey already exists
    const [existingWithKey] = await tx`
      SELECT *
      FROM crm.soft_holds
      WHERE organization_id = ${organizationId}
        AND request_key = ${requestKey};
    `;

    if (existingWithKey) {
      const sameCatalog = existingWithKey.catalog_item_id === (catalogItemId ?? null);
      const sameBooking = existingWithKey.booking_id === (bookingId ?? null);

      if (sameCatalog && sameBooking) {
        return { status: "replayed", hold: existingWithKey };
      }
      return {
        status: "conflict_key_mismatch",
        error: "Request key was previously used for a different resource"
      };
    }

    // 2. Expire elapsed active hold on target resource using database clock
    if (catalogItemId) {
      await tx`
        UPDATE crm.soft_holds
        SET status = 'expired'
        WHERE organization_id = ${organizationId}
          AND catalog_item_id = ${catalogItemId}
          AND status = 'active'
          AND expires_at <= now();
      `;
    } else if (bookingId) {
      await tx`
        UPDATE crm.soft_holds
        SET status = 'expired'
        WHERE organization_id = ${organizationId}
          AND booking_id = ${bookingId}
          AND status = 'active'
          AND expires_at <= now();
      `;
    }

    // 3. Check for active unexpired hold on the target resource
    const [currentlyActive] = catalogItemId
      ? await tx`
          SELECT id FROM crm.soft_holds
          WHERE organization_id = ${organizationId}
            AND catalog_item_id = ${catalogItemId}
            AND status = 'active'
            AND expires_at > now()
          LIMIT 1;
        `
      : await tx`
          SELECT id FROM crm.soft_holds
          WHERE organization_id = ${organizationId}
            AND booking_id = ${bookingId}
            AND status = 'active'
            AND expires_at > now()
          LIMIT 1;
        `;

    if (currentlyActive) {
      return {
        status: "conflict_active",
        error: "Target resource is currently held by an active hold"
      };
    }

    // 4. Attempt insert; savepoint protects transaction from 23505 race condition
    try {
      const newHold = await tx.savepoint(async (sp) => {
        const [inserted] = await sp`
          INSERT INTO crm.soft_holds (
            organization_id,
            catalog_item_id,
            booking_id,
            request_key,
            status,
            expires_at
          ) VALUES (
            ${organizationId},
            ${catalogItemId ?? null},
            ${bookingId ?? null},
            ${requestKey},
            'active',
            now() + (${ttlSeconds} * interval '1 second')
          )
          RETURNING *;
        `;
        return inserted;
      });

      return { status: "acquired", hold: newHold };
    } catch (err) {
      const pgErr = /** @type {{ code?: string }} */ (err);
      if (pgErr.code === "23505") {
        return {
          status: "conflict_active",
          error: "Target resource is currently held by an active hold"
        };
      }
      throw err;
    }
  });
}
