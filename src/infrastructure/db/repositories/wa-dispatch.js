// src/infrastructure/db/repositories/wa-dispatch.js
// WhatsApp Gateway Dispatch and Outbox Lease Management
// DDIA: Concurrency fencing via FOR UPDATE SKIP LOCKED, worker isolation by event_type, and stale lease recovery

/**
 * Enqueues a gateway task into crm.dispatch_outbox with idempotent deduplication.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.eventKey Unique event key (e.g. hash of account + messageId)
 * @param {string} params.eventType Task type (e.g. 'gateway.send', 'gateway.ingress', 'webhook.deliver')
 * @param {Record<string, any>} params.payload
 * @param {Date | string} [params.availableAt]
 * @returns {Promise<{ enqueued: boolean, task: any }>}
 */
export async function enqueueGatewayTask(sql, {
  organizationId,
  eventKey,
  eventType,
  payload,
  availableAt
}) {
  const [task] = await sql`
    INSERT INTO crm.dispatch_outbox (
      organization_id,
      event_key,
      event_type,
      payload,
      state,
      available_at
    ) VALUES (
      ${organizationId},
      ${eventKey},
      ${eventType},
      ${sql.json(payload)},
      'pending',
      ${availableAt ? new Date(availableAt).toISOString() : sql`now()`}
    )
    ON CONFLICT (organization_id, event_key)
    DO NOTHING
    RETURNING *;
  `;

  if (task) {
    return { enqueued: true, task };
  }

  const [existing] = await sql`
    SELECT *
    FROM crm.dispatch_outbox
    WHERE organization_id = ${organizationId}
      AND event_key = ${eventKey};
  `;

  return { enqueued: false, task: existing };
}

/**
 * Claims a batch of pending gateway tasks with a leased lock.
 * Strict DDIA invariant: uses FOR UPDATE SKIP LOCKED and fences exclusively by event_type.
 * A worker claiming 'gateway.send' will NEVER touch or block tasks of 'webhook.deliver'.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.eventType Task type to process
 * @param {number} [params.batchSize] Maximum tasks to claim
 * @param {number} [params.leaseDurationMs] Lease duration in milliseconds (default 30000)
 * @param {string} [params.workerId] Worker identifier (optional metadata)
 * @returns {Promise<Array<any>>}
 */
export async function claimGatewayTasksWithLease(sql, {
  eventType,
  batchSize = 10,
  leaseDurationMs = 30000,
  workerId
}) {
  return sql.begin(async (tx) => {
    const eligible = await tx`
      SELECT id FROM crm.dispatch_outbox
      WHERE (
        (state = 'pending' AND available_at <= now())
        OR (state = 'leased' AND leased_until <= now())
      )
        AND event_type = ${eventType}
      ORDER BY available_at ASC, id ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED;
    `;

    if (eligible.length === 0) {
      return [];
    }

    const ids = eligible.map((r) => r.id);
    const leaseDurationSeconds = Math.max(1, Math.round(leaseDurationMs / 1000));

    return tx`
      UPDATE crm.dispatch_outbox
      SET state = 'leased',
          attempts = attempts + 1,
          lease_token = gen_random_uuid(),
          leased_until = now() + (${leaseDurationSeconds} * interval '1 second')
      WHERE id = ANY(${ids})
      RETURNING *;
    `;
  });
}

/**
 * Marks a claimed gateway task as successfully completed.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.taskId
 * @returns {Promise<any | null>}
 */
export async function completeGatewayTask(sql, { organizationId, taskId }) {
  const [task] = await sql`
    UPDATE crm.dispatch_outbox
    SET state = 'sent',
        leased_until = null
    WHERE organization_id = ${organizationId}
      AND id = ${taskId}
      AND state = 'leased'
    RETURNING *;
  `;
  return task ?? null;
}

/**
 * Fails a claimed task, either re-scheduling for retry or marking unconfirmed.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.taskId
 * @param {number} [params.retryAfterMs] Backoff delay in milliseconds
 * @param {number} [params.maxRetries] Default 5
 * @returns {Promise<any | null>}
 */
export async function failGatewayTask(sql, {
  organizationId,
  taskId,
  retryAfterMs = 5000,
  maxRetries = 5
}) {
  const [current] = await sql`
    SELECT attempts
    FROM crm.dispatch_outbox
    WHERE organization_id = ${organizationId}
      AND id = ${taskId};
  `;

  if (!current) return null;

  if (current.attempts >= maxRetries) {
    const [failed] = await sql`
      UPDATE crm.dispatch_outbox
      SET state = 'unconfirmed',
          leased_until = null
      WHERE organization_id = ${organizationId}
        AND id = ${taskId}
      RETURNING *;
    `;
    return failed;
  }

  // Re-enqueue for deferred retry
  const retrySeconds = Math.max(1, Math.round(retryAfterMs / 1000));
  const [rescheduled] = await sql`
    UPDATE crm.dispatch_outbox
    SET state = 'pending',
        lease_token = null,
        leased_until = null,
        available_at = now() + (${retrySeconds} * interval '1 second')
    WHERE organization_id = ${organizationId}
      AND id = ${taskId}
    RETURNING *;
  `;
  return rescheduled;
}

/**
 * Releases expired/stale leases back to pending state.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.eventType
 * @returns {Promise<number>} Number of released tasks
 */
export async function releaseStaleLeases(sql, { eventType }) {
  const rows = await sql`
    UPDATE crm.dispatch_outbox
    SET state = 'pending',
        lease_token = null,
        leased_until = null
    WHERE state = 'leased'
      AND event_type = ${eventType}
      AND leased_until < now()
    RETURNING id;
  `;
  return rows.length;
}
