// src/infrastructure/db/repositories/bookings.js
// Bookings repository: Date-range filtering, exclusive end timestamps, tenant scoped
// DDIA: starts_at in [from, to), ordered by starts_at ASC, id ASC

/**
 * Lists scoped bookings within a date interval [from, to).
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {Date | string} params.from Start timestamp (inclusive)
 * @param {Date | string} params.to End timestamp (exclusive)
 * @param {number} [params.limit] Default 25
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */
export async function listBookings(sql, { organizationId, from, to, limit = 25, cursor }) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  const boundedLimit = Math.max(1, Math.min(101, limit));

  return cursor
    ? sql`
        SELECT b.starts_at::text AS sort_key, b.id, b.contact_id, b.title, b.starts_at, b.ends_at, b.status,
               c.display_name AS contact_name
        FROM crm.bookings b
        JOIN crm.contacts c ON c.organization_id = b.organization_id AND c.id = b.contact_id
        WHERE b.organization_id = ${organizationId}
          AND b.starts_at >= ${fromDate}
          AND b.starts_at < ${toDate}
          AND (b.starts_at, b.id) > (${cursor[0]}, ${cursor[1]})
        ORDER BY b.starts_at ASC, b.id ASC
        LIMIT ${boundedLimit};
      `
    : sql`
        SELECT b.starts_at::text AS sort_key, b.id, b.contact_id, b.title, b.starts_at, b.ends_at, b.status,
               c.display_name AS contact_name
        FROM crm.bookings b
        JOIN crm.contacts c ON c.organization_id = b.organization_id AND c.id = b.contact_id
        WHERE b.organization_id = ${organizationId}
          AND b.starts_at >= ${fromDate}
          AND b.starts_at < ${toDate}
        ORDER BY b.starts_at ASC, b.id ASC
        LIMIT ${boundedLimit};
      `;
}
