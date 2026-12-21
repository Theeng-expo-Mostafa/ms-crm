// src/infrastructure/http/transport.js
// Standard HTTP transport helpers, response envelopes, error codes, and cursor pagination
// DDIA: Cache-Control: no-store on sensitive data, stable error codes, range parsing

/**
 * Sends a successful JSON response with Cache-Control: no-store.
 *
 * @param {import('hono').Context} c
 * @param {any} data
 * @param {any} [status]
 * @returns {Response}
 */
export function jsonSuccess(c, data, status = 200) {
  c.header("Cache-Control", "no-store");
  return /** @type {any} */ (c).json(data, status);
}

/**
 * Sends a structured error response with stable error code.
 *
 * @param {import('hono').Context} c
 * @param {string} code Stable error code
 * @param {any} [status] Default 400
 * @returns {Response}
 */
export function jsonError(c, code, status = 400) {
  c.header("Cache-Control", "no-store");
  return /** @type {any} */ (c).json({ error: { code } }, status);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks whether a route parameter or payload field is a canonical UUID.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Validates and parses a date interval [from, to).
 * - Must be valid RFC3339 timestamps.
 * - to > from.
 * - Interval must not exceed 93 days.
 *
 * @param {string | undefined} fromStr
 * @param {string | undefined} toStr
 * @returns {{ from: Date, to: Date }}
 */
export function parseDateRange(fromStr, toStr) {
  if (!fromStr || !toStr) {
    throw new Error("INVALID_DATE_RANGE");
  }

  const from = new Date(fromStr);
  const to = new Date(toStr);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    throw new Error("INVALID_DATE_RANGE");
  }

  if (to <= from) {
    throw new Error("INVALID_DATE_RANGE");
  }

  const diffMs = to.getTime() - from.getTime();
  const maxMs = 93 * 24 * 60 * 60 * 1000; // 93 days
  if (diffMs > maxMs) {
    throw new Error("DATE_RANGE_EXCEEDED");
  }

  return { from, to };
}

/**
 * Encodes sort keys and filters into an opaque base64url cursor.
 * @param {Object} payload
 * @returns {string}
 */
export function encodeCursor(payload) {
  const json = JSON.stringify(payload);
  const cursor = Buffer.from(json, "utf8").toString("base64url");
  if (cursor.length > 1024) {
    throw new Error("CURSOR_OVERFLOW");
  }
  return cursor;
}

/**
 * Decodes an opaque base64url cursor.
 * @param {string | undefined} cursor
 * @returns {any}
 */
export function decodeCursor(cursor) {
  if (!cursor) {
    return null;
  }
  if (cursor.length > 1024) {
    throw new Error("INVALID_CURSOR");
  }
  try {
    const json = Buffer.from(cursor, "base64url").toString("utf8");
    return JSON.parse(json);
  } catch {
    throw new Error("INVALID_CURSOR");
  }
}

/** @param {import("hono").Context} c */
export function pagination(c) {
  const query = c.req.query();
  const limit = Number(query.limit ?? 25);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("INVALID_LIMIT");
  const filters = Object.entries(query).filter(([key]) => key !== "limit" && key !== "cursor").sort();
  const scope = JSON.stringify([c.req.path, filters]);
  let cursor;
  if (query.cursor !== undefined) {
    try {
      const decoded = decodeCursor(query.cursor);
      const key = decoded.key;
      if (decoded.scope !== scope || !Array.isArray(key) || key.length !== 2 ||
          typeof key[0] !== "string" || !isUuid(key[1]) ||
          (!c.req.path.endsWith("/contacts") && !Number.isFinite(Date.parse(key[0])))) throw new Error();
      cursor = key;
    } catch { throw new RangeError("INVALID_CURSOR"); }
  }
  return { limit, cursor, scope };
}

/** @param {{sortKey: string, id: string}[]} rows @param {number} limit @param {string} scope */
export function page(rows, limit, scope) {
  const last = rows[limit - 1];
  const nextCursor = rows.length > limit ? encodeCursor({scope, key: [last.sortKey, last.id]}) : null;
  const items = rows.slice(0, limit).map(({sortKey, ...item}) => item);
  return {items, nextCursor};
}
