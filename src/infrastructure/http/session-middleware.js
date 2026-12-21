import { createOperations } from "../operations.js";
// src/infrastructure/http/session-middleware.js
// Session authentication, CSRF origin verification, and payload size guard middleware

import { validateSession } from "../../application/use-cases/manage-session.js";
import { jsonError } from "./transport.js";

/**
 * Creates authentication and tenant context middleware.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @param {string} params.configuredOrigin
 * @returns {import('hono').MiddlewareHandler}
 */
export function sessionMiddleware({ sql, configuredOrigin }) {
  const operations = createOperations(sql);
  return async (c, next) => {
    const path = c.req.path;

    // Public / Independently-Authenticated routes bypass CRM cookie & origin checks
    if (path.startsWith("/hooks/providers/") || path.startsWith("/api/wa-integrations/")) {
      return next();
    }

    // Origin verification for mutations (CSRF defense)
    const method = c.req.method.toUpperCase();
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      const origin = c.req.header("origin");
      if (origin !== configuredOrigin) return jsonError(c, "ORIGIN_MISMATCH", 403);
      if (path !== "/api/auth/logout" && c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return jsonError(c, "INVALID_CONTENT_TYPE", 400);
      }
    }

    // Payload size guard: reject bodies > 16 KiB
    const contentLength = parseInt(c.req.header("content-length") || "0", 10);
    if (contentLength > 16384) {
      return jsonError(c, "PAYLOAD_TOO_LARGE", 413);
    }

    if (Object.keys(c.req.query()).some(k => k === "organizationId" || k === "organization_id")) return jsonError(c, "INVALID_TENANT_OVERRIDE", 400);
    if (path.startsWith("/api/") && ["POST", "PUT", "PATCH"].includes(method) && path !== "/api/auth/logout") {
      try {
        const body = await c.req.json();
        if (!body || typeof body !== "object" || Array.isArray(body) || "organizationId" in body || "organization_id" in body) return jsonError(c, "INVALID_PAYLOAD", 400);
      } catch { return jsonError(c, "INVALID_PAYLOAD", 400); }
    }
    if (["/health", "/api/auth/login", "/api/preferences/locale", "/login", "/favicon.ico"].includes(path) || path.startsWith("/static/")) {
      return next();
    }
    // Extract session token from cookie
    const cookieHeader = c.req.header("cookie") || "";
    const cookies = Object.fromEntries(
      cookieHeader
        .split(";")
        .map((pair) => pair.trim().split("="))
        .filter(([k]) => Boolean(k))
        .map(([k, ...v]) => [k, v.join("=")])
    );

    const token = cookies.ms_crm_session;
    if (path === "/api/auth/logout") {
      c.set("sessionToken", token);
      return next();
    }
    if (!token) {
      if (path.startsWith("/api/")) {
        return jsonError(c, "UNAUTHORIZED", 401);
      }
      return c.redirect("/login");
    }

    const sessionData = await validateSession({ token, operations });
    if (!sessionData) {
      if (path.startsWith("/api/")) {
        return jsonError(c, "UNAUTHORIZED", 401);
      }
      return c.redirect("/login");
    }

    // Populate validated server session in context
    c.set("expiresAt", sessionData.expiresAt);
    c.set("user", sessionData.user);
    c.set("organization", sessionData.organization);
    c.set("role", sessionData.role);
    c.set("member", { role: sessionData.role, user_id: sessionData.user.id });
    c.set("sessionToken", token);

    return next();
  };
}
