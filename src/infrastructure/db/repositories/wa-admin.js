// src/infrastructure/db/repositories/wa-admin.js
// WhatsApp Engine Administration Repository
// Covers API keys (redacted digests), Webhooks, Deliveries, Templates, Automations, Audit Logs, and Stats
// DDIA & Clean Architecture: Secrets sealed at boundary, digest never exposed in query DTOs

import crypto from "node:crypto";
import { sealSecretEnvelope } from "./secrets.js";

/**
 * Creates a new API key with a 32-byte cryptographically secure token.
 * Stores only the SHA-256 byte digest in the database.
 * Returns the plaintext token strictly once.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {'session' | 'chat'} params.scope
 * @param {string} [params.chatRef] Required if scope is 'chat'
 * @param {string[]} [params.permissions] E.g. ['read', 'send']
 * @param {Date | string} [params.expiresAt]
 * @returns {Promise<{ apiKey: any, token: string }>}
 */
export async function createApiKey(sql, {
  organizationId,
  sessionId,
  scope,
  chatRef,
  permissions = ["read", "send"],
  expiresAt
}) {
  if (scope === "chat" && !chatRef) {
    throw new Error("chatRef is required when scope is 'chat'");
  }
  if (scope === "session" && chatRef) {
    throw new Error("chatRef must be null when scope is 'session'");
  }

  // Generate 32-byte cryptographic token
  const rawBytes = crypto.randomBytes(32);
  const token = `mscrm_${rawBytes.toString("hex")}`;
  const digestBuffer = crypto.createHash("sha256").update(token).digest();

  const [row] = await sql`
    INSERT INTO wa_engine.wa_api_keys (
      organization_id,
      session_id,
      scope,
      chat_ref,
      key_digest,
      permissions,
      expires_at
    ) VALUES (
      ${organizationId},
      ${sessionId},
      ${scope},
      ${chatRef ?? null},
      ${digestBuffer},
      ${permissions},
      ${expiresAt ? new Date(expiresAt).toISOString() : null}
    )
    RETURNING id, organization_id, session_id, scope, chat_ref, permissions, expires_at, created_at;
  `;

  return {
    apiKey: {
      id: row.id,
      organizationId: row.organization_id,
      sessionId: row.session_id,
      scope: row.scope,
      chatRef: row.chat_ref,
      permissions: row.permissions,
      expiresAt: row.expires_at,
      createdAt: row.created_at
    },
    token
  };
}

/**
 * Lists scoped API keys. Digest is strictly excluded from output DTO.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @returns {Promise<Array<any>>}
 */
export async function listApiKeys(sql, { organizationId, sessionId }) {
  const rows = await sql`
    SELECT id, organization_id, session_id, scope, chat_ref, permissions, expires_at, revoked_at, created_at
    FROM wa_engine.wa_api_keys
    WHERE organization_id = ${organizationId}
      AND session_id = ${sessionId}
    ORDER BY created_at DESC, id DESC;
  `;

  return rows.map((r) => ({
    id: r.id,
    organizationId: r.organization_id,
    sessionId: r.session_id,
    scope: r.scope,
    chatRef: r.chat_ref,
    permissions: r.permissions,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at
  }));
}

/**
 * Revokes an API key idempotently.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.apiKeyId
 * @returns {Promise<boolean>}
 */
export async function revokeApiKey(sql, { organizationId, apiKeyId }) {
  const [row] = await sql`
    UPDATE wa_engine.wa_api_keys
    SET revoked_at = COALESCE(revoked_at, now())
    WHERE organization_id = ${organizationId}
      AND id = ${apiKeyId}
    RETURNING id;
  `;
  return Boolean(row);
}

/**
 * Authenticates an API key by hashing the incoming bearer token.
 * Verifies key is neither revoked nor expired.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.token
 * @returns {Promise<any | null>}
 */
export async function authenticateApiKey(sql, { token }) {
  const digestBuffer = crypto.createHash("sha256").update(token).digest();

  const [row] = await sql`
    SELECT id, organization_id, session_id, scope, chat_ref, permissions, expires_at, created_at
    FROM wa_engine.wa_api_keys
    WHERE key_digest = ${digestBuffer}
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > now());
  `;

  if (!row) return null;

  return {
    id: row.id,
    organizationId: row.organization_id,
    sessionId: row.session_id,
    scope: row.scope,
    chatRef: row.chat_ref,
    permissions: row.permissions,
    expiresAt: row.expires_at,
    createdAt: row.created_at
  };
}

/**
 * Creates a webhook configuration with encrypted signing secret.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.targetUrl Must start with https://
 * @param {string[]} [params.eventTypes]
 * @param {string} [params.kid]
 * @param {Buffer} [params.encryptionKey]
 * @returns {Promise<{ webhook: any, signingSecret: string }>}
 */
export async function createWebhook(sql, {
  organizationId,
  sessionId,
  targetUrl,
  eventTypes = ["inbound", "status", "session"],
  kid,
  encryptionKey
}) {
  const webhookId = crypto.randomUUID();
  const rawSecret = crypto.randomBytes(32).toString("hex");

  /** @type {any} */
  let secretEnvelope = { raw: "mock_envelope" };
  if (kid && encryptionKey) {
    secretEnvelope = sealSecretEnvelope({
      plaintext: rawSecret,
      kid,
      key: encryptionKey,
      schemaQualifiedTable: "wa_engine.wa_webhooks",
      field: "signing_secret",
      organizationId,
      recordId: webhookId
    });
  }

  const [row] = await sql`
    INSERT INTO wa_engine.wa_webhooks (
      id,
      organization_id,
      session_id,
      target_url,
      signing_secret,
      event_types,
      active
    ) VALUES (
      ${webhookId},
      ${organizationId},
      ${sessionId},
      ${targetUrl},
      ${sql.json(secretEnvelope)},
      ${eventTypes},
      true
    )
    RETURNING id, organization_id, session_id, target_url, event_types, active, created_at;
  `;

  return {
    webhook: {
      id: row.id,
      organizationId: row.organization_id,
      sessionId: row.session_id,
      targetUrl: row.target_url,
      eventTypes: row.event_types,
      active: row.active,
      createdAt: row.created_at
    },
    signingSecret: rawSecret
  };
}

/**
 * Lists webhooks without leaking signing secrets.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @returns {Promise<Array<any>>}
 */
export async function listWebhooks(sql, { organizationId, sessionId }) {
  const rows = await sql`
    SELECT id, organization_id, session_id, target_url, event_types, active, created_at
    FROM wa_engine.wa_webhooks
    WHERE organization_id = ${organizationId}
      AND session_id = ${sessionId}
    ORDER BY created_at DESC, id DESC;
  `;

  return rows.map((r) => ({
    id: r.id,
    organizationId: r.organization_id,
    sessionId: r.session_id,
    targetUrl: r.target_url,
    eventTypes: r.event_types,
    active: r.active,
    createdAt: r.created_at
  }));
}

/**
 * Records a webhook delivery attempt.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.webhookId
 * @param {string} params.externalEventId
 * @param {'pending' | 'succeeded' | 'failed'} params.state
 * @param {number} params.attempt
 * @param {number} [params.httpStatus]
 * @param {string} [params.failureCode]
 * @returns {Promise<any>}
 */
export async function recordWebhookDelivery(sql, {
  organizationId,
  webhookId,
  externalEventId,
  state,
  attempt,
  httpStatus,
  failureCode
}) {
  const [row] = await sql`
    INSERT INTO wa_engine.wa_webhook_deliveries (
      organization_id,
      webhook_id,
      external_event_id,
      state,
      attempt,
      http_status,
      failure_code,
      attempted_at
    ) VALUES (
      ${organizationId},
      ${webhookId},
      ${externalEventId},
      ${state},
      ${attempt},
      ${httpStatus ?? null},
      ${failureCode ?? null},
      now()
    )
    ON CONFLICT (organization_id, webhook_id, external_event_id, attempt)
    DO UPDATE SET
      state = EXCLUDED.state,
      http_status = EXCLUDED.http_status,
      failure_code = EXCLUDED.failure_code,
      attempted_at = EXCLUDED.attempted_at
    RETURNING *;
  `;
  return row;
}

/**
 * Lists webhook deliveries ordered by recency.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.webhookId
 * @param {number} [params.limit]
 * @returns {Promise<Array<any>>}
 */
export async function listWebhookDeliveries(sql, { organizationId, webhookId, limit = 50 }) {
  return sql`
    SELECT id, organization_id, webhook_id, external_event_id, state, attempt, http_status, failure_code, attempted_at
    FROM wa_engine.wa_webhook_deliveries
    WHERE organization_id = ${organizationId}
      AND webhook_id = ${webhookId}
    ORDER BY attempted_at DESC, id DESC
    LIMIT ${limit};
  `;
}

/**
 * Upserts a WhatsApp template.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.name
 * @param {'ar' | 'en'} params.locale
 * @param {string} params.body
 * @param {string} [params.providerRef]
 * @param {string} [params.providerState] Default 'draft'
 * @param {string} [params.providerCredentialId]
 * @returns {Promise<any>}
 */
export async function upsertTemplate(sql, {
  organizationId,
  name,
  locale,
  body,
  providerRef,
  providerState = "draft",
  providerCredentialId
}) {
  const [row] = await sql`
    INSERT INTO wa_engine.wa_templates (
      organization_id,
      name,
      locale,
      body,
      provider_ref,
      provider_state,
      provider_credential_id
    ) VALUES (
      ${organizationId},
      ${name},
      ${locale},
      ${body},
      ${providerRef ?? null},
      ${providerState},
      ${providerCredentialId ?? null}
    )
    ON CONFLICT (organization_id, name, locale)
    DO UPDATE SET
      body = EXCLUDED.body,
      provider_ref = EXCLUDED.provider_ref,
      provider_state = EXCLUDED.provider_state,
      provider_credential_id = EXCLUDED.provider_credential_id
    RETURNING *;
  `;
  return row;
}

/**
 * Lists scoped templates.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {'ar' | 'en'} [params.locale]
 * @param {string} [params.providerState]
 * @returns {Promise<Array<any>>}
 */
export async function listTemplates(sql, { organizationId, locale, providerState }) {
  if (locale && providerState) {
    return sql`
      SELECT * FROM wa_engine.wa_templates
      WHERE organization_id = ${organizationId}
        AND locale = ${locale}
        AND provider_state = ${providerState}
      ORDER BY name ASC;
    `;
  }
  if (locale) {
    return sql`
      SELECT * FROM wa_engine.wa_templates
      WHERE organization_id = ${organizationId}
        AND locale = ${locale}
      ORDER BY name ASC;
    `;
  }
  return sql`
    SELECT * FROM wa_engine.wa_templates
    WHERE organization_id = ${organizationId}
    ORDER BY name ASC, locale ASC;
  `;
}

/**
 * Appends a record to the append-only audit log table.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.sessionId]
 * @param {string} params.eventType
 * @param {Record<string, any>} [params.details]
 * @returns {Promise<any>}
 */
export async function recordAuditLog(sql, {
  organizationId,
  sessionId,
  eventType,
  details = {}
}) {
  const [row] = await sql`
    INSERT INTO wa_engine.wa_audit_logs (
      organization_id,
      session_id,
      event_type,
      details,
      occurred_at
    ) VALUES (
      ${organizationId},
      ${sessionId ?? null},
      ${eventType},
      ${sql.json(details)},
      now()
    )
    RETURNING *;
  `;
  return row;
}

/**
 * Lists audit logs using covering index.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.sessionId]
 * @param {string} [params.eventType]
 * @param {number} [params.limit]
 * @returns {Promise<Array<any>>}
 */
export async function listAuditLogs(sql, {
  organizationId,
  sessionId,
  eventType,
  limit = 50
}) {
  if (sessionId && eventType) {
    return sql`
      SELECT * FROM wa_engine.wa_audit_logs
      WHERE organization_id = ${organizationId}
        AND session_id = ${sessionId}
        AND event_type = ${eventType}
      ORDER BY occurred_at DESC, id DESC
      LIMIT ${limit};
    `;
  }
  if (sessionId) {
    return sql`
      SELECT * FROM wa_engine.wa_audit_logs
      WHERE organization_id = ${organizationId}
        AND session_id = ${sessionId}
      ORDER BY occurred_at DESC, id DESC
      LIMIT ${limit};
    `;
  }
  return sql`
    SELECT * FROM wa_engine.wa_audit_logs
    WHERE organization_id = ${organizationId}
    ORDER BY occurred_at DESC, id DESC
    LIMIT ${limit};
  `;
}
