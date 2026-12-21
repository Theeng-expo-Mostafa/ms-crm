// src/infrastructure/db/repositories/contacts.js
// Contacts repository: Searchable list, case-insensitive literal prefix, tenant scoped
// DDIA: Pattern wildcard escaping, cursor pagination

/**
 * Escapes SQL LIKE / ILIKE wildcards ('%', '_', '\') so search is purely literal.
 * @param {string} str
 * @returns {string}
 */
export function escapeLikePattern(str) {
  return str.replace(/([%_\\])/g, "\\$1");
}

/**
 * Lists scoped contacts with optional prefix search.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} [params.query] Prefix query string (up to 80 chars)
 * @param {number} [params.limit] Default 25
 * @param {string[]} [params.cursor] Opaque cursor
 * @returns {Promise<Array<any>>}
 */
export async function listContacts(sql, { organizationId, query, limit = 25, cursor }) {
  const boundedLimit = Math.max(1, Math.min(101, limit));

  if (query && query.trim()) {
    const escaped = escapeLikePattern(query.trim()) + "%";
    return cursor
      ? sql`
          SELECT id, display_name, phone, email, created_at
          FROM crm.contacts
          WHERE organization_id = ${organizationId}
            AND display_name ILIKE ${escaped}
            AND (display_name, id) > (${cursor[0]}, ${cursor[1]})
          ORDER BY display_name ASC, id ASC
          LIMIT ${boundedLimit};
        `
      : sql`
          SELECT id, display_name, phone, email, created_at
          FROM crm.contacts
          WHERE organization_id = ${organizationId}
            AND display_name ILIKE ${escaped}
          ORDER BY display_name ASC, id ASC
          LIMIT ${boundedLimit};
        `;
  }

  return cursor
    ? sql`
        SELECT id, display_name, phone, email, created_at
        FROM crm.contacts
        WHERE organization_id = ${organizationId}
          AND (display_name, id) > (${cursor[0]}, ${cursor[1]})
        ORDER BY display_name ASC, id ASC
        LIMIT ${boundedLimit};
      `
    : sql`
        SELECT id, display_name, phone, email, created_at
        FROM crm.contacts
        WHERE organization_id = ${organizationId}
        ORDER BY display_name ASC, id ASC
        LIMIT ${boundedLimit};
      `;
}

/**
 * Gets a contact by ID within an organization.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.contactId
 * @returns {Promise<any>}
 */
export async function getContactById(sql, { organizationId, contactId }) {
  const [row] = await sql`
    SELECT id, display_name, phone, email, created_at
    FROM crm.contacts
    WHERE organization_id = ${organizationId}
      AND id = ${contactId};
  `;
  return row ?? null;
}
