// src/application/use-cases/manage-session.js
// Session Management Use Case: login, session validation, logout
// Clean Architecture & DDIA: Opaque token generation, constant-time verification, generic auth errors


/**
 * Authenticates a user and creates an 8-hour session.
 *
 * @param {Object} params
 * @param {string} params.email
 * @param {string} params.password
 * @param {string} params.organizationSlug
 * @param {import('../ports/operations.js').Operations} params.operations
 * @returns {Promise<{
 *   token: string,
 *   session: {
 *     user: { id: string, displayName: string },
 *     organization: { id: string, slug: string, name: string },
 *     role: string,
 *     expiresAt: string
 *   }
 * }>}
 */
export async function login({ email, password, organizationSlug, operations }) {
  if (!email || !password || !organizationSlug) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const record = await operations.findUserByEmailAndSlug({ email, organizationSlug });

  if (!record || !record.member.active) {
    // Run dummy verification to prevent timing attacks on nonexistent accounts
    await operations.verifyPassword(password, operations.DUMMY_VERIFIER);
    throw new Error("INVALID_CREDENTIALS");
  }

  const validPassword = await operations.verifyPassword(password, record.user.password_verifier);
  if (!validPassword) {
    throw new Error("INVALID_CREDENTIALS");
  }

  // Generate cryptographically secure opaque token
  const token = operations.generateOpaqueToken();
  const tokenDigest = operations.hashToken(token);

  // 8-hour session
  const sessionRow = await operations.createSession({
    organizationId: record.organization.id,
    userId: record.user.id,
    tokenDigest,
    ttlSeconds: 28800
  });

  return {
    token,
    session: {
      user: {
        id: record.user.id,
        displayName: record.user.display_name
      },
      organization: {
        id: record.organization.id,
        slug: record.organization.slug,
        name: record.organization.name
      },
      role: record.member.role,
      expiresAt: new Date(sessionRow.expires_at).toISOString()
    }
  };
}

/**
 * Validates a session token from request cookie.
 *
 * @param {Object} params
 * @param {string} params.token
 * @param {import('../ports/operations.js').Operations} params.operations
 * @returns {Promise<{
 *   user: { id: string, email: string, displayName: string },
 *   organization: { id: string, slug: string, name: string },
 *   role: string,
 *   expiresAt: string
 * } | null>}
 */
export async function validateSession({ token, operations }) {
  if (!token || typeof token !== "string") {
    return null;
  }

  const tokenDigest = operations.hashToken(token);
  const sessionData = await operations.findSessionByTokenDigest(tokenDigest);

  if (!sessionData) {
    return null;
  }

  return {
    user: sessionData.user,
    organization: sessionData.organization,
    role: sessionData.role,
    expiresAt: new Date(sessionData.session.expiresAt).toISOString()
  };
}

/**
 * Logs out and revokes a session immediately.
 *
 * @param {Object} params
 * @param {string} [params.token]
 * @param {import('../ports/operations.js').Operations} params.operations
 * @returns {Promise<boolean>}
 */
export async function logout({ token, operations }) {
  if (!token) {
    return true; // Idempotent
  }
  const tokenDigest = operations.hashToken(token);
  return operations.revokeSession(tokenDigest);
}
