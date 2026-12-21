// src/application/ports/crm.port.js
// CRM Domain Entity Models and Repository Ports
// Pure JSDoc contracts — zero infrastructure imports

/**
 * @typedef {'whatsapp' | 'instagram' | 'messenger' | 'tiktok'} ChannelType
 * @typedef {'open' | 'closed'} ConversationStatus
 * @typedef {'inbound' | 'outbound'} MessageDirection
 * @typedef {'pending' | 'sent' | 'delivered' | 'read'} MessageStatus
 * @typedef {'available' | 'soft_locked' | 'hard_reserved' | 'sold' | 'revoked'} CatalogStatus
 * @typedef {'active' | 'released' | 'expired'} HoldStatus
 */

/**
 * @typedef {Object} ConversationDTO
 * @property {string} id - UUID
 * @property {string} contactId - UUID
 * @property {string} contactName
 * @property {ChannelType} channel
 * @property {ConversationStatus} status
 * @property {string} lastMessageAt - ISO RFC3339
 */

/**
 * @typedef {Object} MessageDTO
 * @property {string} id - UUID
 * @property {string} conversationId - UUID
 * @property {MessageDirection} direction
 * @property {string | null} body
 * @property {MessageStatus} status
 * @property {string} createdAt - ISO RFC3339
 */

/**
 * @typedef {Object} LeadDTO
 * @property {string} id - UUID
 * @property {string} contactId - UUID
 * @property {string} stageId - UUID
 * @property {string} title
 * @property {string} createdAt - ISO RFC3339
 */

/**
 * @typedef {Object} PipelineStageDTO
 * @property {string} id - UUID
 * @property {string} name
 * @property {number} position
 */

/**
 * @typedef {Object} ContactDTO
 * @property {string} id - UUID
 * @property {string} displayName
 * @property {string | null} phone
 * @property {string | null} email
 */

/**
 * @typedef {Object} BookingDTO
 * @property {string} id - UUID
 * @property {string} contactId - UUID
 * @property {string} title
 * @property {string} startsAt - ISO RFC3339
 * @property {string} endsAt - ISO RFC3339
 * @property {string} status
 */

/**
 * @typedef {Object} ResultsCountsDTO
 * @property {number} inboundMessages
 * @property {number} outboundMessages
 * @property {number} newLeads
 * @property {number} scheduledBookings
 * @property {number} confirmedBookings
 * @property {number} completedBookings
 * @property {number} cancelledBookings
 */

/**
 * @typedef {Object} ResultsDTO
 * @property {string} from - ISO RFC3339
 * @property {string} to - ISO RFC3339
 * @property {ResultsCountsDTO} counts
 */

/**
 * @template T
 * @typedef {Object} PaginatedResult
 * @property {T[]} items
 * @property {string | null} nextCursor
 */

/**
 * @typedef {Object} InboxRepositoryPort
 * @property {(orgId: string, options: { channel?: ChannelType, limit?: number, cursor?: string | null }) => Promise<PaginatedResult<ConversationDTO>>} listConversations
 * @property {(orgId: string, convId: string, options: { limit?: number, cursor?: string | null }) => Promise<PaginatedResult<MessageDTO>>} listMessages
 * @property {(orgId: string, convId: string, status: ConversationStatus) => Promise<ConversationDTO | null>} updateConversationStatus
 * @property {(orgId: string, data: { channel: ChannelType, externalMessageId?: string | null, contactId: string, direction: MessageDirection, body?: string | null, status: MessageStatus }) => Promise<{ inserted: boolean, messageId: string, conversationId: string }>} ingestMessageAtomic
 */

/**
 * @typedef {Object} PipelineRepositoryPort
 * @property {(orgId: string) => Promise<PipelineStageDTO[]>} listStages
 * @property {(orgId: string, stageId: string, options: { limit?: number, cursor?: string | null }) => Promise<PaginatedResult<LeadDTO>>} listLeadsByStage
 * @property {(orgId: string, leadId: string, toStageId: string, actorUserId: string) => Promise<LeadDTO | null>} moveLeadStageAtomic
 */

/**
 * @typedef {Object} ContactsRepositoryPort
 * @property {(orgId: string, options: { queryPrefix?: string, limit?: number, cursor?: string | null }) => Promise<PaginatedResult<ContactDTO>>} searchContacts
 */

/**
 * @typedef {Object} BookingsRepositoryPort
 * @property {(orgId: string, fromDate: Date, toDate: Date, options: { limit?: number, cursor?: string | null }) => Promise<PaginatedResult<BookingDTO>>} listBookingsInRange
 */

/**
 * @typedef {Object} ResultsRepositoryPort
 * @property {(orgId: string, fromDate: Date, toDate: Date) => Promise<ResultsDTO>} getResultsSummary
 */

export {};
