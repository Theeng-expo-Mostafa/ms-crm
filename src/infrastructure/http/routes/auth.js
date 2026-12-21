import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/auth.js
// Authentication, Session lifecycle, and Locale preference routes

import { Hono } from "hono";
import { login, logout } from "../../../application/use-cases/manage-session.js";
import { jsonSuccess, jsonError } from "../transport.js";

/**
 * Creates auth and preferences router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @param {import("../events-bus.js").EventsBus} params.eventsBus
 * @param {boolean} params.isProduction
 * @returns {Hono}
 */
export function createAuthRoutes({ sql, isProduction, eventsBus }) {
  const operations = createOperations(sql);
  const router = new Hono();

  /** @type {Map<string, {count: number, until: number}>} */
  const attempts = new Map();

  // POST /api/auth/login
  router.post("/auth/login", async (c) => {
    try {
      const body = await c.req.json();
      const { email, password, organizationSlug } = body;

      if (typeof email !== "string" || !email.trim() || email.length > 320 || typeof password !== "string" || !password || typeof organizationSlug !== "string" || !organizationSlug || organizationSlug.length > 128) {
        return jsonError(c, "MISSING_REQUIRED_FIELDS", 400);
      }

      if (typeof password === "string" && Buffer.byteLength(password, "utf8") > 1024) {
        return jsonError(c, "PASSWORD_TOO_LONG", 400);
      }

      const now = Date.now();
      const address = (/** @type {{incoming?: import("node:http").IncomingMessage}} */ (c.env))?.incoming?.socket.remoteAddress ?? "local";
      const normalized = email.trim().toLowerCase();
      const key = JSON.stringify([address, organizationSlug, normalized]);
      const entry = attempts.get(key);
      if (!entry || entry.until <= now) {
        if (attempts.size >= 4096) {
          for (const [k, record] of attempts) if (record.until <= now) attempts.delete(k);
          if (attempts.size >= 4096) return jsonError(c, "RATE_LIMITED", 429);
        }
        attempts.set(key, {count: 1, until: now + 60000});
      } else if (++entry.count > 10) return jsonError(c, "RATE_LIMITED", 429);
      const result = await login({
        email: normalized,
        password,
        organizationSlug,
        operations
      });

      attempts.delete(key);
      // Set ms_crm_session cookie
      // HttpOnly, SameSite=Lax, Path=/, Max-Age=28800 (8 hours), Secure on HTTPS/production
      const cookieParts = [
        `ms_crm_session=${encodeURIComponent(result.token)}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        "Max-Age=28800"
      ];
      if (isProduction) {
        cookieParts.push("Secure");
      }
      c.header("Set-Cookie", cookieParts.join("; "));

      return jsonSuccess(c, result.session, 200);
    } catch (err) {
      if (err instanceof Error && err.message === "HASH_BUSY") return jsonError(c, "RATE_LIMITED", 429);
      if (err instanceof Error && err.message === "INVALID_CREDENTIALS") return jsonError(c, "INVALID_CREDENTIALS", 401);
      throw err;
    }
  });

  // GET /api/auth/session
  router.get("/auth/session", async (c) => {
    const user = /** @type {any} */ (c).get("user");
    const organization = /** @type {any} */ (c).get("organization");
    const role = /** @type {any} */ (c).get("role");

    if (!user || !organization) {
      return jsonError(c, "UNAUTHORIZED", 401);
    }

    return jsonSuccess(c, {
      user: {
        id: user.id,
        displayName: user.displayName
      },
      organization: {
        id: organization.id,
        slug: organization.slug,
        name: organization.name
      },
      expiresAt: /** @type {any} */ (c).get("expiresAt"),
      role
    });
  });

  // POST /api/auth/logout
  router.post("/auth/logout", async (c) => {
    const token = /** @type {string | undefined} */ (/** @type {any} */ (c).get("sessionToken"));
    if (token) {
      await logout({ token, operations });
      eventsBus.closeSession(token);
    }

    // Expire cookie
    const cookieParts = [
      "ms_crm_session=",
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=0",
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT"
    ];
    if (isProduction) {
      cookieParts.push("Secure");
    }
    c.header("Set-Cookie", cookieParts.join("; "));

    return c.body(null, 204);
  });

  // PUT /api/preferences/locale
  router.put("/preferences/locale", async (c) => {
    try {
      const body = await c.req.json();
      const { locale } = body;

      if (locale !== "ar" && locale !== "en") {
        return jsonError(c, "INVALID_LOCALE", 400);
      }

      // Store ms_crm_locale for 1 year
      const cookieParts = [
        `ms_crm_locale=${encodeURIComponent(locale)}`,
        "Path=/",
        "SameSite=Lax",
        "Max-Age=31536000" // 1 year
      ];
      if (isProduction) {
        cookieParts.push("Secure");
      }
      c.header("Set-Cookie", cookieParts.join("; "));

      return c.body(null, 204);
    } catch {
      return jsonError(c, "INVALID_PAYLOAD", 400);
    }
  });

  return router;
}
