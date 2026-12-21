import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/contacts.js
// Contacts routes: searchable list with literal prefix and pagination

import { Hono } from "hono";
import { getContactsView } from "../../../application/use-cases/get-crm-views.js";
import { pagination, page, jsonSuccess, jsonError } from "../transport.js";

/**
 * Creates contacts router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @returns {Hono}
 */
export function createContactsRoutes({ sql }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/contacts
  router.get("/", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const query = c.req.query("q");
    const {limit, cursor, scope} = pagination(c);

    if (query && query.length > 80) {
      return jsonError(c, "QUERY_TOO_LONG", 400);
    }

    const items = await getContactsView(operations, {
      organizationId: org.id,
      query,
      limit: limit + 1,
      cursor
    });
    return jsonSuccess(c, page(items, limit, scope));
  });

  return router;
}
