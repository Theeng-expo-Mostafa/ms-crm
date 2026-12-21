// src/infrastructure/db/repositories/auth.js
// Authentication and Session repository
// DDIA: Composite tenant keys, token digest lookups, session revocation

/**
 * Finds user and active membership by email and organization slug.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.email
 * @param {string} params.organizationSlug
 * @returns {Promise<{ user: any, member: any, organization: any } | null>}
 */
export async function findUserByEmailAndSlug(sql, { email, organizationSlug }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedSlug = organizationSlug.trim().toLowerCase();

  const [row] = await sql`
    SELECT 
      u.id AS user_id,
      u.email,
      u.password_verifier,
      u.display_name,
      m.id AS member_id,
      m.role,
      m.active AS member_active,
      o.id AS organization_id,
      o.slug AS organization_slug,
      o.name AS organization_name
    FROM crm.organizations o
    JOIN crm.members m ON m.organization_id = o.id
    JOIN crm.users u ON u.id = m.user_id
    WHERE o.slug = ${normalizedSlug}
      AND u.email = ${normalizedEmail}
    LIMIT 1;
  `;

  if (!row) {
    return null;
  }

  return {
    user: {
      id: row.user_id,
      email: row.email,
      password_verifier: row.password_verifier,
      display_name: row.display_name
    },
    member: {
      id: row.member_id,
      role: row.role,
      active: row.member_active
    },
    organization: {
      id: row.organization_id,
      slug: row.organization_slug,
      name: row.organization_name
    }
  };
}

/**
 * Finds an active unrevoked session by its 32-byte token digest.
 * Verifies that the associated member is active and session is unexpired.
 *
 * @param {import('postgres').Sql} sql
 * @param {Buffer} tokenDigest Exactly 32 bytes
 * @returns {Promise<{ session: any, user: any, organization: any, role: string } | null>}
 */
export async function findSessionByTokenDigest(sql, tokenDigest) {
  const [row] = await sql`
    SELECT 
      s.id AS session_id,
      s.organization_id,
      s.user_id,
      s.expires_at,
      s.revoked_at,
      m.role,
      m.active AS member_active,
      u.email,
      u.display_name,
      o.slug AS organization_slug,
      o.name AS organization_name
    FROM crm.sessions s
    JOIN crm.members m ON m.organization_id = s.organization_id AND m.user_id = s.user_id
    JOIN crm.users u ON u.id = s.user_id
    JOIN crm.organizations o ON o.id = s.organization_id
    WHERE s.token_digest = ${tokenDigest}
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND m.active = true
    LIMIT 1;
  `;

  if (!row) {
    return null;
  }

  return {
    session: {
      id: row.session_id,
      expiresAt: row.expires_at
    },
    user: {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name
    },
    organization: {
      id: row.organization_id,
      slug: row.organization_slug,
      name: row.organization_name
    },
    role: row.role
  };
}

/**
 * Creates a new server session.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.userId
 * @param {Buffer} params.tokenDigest
 * @param {number} [params.ttlSeconds] Default 8 hours (28800s)
 * @returns {Promise<any>}
 */
export async function createSession(sql, { organizationId, userId, tokenDigest, ttlSeconds = 28800 }) {
  const [session] = await sql`
    INSERT INTO crm.sessions (
      organization_id,
      user_id,
      token_digest,
      expires_at
    ) VALUES (
      ${organizationId},
      ${userId},
      ${tokenDigest},
      now() + (${ttlSeconds} * interval '1 second')
    )
    RETURNING id, organization_id, user_id, created_at, expires_at;
  `;
  return session;
}

/**
 * Revokes a session by its token digest.
 *
 * @param {import('postgres').Sql} sql
 * @param {Buffer} tokenDigest
 * @returns {Promise<boolean>} True if a session was revoked
 */
export async function revokeSession(sql, tokenDigest) {
  const [row] = await sql`
    UPDATE crm.sessions
    SET revoked_at = now()
    WHERE token_digest = ${tokenDigest}
      AND revoked_at IS NULL
    RETURNING id;
  `;
  return Boolean(row);
}
