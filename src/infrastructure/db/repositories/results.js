// src/infrastructure/db/repositories/results.js
// Results repository: Aggregations for CRM business metrics in [from, to) range
// DDIA: Filtered counts in a single query round-trip

/**
 * Gets aggregated business counts in [from, to) for an organization.
 *
 * @param {import('postgres').Sql} sql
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
export async function getResultsCounts(sql, { organizationId, from, to }) {
  const fromDate = new Date(from);
  const toDate = new Date(to);

  // Single statement: one round-trip, one scan per source table.
  const [counts] = await sql`
    WITH message_counts AS (
      SELECT
        COUNT(*) FILTER (WHERE direction = 'inbound') AS inbound,
        COUNT(*) FILTER (WHERE direction = 'outbound') AS outbound
      FROM crm.messages
      WHERE organization_id = ${organizationId}
        AND created_at >= ${fromDate}
        AND created_at < ${toDate}
    ), lead_counts AS (
      SELECT COUNT(*) AS leads
      FROM crm.leads
      WHERE organization_id = ${organizationId}
        AND created_at >= ${fromDate}
        AND created_at < ${toDate}
    ), booking_counts AS (
      SELECT
        COUNT(*) FILTER (WHERE status = 'scheduled') AS scheduled,
        COUNT(*) FILTER (WHERE status = 'confirmed') AS confirmed,
        COUNT(*) FILTER (WHERE status = 'completed') AS completed,
        COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
      FROM crm.bookings
      WHERE organization_id = ${organizationId}
        AND starts_at >= ${fromDate}
        AND starts_at < ${toDate}
    )
    SELECT
      m.inbound,
      m.outbound,
      l.leads,
      b.scheduled,
      b.confirmed,
      b.completed,
      b.cancelled
    FROM message_counts m
    CROSS JOIN lead_counts l
    CROSS JOIN booking_counts b;
  `;

  return {
    inboundMessages: Number(counts?.inbound ?? 0),
    outboundMessages: Number(counts?.outbound ?? 0),
    newLeads: Number(counts?.leads ?? 0),
    scheduledBookings: Number(counts?.scheduled ?? 0),
    confirmedBookings: Number(counts?.confirmed ?? 0),
    completedBookings: Number(counts?.completed ?? 0),
    cancelledBookings: Number(counts?.cancelled ?? 0)
  };
}
