/**
 * @callback listConversations
 * Lists scoped conversations ordered by last message recency.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.channel]
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback listMessages
 * Lists scoped messages for a conversation ordered by creation time descending.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback listStages
 * Lists pipeline stages for an organization in ascending position order.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback listLeadsByStage
 * Lists leads in a specific stage ordered by created_at DESC.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.stageId
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback listContacts
 * Lists scoped contacts with optional prefix search.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.query] Prefix query string (up to 80 chars)
 * @param {number} [params.limit] Default 25
 * @param {string[]} [params.cursor] Opaque cursor
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback listBookings
 * Lists scoped bookings within a date interval [from, to).
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {Date | string} params.from Start timestamp (inclusive)
 * @param {Date | string} params.to End timestamp (exclusive)
 * @param {number} [params.limit] Default 25
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */

/**
 * @callback getResultsCounts
 * Gets aggregated business counts in [from, to) for an organization.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {Date | string} params.from
 * @param {Date | string} params.to
 * @returns {Promise<{
 *   inboundMessages: number,
 *   outboundMessages: number,
 *   newLeads: number,
 *   scheduledBookings: number,
 *   confirmedBookings: number,
 *   completedBookings: number,
 *   cancelledBookings: number
 * }>}
 */

/**
 * @callback ingestMessageAtomic
 * Ingests a message atomically.
 * Guarantees that only a new row advances last_message_at or enqueues inbound_buffer.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} params.channel
 * @param {string} [params.externalMessageId]
 * @param {'inbound' | 'outbound'} params.direction
 * @param {string} params.body
 * @param {'pending' | 'sent' | 'delivered' | 'read'} [params.status]
 * @returns {Promise<{ inserted: boolean, message: any }>}
 */

/**
 * @callback updateConversationStatus
 * Updates conversation status.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {'open' | 'closed'} params.status
 * @returns {Promise<{ changed: boolean, conversation: any }>}
 */

/**
 * @callback findUserByEmailAndSlug
 * Finds user and active membership by email and organization slug.
 *
 * @param {Object} params
 * @param {string} params.email
 * @param {string} params.organizationSlug
 * @returns {Promise<{ user: any, member: any, organization: any } | null>}
 */

/**
 * @callback findSessionByTokenDigest
 * Finds an active unrevoked session by its 32-byte token digest.
 * Verifies that the associated member is active and session is unexpired.
 *
 * @param {Buffer} tokenDigest Exactly 32 bytes
 * @returns {Promise<{ session: any, user: any, organization: any, role: string } | null>}
 */

/**
 * @callback createSession
 * Creates a new server session.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.userId
 * @param {Buffer} params.tokenDigest
 * @param {number} [params.ttlSeconds] Default 8 hours (28800s)
 * @returns {Promise<any>}
 */

/**
 * @callback revokeSession
 * Revokes a session by its token digest.
 *
 * @param {Buffer} tokenDigest
 * @returns {Promise<boolean>} True if a session was revoked
 */

/**
 * @callback verifyPassword
 * Verifies a plaintext password against a stored scrypt verifier.
 *
 * @param {string} password Plaintext password
 * @param {string} verifier Stored verifier string
 * @returns {Promise<boolean>}
 */

/**
 * @callback generateOpaqueToken
 * Generates an opaque random 32-byte session token encoded as base64url.
 * @returns {string}
 */

/**
 * @callback hashToken
 * Computes the SHA-256 digest of an opaque token.
 * @param {string} token
 * @returns {Buffer} Exactly 32-byte Buffer
 */

/**
 * @callback moveLeadStageAtomic
 * Moves a lead to a new stage atomically:
 * 1. Locks the lead row FOR UPDATE
 * 2. Checks if destination is identical (no-op)
 * 3. Updates lead stage
 * 4. Appends to lead_stage_events (append-only)
 * 5. Inserts an outbox row in the same transaction
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.leadId
 * @param {string} params.targetStageId
 * @param {string} params.actorUserId
 * @returns {Promise<{ moved: boolean, isNoOp: boolean, lead: any, event?: any, outbox?: any }>}
 */

/**
 * @typedef {Object} Operations
 * @property {listConversations} listConversations
 * @property {listMessages} listMessages
 * @property {listStages} listStages
 * @property {listLeadsByStage} listLeadsByStage
 * @property {listContacts} listContacts
 * @property {listBookings} listBookings
 * @property {getResultsCounts} getResultsCounts
 * @property {ingestMessageAtomic} ingestMessageAtomic
 * @property {updateConversationStatus} updateConversationStatus
 * @property {findUserByEmailAndSlug} findUserByEmailAndSlug
 * @property {findSessionByTokenDigest} findSessionByTokenDigest
 * @property {createSession} createSession
 * @property {revokeSession} revokeSession
 * @property {verifyPassword} verifyPassword
 * @property {generateOpaqueToken} generateOpaqueToken
 * @property {hashToken} hashToken
 * @property {string} DUMMY_VERIFIER
 * @property {moveLeadStageAtomic} moveLeadStageAtomic
 */
export {};
