// src/infrastructure/db/repositories/wa-sessions.js
// WhatsApp Session Repository with Monotonic Generation Fencing & Atomic Risk Acknowledgement
// DDIA: Generation fences prevent split-brain workers; atomic audit logging on activation

import { sealSecretEnvelope, unsealSecretEnvelope } from "./secrets.js";

/**
 * Creates a new WhatsApp session in offline state with generation 0.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.label
 * @param {string} [params.proxyPlaintext]
 * @param {boolean} [params.simulateTyping]
 * @param {Record<string, any>} [params.sendPacing]
 * @param {string} [params.kid]
 * @param {Buffer} [params.encryptionKey]
 * @returns {Promise<any>}
 */
export async function createSession(sql, {
  organizationId,
  label,
  proxyPlaintext,
  simulateTyping = false,
  sendPacing = {},
  kid,
  encryptionKey
}) {
  const sessionId = crypto.randomUUID();

  let proxyEnvelope = null;
  if (proxyPlaintext && kid && encryptionKey) {
    proxyEnvelope = sealSecretEnvelope({
      plaintext: proxyPlaintext,
      kid,
      key: encryptionKey,
      schemaQualifiedTable: "wa_engine.wa_sessions",
      field: "proxy_envelope",
      organizationId,
      recordId: sessionId
    });
  }

  const [session] = await sql`
    INSERT INTO wa_engine.wa_sessions (
      id,
      organization_id,
      label,
      status,
      generation,
      restore_allowed,
      risk_acknowledged,
      simulate_typing,
      send_pacing,
      proxy_envelope,
      updated_at
    ) VALUES (
      ${sessionId},
      ${organizationId},
      ${label},
      'offline',
      0,
      false,
      false,
      ${simulateTyping},
      ${sql.json(sendPacing)},
      ${proxyEnvelope ? sql.json(proxyEnvelope) : null},
      now()
    )
    RETURNING *;
  `;

  return session;
}

/**
 * Retrieves a session by ID within an organization.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @returns {Promise<any | null>}
 */
export async function getSession(sql, { organizationId, sessionId }) {
  const [session] = await sql`
    SELECT *
    FROM wa_engine.wa_sessions
    WHERE organization_id = ${organizationId}
      AND id = ${sessionId};
  `;
  return session ?? null;
}

/**
 * Lists scoped sessions for an organization with cursor pagination.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.status]
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */
export async function listSessions(sql, { organizationId, status, limit = 50, cursor }) {
  if (status) {
    return cursor
      ? sql`
          SELECT s.*, s.created_at::text AS sort_key
          FROM wa_engine.wa_sessions s
          WHERE s.organization_id = ${organizationId}
            AND s.status = ${status}
            AND (s.created_at, s.id) < (${cursor[0]}, ${cursor[1]})
          ORDER BY s.created_at DESC, s.id DESC
          LIMIT ${limit};
        `
      : sql`
          SELECT s.*, s.created_at::text AS sort_key
          FROM wa_engine.wa_sessions s
          WHERE s.organization_id = ${organizationId}
            AND s.status = ${status}
          ORDER BY s.created_at DESC, s.id DESC
          LIMIT ${limit};
        `;
  }

  return cursor
    ? sql`
        SELECT s.*, s.created_at::text AS sort_key
        FROM wa_engine.wa_sessions s
        WHERE s.organization_id = ${organizationId}
          AND (s.created_at, s.id) < (${cursor[0]}, ${cursor[1]})
        ORDER BY s.created_at DESC, s.id DESC
        LIMIT ${limit};
      `
    : sql`
        SELECT s.*, s.created_at::text AS sort_key
        FROM wa_engine.wa_sessions s
        WHERE s.organization_id = ${organizationId}
        ORDER BY s.created_at DESC, s.id DESC
        LIMIT ${limit};
      `;
}

/**
 * Acknowledges Baileys operational risk and activates the session in a single atomic transaction.
 * Enforces OWNER membership role and appends audit log before returning.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.actorUserId
 * @param {boolean} params.riskAcknowledged Must be true
 * @param {boolean} [params.simulateTyping]
 * @param {Record<string, any>} [params.sendPacing]
 * @param {string} [params.proxyPlaintext]
 * @param {string} [params.kid]
 * @param {Buffer} [params.encryptionKey]
 * @returns {Promise<any>}
 */
export async function acknowledgeRiskAndActivate(sql, {
  organizationId,
  sessionId,
  actorUserId,
  riskAcknowledged,
  simulateTyping = true,
  sendPacing = { minDelayMs: 1500, maxDelayMs: 4000 },
  proxyPlaintext,
  kid,
  encryptionKey
}) {
  if (riskAcknowledged !== true) {
    throw new Error("Risk acknowledgement must be explicitly true");
  }

  return sql.begin(async (tx) => {
    // 1. Verify caller is active OWNER
    const [member] = await tx`
      SELECT role
      FROM crm.members
      WHERE organization_id = ${organizationId}
        AND user_id = ${actorUserId};
    `;

    if (!member || member.role !== "OWNER") {
      throw new Error("Only organization OWNER can activate Baileys session and acknowledge operational risk");
    }

    // 2. Encrypt proxy if provided
    let proxyEnvelope = null;
    if (proxyPlaintext && kid && encryptionKey) {
      proxyEnvelope = sealSecretEnvelope({
        plaintext: proxyPlaintext,
        kid,
        key: encryptionKey,
        schemaQualifiedTable: "wa_engine.wa_sessions",
        field: "proxy_envelope",
        organizationId,
        recordId: sessionId
      });
    }

    // 3. Atomically update session: increment generation, set risk_acknowledged = true, status = 'pairing'
    const [updated] = await tx`
      UPDATE wa_engine.wa_sessions
      SET risk_acknowledged = true,
          restore_allowed = true,
          status = 'pairing',
          generation = generation + 1,
          simulate_typing = ${simulateTyping},
          send_pacing = ${sql.json(sendPacing)},
          proxy_envelope = COALESCE(${proxyEnvelope ? sql.json(proxyEnvelope) : null}, proxy_envelope),
          updated_at = now()
      WHERE organization_id = ${organizationId}
        AND id = ${sessionId}
      RETURNING *;
    `;

    if (!updated) {
      throw new Error(`Session ${sessionId} not found in organization ${organizationId}`);
    }

    // 4. Record strictly append-only audit log
    await tx`
      INSERT INTO wa_engine.wa_audit_logs (
        organization_id,
        session_id,
        event_type,
        details,
        occurred_at
      ) VALUES (
        ${organizationId},
        ${sessionId},
        'session.activated',
        ${sql.json({
          actor_user_id: actorUserId,
          risk_acknowledged: true,
          generation: updated.generation,
          timestamp: new Date().toISOString()
        })},
        now()
      );
    `;

    return updated;
  });
}

/**
 * Updates session status under monotonic generation fencing.
 * Throws conflict error if expectedGeneration does not match current database generation.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {number} params.expectedGeneration
 * @param {'offline' | 'pairing' | 'online' | 'error'} params.nextStatus
 * @param {string} [params.phone]
 * @param {string} [params.syncCursor]
 * @returns {Promise<any>}
 */
export async function updateSessionState(sql, {
  organizationId,
  sessionId,
  expectedGeneration,
  nextStatus,
  phone,
  syncCursor
}) {
  const [updated] = await sql`
    UPDATE wa_engine.wa_sessions
    SET status = ${nextStatus},
        phone = COALESCE(${phone ?? null}, phone),
        sync_cursor = COALESCE(${syncCursor ?? null}, sync_cursor),
        updated_at = now()
    WHERE organization_id = ${organizationId}
      AND id = ${sessionId}
      AND generation = ${expectedGeneration}
    RETURNING *;
  `;

  if (!updated) {
    // Check if session exists to distinguish not found from generation mismatch
    const existing = await getSession(sql, { organizationId, sessionId });
    if (!existing) {
      throw new Error(`Session ${sessionId} not found`);
    }
    throw new Error(`Generation mismatch on session ${sessionId}: expected ${expectedGeneration}, found ${existing.generation}`);
  }

  return updated;
}

/**
 * Disconnects a session.
 * In 'unlink' mode, wipes auth state keys, revokes restore_allowed and risk_acknowledged.
 * In 'stop' mode, transitions to offline preserving auth state.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {'stop' | 'unlink'} params.mode
 * @param {string} [params.actorUserId]
 * @returns {Promise<any>}
 */
export async function disconnectSession(sql, {
  organizationId,
  sessionId,
  mode,
  actorUserId
}) {
  return sql.begin(async (tx) => {
    if (mode === "unlink") {
      // 1. Delete all auth credentials for this session
      await tx`
        DELETE FROM wa_engine.wa_auth_state
        WHERE organization_id = ${organizationId}
          AND session_id = ${sessionId};
      `;

      // 2. Reset session status and revocation flags
      const [updated] = await tx`
        UPDATE wa_engine.wa_sessions
        SET status = 'offline',
            restore_allowed = false,
            risk_acknowledged = false,
            phone = null,
            generation = generation + 1,
            updated_at = now()
        WHERE organization_id = ${organizationId}
          AND id = ${sessionId}
        RETURNING *;
      `;

      // 3. Log audit event
      await tx`
        INSERT INTO wa_engine.wa_audit_logs (
          organization_id,
          session_id,
          event_type,
          details,
          occurred_at
        ) VALUES (
          ${organizationId},
          ${sessionId},
          'session.unlinked',
          ${sql.json({
            actor_user_id: actorUserId ?? null,
            mode: "unlink",
            timestamp: new Date().toISOString()
          })},
          now()
        );
      `;

      return updated;
    }

    // Soft stop mode
    const [updated] = await tx`
      UPDATE wa_engine.wa_sessions
      SET status = 'offline',
          updated_at = now()
      WHERE organization_id = ${organizationId}
        AND id = ${sessionId}
      RETURNING *;
    `;

    return updated;
  });
}

/**
 * Upserts a batch of auth state keys for Baileys session persistence.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {Array<{ stateKey: string, secretEnvelope: Record<string, any> }>} params.items
 * @returns {Promise<number>} Number of keys stored
 */
export async function upsertAuthStateKeys(sql, {
  organizationId,
  sessionId,
  items
}) {
  if (!items || items.length === 0) return 0;

  return sql.begin(async (tx) => {
    for (const item of items) {
      await tx`
        INSERT INTO wa_engine.wa_auth_state (
          organization_id,
          session_id,
          state_key,
          secret_envelope,
          updated_at
        ) VALUES (
          ${organizationId},
          ${sessionId},
          ${item.stateKey},
          ${sql.json(item.secretEnvelope)},
          now()
        )
        ON CONFLICT (organization_id, session_id, state_key)
        DO UPDATE SET
          secret_envelope = EXCLUDED.secret_envelope,
          updated_at = EXCLUDED.updated_at;
      `;
    }
    return items.length;
  });
}

/**
 * Retrieves an auth state key for a session.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.stateKey
 * @returns {Promise<any | null>}
 */
export async function getAuthStateKey(sql, {
  organizationId,
  sessionId,
  stateKey
}) {
  const [row] = await sql`
    SELECT *
    FROM wa_engine.wa_auth_state
    WHERE organization_id = ${organizationId}
      AND session_id = ${sessionId}
      AND state_key = ${stateKey};
  `;
  return row ?? null;
}
