// src/application/ports/auth.port.js
// Authentication and Authorization Port
// Pure JSDoc contract — zero infrastructure imports

/**
 * @typedef {Object} AuthenticatedUser
 * @property {string} id - UUID
 * @property {string} email
 * @property {string} displayName
 * @property {Date} createdAt
 */

/**
 * @typedef {Object} AuthenticatedMember
 * @property {string} id - UUID
 * @property {string} organizationId - UUID
 * @property {string} userId - UUID
 * @property {'OWNER' | 'STAFF'} role
 * @property {boolean} active
 * @property {Date} createdAt
 */

/**
 * @typedef {Object} AuthenticatedOrganization
 * @property {string} id - UUID
 * @property {string} slug
 * @property {string} name
 * @property {Date} createdAt
 */

/**
 * @typedef {Object} SessionContext
 * @property {string} sessionId - UUID
 * @property {string} organizationId - UUID
 * @property {string} userId - UUID
 * @property {AuthenticatedUser} user
 * @property {AuthenticatedOrganization} organization
 * @property {'OWNER' | 'STAFF'} role
 * @property {Date} expiresAt
 */

/**
 * @typedef {Object} LoginCredentials
 * @property {string} email
 * @property {string} password
 * @property {string} organizationSlug
 */

/**
 * @typedef {Object} AuthRepositoryPort
 * @property {(email: string, orgSlug: string) => Promise<{ user: AuthenticatedUser, member: AuthenticatedMember, org: AuthenticatedOrganization, passwordVerifier: string } | null>} findAccountForLogin
 * @property {(sessionId: string, orgId: string, userId: string, tokenDigest: Buffer, expiresAt: Date) => Promise<void>} createSession
 * @property {(tokenDigest: Buffer) => Promise<SessionContext | null>} findSessionByTokenDigest
 * @property {(sessionId: string) => Promise<void>} revokeSession
 */

/**
 * @typedef {Object} PasswordVerifierPort
 * @property {(password: string, verifier: string) => Promise<boolean>} verifyPassword
 * @property {(password: string) => Promise<string>} hashPassword
 * @property {() => Promise<boolean>} runDummyVerification
 */

/**
 * @typedef {Object} TokenGeneratorPort
 * @property {() => { token: string, digest: Buffer }} generateSessionToken
 * @property {(token: string) => Buffer} digestToken
 */

export {};
