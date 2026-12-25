import { createOperations } from "../operations.js";
// src/infrastructure/http/session-middleware.js
// Session authentication, CSRF origin verification, and payload size guard middleware

import { validateSession } from "../../application/use-cases/manage-session.js";
import { createMemoryRepository } from "../db/repositories/memory.js";
import { jsonError } from "./transport.js";

/**
 * Checks whether a request is an external read/search memory API call.
 * Admin/write routes (datasets/documents/skills mutations and api-keys) always require session cookie + CSRF Origin.
 * @param {string} method
 * @param {string} path
 * @returns {boolean}
 */
function isMemoryApiKeyAllowedRoute(method, path) {
  return method === "POST" && path === "/api/memory/search";
}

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
  const memoryRepo = createMemoryRepository(sql);
  return async (c, next) => {
    const path = c.req.path;
    const method = c.req.method.toUpperCase();

    // Public / Independently-Authenticated routes bypass CRM cookie & origin checks
    if (path.startsWith("/hooks/providers/") || path.startsWith("/api/wa-integrations/")) {
      return next();
    }

    // External Memory API Key authentication (strictly scoped to read/search endpoints)
    const memApiKeyHeader = c.req.header("x-api-key");
    if (memApiKeyHeader && isMemoryApiKeyAllowedRoute(method, path)) {
      if (method === "POST") {
        if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
          return jsonError(c, "INVALID_CONTENT_TYPE", 400);
        }
        const cl = parseInt(c.req.header("content-length") || "0", 10);
        if (cl > 16384) return jsonError(c, "PAYLOAD_TOO_LARGE", 413);
        if (Object.keys(c.req.query()).some((k) => k === "organizationId" || k === "organization_id")) {
          return jsonError(c, "INVALID_TENANT_OVERRIDE", 400);
        }
        try {
          const body = await c.req.json();
          if (!body || typeof body !== "object" || Array.isArray(body) || "organizationId" in body || "organization_id" in body) {
            return jsonError(c, "INVALID_PAYLOAD", 400);
          }
        } catch {
          return jsonError(c, "INVALID_PAYLOAD", 400);
        }
      }
      const keyRec = await memoryRepo.findActiveMemoryApiKeyByToken(memApiKeyHeader.trim());
      if (!keyRec) return jsonError(c, "UNAUTHORIZED", 401);
      const scopes = new Set(keyRec.scopes);
      if (!scopes.has("read") && !scopes.has("search") && !scopes.has("admin")) {
        return jsonError(c, "FORBIDDEN_INSUFFICIENT_SCOPE", 403);
      }
      c.set("organization", keyRec.organization);
      c.set("role", "API_KEY");
      c.set("member", { role: "API_KEY", user_id: null });
      c.set("memoryApiKey", keyRec);
      return next();
    }

    // Origin verification for mutations (CSRF defense)
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      const origin = c.req.header("origin");
      if (origin !== configuredOrigin) return jsonError(c, "ORIGIN_MISMATCH", 403);
      if (path !== "/api/auth/logout" && c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return jsonError(c, "INVALID_CONTENT_TYPE", 400);
      }
    }

    // Payload size guard: 128 KiB for memory document ingest, 16 KiB globally
    const isMemoryIngest = method === "POST" && /^\/api\/memory\/datasets\/[0-9a-f-]{36}\/documents$/i.test(path);
    const maxBytes = isMemoryIngest ? 131072 : 16384;
    const contentLength = parseInt(c.req.header("content-length") || "0", 10);
    if (contentLength > maxBytes) {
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
