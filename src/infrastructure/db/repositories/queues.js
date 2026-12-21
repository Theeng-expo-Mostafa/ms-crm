// src/infrastructure/db/repositories/queues.js
// Queues repository for Inbound Buffer and Dispatch Outbox
// DDIA: FOR UPDATE SKIP LOCKED batch claiming, lease expiry fencing, unconfirmed state

/**
 * Claims a batch of eligible queued inbound messages for a conversation.
 * Serializes by locking the conversation row first, then claims rows.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {number} [params.batchSize]
 * @param {number} [params.leaseDurationSeconds]
 * @returns {Promise<{ claimToken: string, claimedUntil: Date, items: Array<any> }>}
 */
export async function claimInboundBatch(sql, {
  organizationId,
  conversationId,
  batchSize = 10,
  leaseDurationSeconds = 60
}) {
  return sql.begin(async (tx) => {
    // Lock the conversation
    const [conv] = await tx`
      SELECT id FROM crm.conversations
      WHERE organization_id = ${organizationId}
        AND id = ${conversationId}
      FOR UPDATE;
    `;

    if (!conv) {
      return { claimToken: "", claimedUntil: new Date(), items: [] };
    }

    // Select eligible queued items
    const eligible = await tx`
      SELECT id FROM crm.inbound_buffer
      WHERE organization_id = ${organizationId}
        AND conversation_id = ${conversationId}
        AND state = 'queued'
        AND available_at <= now()
      ORDER BY available_at ASC, received_at ASC, id ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED;
    `;

    if (eligible.length === 0) {
      return { claimToken: "", claimedUntil: new Date(), items: [] };
    }

    const ids = eligible.map((r) => r.id);

    // Atomically claim selected items
    const claimedRows = await tx`
      UPDATE crm.inbound_buffer
      SET state = 'claimed',
          claim_token = gen_random_uuid(),
          claimed_until = now() + (${leaseDurationSeconds} * interval '1 second')
      WHERE id = ANY(${ids})
      RETURNING *;
    `;

    const token = claimedRows[0]?.claim_token ?? "";
    const until = claimedRows[0]?.claimed_until ?? new Date();

    return { claimToken: token, claimedUntil: until, items: claimedRows };
  });
}

/**
 * Acknowledges an inbound batch, ensuring the worker holds the active lease token.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.claimToken
 * @param {Array<string>} params.messageIds
 * @returns {Promise<number>} Count of acknowledged messages
 */
export async function ackInboundBatch(sql, { organizationId, claimToken, messageIds }) {
  const result = await sql`
    UPDATE crm.inbound_buffer
    SET state = 'acked'
    WHERE organization_id = ${organizationId}
      AND claim_token = ${claimToken}
      AND message_id = ANY(${messageIds})
      AND claimed_until > now()
    RETURNING id;
  `;
  return result.length;
}

/**
 * Claims a batch of pending outbox messages with a lease.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} [params]
 * @param {number} [params.batchSize]
 * @param {number} [params.leaseDurationSeconds]
 * @returns {Promise<{ leaseToken: string, leasedUntil: Date, items: Array<any> }>}
 */
export async function claimOutboxLease(sql, { batchSize = 10, leaseDurationSeconds = 60 } = {}) {
  return sql.begin(async (tx) => {
    const eligible = await tx`
      SELECT id FROM crm.dispatch_outbox
      WHERE (
        (state = 'pending' AND available_at <= now())
        OR (state = 'leased' AND leased_until <= now())
      )
      ORDER BY available_at ASC, id ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED;
    `;

    if (eligible.length === 0) {
      return { leaseToken: "", leasedUntil: new Date(), items: [] };
    }

    const ids = eligible.map((r) => r.id);

    const leasedRows = await tx`
      UPDATE crm.dispatch_outbox
      SET state = 'leased',
          attempts = attempts + 1,
          lease_token = gen_random_uuid(),
          leased_until = now() + (${leaseDurationSeconds} * interval '1 second')
      WHERE id = ANY(${ids})
      RETURNING *;
    `;

    const token = leasedRows[0]?.lease_token ?? "";
    const until = leasedRows[0]?.leased_until ?? new Date();

    return { leaseToken: token, leasedUntil: until, items: leasedRows };
  });
}

/**
 * Confirms delivery of leased outbox events or marks them unconfirmed.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.leaseToken
 * @param {Array<string>} params.eventKeys
 * @param {boolean} [params.markUnconfirmed]
 * @returns {Promise<number>} Count of confirmed items
 */
export async function confirmOutboxLease(sql, { leaseToken, eventKeys, markUnconfirmed = false }) {
  const nextState = markUnconfirmed ? "unconfirmed" : "sent";
  const result = await sql`
    UPDATE crm.dispatch_outbox
    SET state = ${nextState}
    WHERE lease_token = ${leaseToken}
      AND event_key = ANY(${eventKeys})
      AND leased_until > now()
    RETURNING id;
  `;
  return result.length;
}
