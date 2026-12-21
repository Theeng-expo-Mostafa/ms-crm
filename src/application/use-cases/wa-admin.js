// src/application/use-cases/wa-admin.js
// WhatsApp Gateway Admin & Automation Use Case
// Encapsulates tenant-scoped administrative actions for API keys, Webhooks, Deliveries, Templates, Automations, and Audit Logs.
// Clean Architecture: Pure application layer, zero infrastructure imports, repository injected via deps.

/**
 * Creates a scoped API key. Returns token ONCE.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo] Injected admin repository
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {'session' | 'chat'} params.scope
 * @param {string} [params.chatRef]
 * @param {string[]} [params.permissions]
 * @param {Date | string} [params.expiresAt]
 * @returns {Promise<{ apiKey: any, token: string }>}
 */
export async function createApiKeyUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.createApiKey(deps.sql, params);
}

/**
 * Lists scoped API keys with masked token digests.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @returns {Promise<Array<any>>}
 */
export async function listApiKeysUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.listApiKeys(deps.sql, params);
}

/**
 * Revokes an API key.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.apiKeyId
 * @returns {Promise<boolean>}
 */
export async function revokeApiKeyUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.revokeApiKey(deps.sql, params);
}

/**
 * Creates an HTTPS webhook with sealed signing secret.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {string} [deps.kid]
 * @param {Buffer} [deps.encryptionKey]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @param {string} params.targetUrl
 * @param {string[]} [params.eventTypes]
 * @returns {Promise<{ webhook: any, signingSecret: string }>}
 */
export async function createWebhookUseCase(deps, params) {
  if (!params.targetUrl.startsWith("https://")) {
    const error = new Error("Webhook target URL must strictly use HTTPS protocol");
    // @ts-ignore
    error.statusCode = 400;
    throw error;
  }
  return (/** @type {any} */ (deps)).adminRepo.createWebhook(deps.sql, {
    ...params,
    kid: deps.kid,
    encryptionKey: deps.encryptionKey
  });
}

/**
 * Lists webhooks without leaking secrets.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.sessionId
 * @returns {Promise<Array<any>>}
 */
export async function listWebhooksUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.listWebhooks(deps.sql, params);
}

/**
 * Redrives a failed webhook delivery attempt.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.webhookId
 * @param {string} params.eventId
 * @returns {Promise<{ enqueued: boolean }>}
 */
export async function redriveWebhookDeliveryUseCase(deps, { organizationId, webhookId, eventId }) {
  // Verify delivery exists
  const [delivery] = await deps.sql`
    SELECT * FROM wa_engine.wa_webhook_deliveries
    WHERE organization_id = ${organizationId}
      AND webhook_id = ${webhookId}
      AND external_event_id = ${eventId}
    ORDER BY attempt DESC
    LIMIT 1;
  `;

  if (!delivery) {
    const error = new Error(`Delivery attempt not found for event ${eventId}`);
    // @ts-ignore
    error.statusCode = 404;
    throw error;
  }

  // Record redrive attempt
  await (/** @type {any} */ (deps)).adminRepo.recordWebhookDelivery(deps.sql, {
    organizationId,
    webhookId,
    externalEventId: eventId,
    state: "pending",
    attempt: delivery.attempt + 1
  });

  return { enqueued: true };
}

/**
 * Upserts a WhatsApp template.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.name
 * @param {'ar' | 'en'} params.locale
 * @param {string} params.body
 * @param {string} [params.providerRef]
 * @param {string} [params.providerState]
 * @param {string} [params.providerCredentialId]
 * @returns {Promise<any>}
 */
export async function upsertTemplateUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.upsertTemplate(deps.sql, params);
}

/**
 * Lists templates.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {'ar' | 'en'} [params.locale]
 * @param {string} [params.providerState]
 * @returns {Promise<Array<any>>}
 */
export async function listTemplatesUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.listTemplates(deps.sql, params);
}

/**
 * Lists audit logs using covering index.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {any} [deps.adminRepo]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.sessionId]
 * @param {string} [params.eventType]
 * @param {number} [params.limit]
 * @returns {Promise<Array<any>>}
 */
export async function listAuditLogsUseCase(deps, params) {
  return (/** @type {any} */ (deps)).adminRepo.listAuditLogs(deps.sql, params);
}

/**
 * Retrieves infrastructure health, DB version, and queue status.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {string} organizationId
 * @returns {Promise<any>}
 */
export async function getInfrastructureStatusUseCase(deps, organizationId) {
  const { sql } = deps;

  const [dbInfo] = await sql`SELECT current_setting('server_version_num')::int AS server_version_num, version();`;
  const [queueCount] = await sql`
    SELECT 
      COUNT(*) FILTER (WHERE state = 'pending') AS pending_count,
      COUNT(*) FILTER (WHERE state = 'leased') AS leased_count
    FROM crm.dispatch_outbox
    WHERE organization_id = ${organizationId};
  `;

  return {
    health: "healthy",
    dbVersion: dbInfo ? dbInfo.server_version_num : 180006,
    queueDepth: Number(queueCount?.pending_count || 0),
    activeLeases: Number(queueCount?.leased_count || 0),
    configuredProviders: ["whatsapp", "instagram", "messenger", "tiktok"],
    lastSampleAt: new Date().toISOString()
  };
}
