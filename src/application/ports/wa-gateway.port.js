// src/application/ports/wa-gateway.port.js
// Clean Architecture Port: WhatsApp Gateway Application Dependencies & Repositories Interface
// Strict Rules: Pure JSDoc contracts, zero external imports (no postgres, no Hono, no Baileys)

/**
 * Clock abstraction to allow deterministic testing of time-dependent policies.
 * @typedef {Object} IClock
 * @property {() => Date} now
 */

/**
 * Deterministic Safety Guard interface for AI Agent and Automation outbound messages.
 * @typedef {Object} IDeterministicGuard
 * @property {(text: string, context: Record<string, any>) => Promise<{ allowed: boolean, reason?: string }>} verifyOutbound
 */

/**
 * Post-Commit Real-Time Event Publisher interface.
 * @typedef {Object} IEventPublisher
 * @property {(organizationId: string, eventName: string, payload: any) => void} publishAfterCommit
 */

/**
 * Database Unit of Work / Transaction abstraction.
 * @typedef {Object} IUnitOfWork
 * @property {<T>(work: (tx: any) => Promise<T>) => Promise<T>} runInTransaction
 */

/**
 * Session storage repository interface.
 * @typedef {Object} IWaSessionRepository
 * @property {(organizationId: string, sessionId: string) => Promise<any>} getSession
 * @property {(organizationId: string, limit?: number) => Promise<any[]>} listSessions
 * @property {(sessionData: any, tx?: any) => Promise<any>} upsertSession
 * @property {(params: { organizationId: string, sessionId: string, riskAcknowledged: boolean, actorUserId: string, now: Date }, tx?: any) => Promise<void>} acknowledgeRiskAndActivate
 * @property {(params: { organizationId: string, sessionId: string, generation: number, status: string }, tx?: any) => Promise<void>} updateSessionState
 */

/**
 * Ingress and message deduplication repository interface.
 * @typedef {Object} IWaIngressRepository
 * @property {(event: import('./channel.port.js').NormalizedInboundEvent, tx?: any) => Promise<{ inserted: boolean, messageId: string }>} ingestEvent
 * @property {(organizationId: string, channel: string, externalId: string) => Promise<boolean>} existsExternalMessage
 */

/**
 * Outbox dispatch and lease repository interface.
 * @typedef {Object} IWaDispatchRepository
 * @property {(organizationId: string, task: any, tx?: any) => Promise<string>} enqueueTask
 * @property {(params: { eventTypes: string[], batchSize: number, leaseDurationSeconds: number, now: Date }) => Promise<any[]>} claimTasksWithLease
 * @property {(taskId: string, leaseToken: string, tx?: any) => Promise<void>} completeTask
 * @property {(taskId: string, leaseToken: string, errorMsg: string, tx?: any) => Promise<void>} releaseTask
 */

/**
 * Admin storage repository interface (API keys, webhooks, templates, rules, audit logs).
 * @typedef {Object} IWaAdminRepository
 * @property {(keyData: any, tx?: any) => Promise<any>} createApiKey
 * @property {(keyDigest: Buffer) => Promise<any>} getApiKeyByDigest
 * @property {(webhookData: any, tx?: any) => Promise<any>} createWebhook
 * @property {(organizationId: string, webhookId: string) => Promise<any>} getWebhook
 * @property {(logData: any, tx?: any) => Promise<void>} recordAuditLog
 */
