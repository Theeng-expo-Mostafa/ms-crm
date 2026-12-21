import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/results.js
// Results routes: Aggregated metrics in date range

import { Hono } from "hono";
import { getResultsView } from "../../../application/use-cases/get-crm-views.js";
import { parseDateRange, jsonSuccess, jsonError } from "../transport.js";

/**
 * Creates results router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @returns {Hono}
 */
export function createResultsRoutes({ sql }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/results
  router.get("/", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const fromStr = c.req.query("from");
    const toStr = c.req.query("to");

    try {
      const { from, to } = parseDateRange(fromStr, toStr);

      const result = await getResultsView(operations, {
        organizationId: org.id,
        from,
        to
      });

      return jsonSuccess(c, result);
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
