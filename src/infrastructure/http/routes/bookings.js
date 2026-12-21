import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/bookings.js
// Bookings routes: Date-filtered booking list

import { Hono } from "hono";
import { getBookingsView } from "../../../application/use-cases/get-crm-views.js";
import { parseDateRange, pagination, page, jsonSuccess, jsonError } from "../transport.js";

/**
 * Creates bookings router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @returns {Hono}
 */
export function createBookingsRoutes({ sql }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/bookings
  router.get("/", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const fromStr = c.req.query("from");
    const toStr = c.req.query("to");
    const {limit, cursor, scope} = pagination(c);

    try {
      const { from, to } = parseDateRange(fromStr, toStr);

      const items = await getBookingsView(operations, {
        organizationId: org.id,
        from,
        to,
        limit: limit + 1,
        cursor
      });
    return jsonSuccess(c, page(items, limit, scope));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "DATE_RANGE_EXCEEDED") {
        return jsonError(c, "DATE_RANGE_EXCEEDED", 400);
      }
      return jsonError(c, "INVALID_DATE_RANGE", 400);
    }
  });

  return router;
}
