// src/infrastructure/http/app.js
// Main Hono application constructor: middleware, API routes, and error handling

import { bodyLimit } from "hono/body-limit";
import { Hono } from "hono";
import { sessionMiddleware } from "./session-middleware.js";
import { createAuthRoutes } from "./routes/auth.js";
import { createInboxRoutes } from "./routes/inbox.js";
import { createPipelineRoutes } from "./routes/pipeline.js";
import { createContactsRoutes } from "./routes/contacts.js";
import { createBookingsRoutes } from "./routes/bookings.js";
import { createResultsRoutes } from "./routes/results.js";
import { createEventsRoutes } from "./routes/events.js";
import { createPagesRoutes } from "./routes/pages.js";
import { createWaAdminRoutes } from "./routes/wa-admin.js";
import { createWaSessionsRoutes } from "./routes/wa-sessions.js";
import { createWaChatsRoutes, createWaIntegrationRoutes } from "./routes/wa-chats.js";
import { createWaIngressRoutes } from "./routes/wa-ingress.js";
import { createMemoryRoutes } from "./routes/memory.js";
import { createBaileysEngine } from "../channels/baileys-engine.js";
import { MetaWhatsAppAdapter } from "../channels/meta-whatsapp.js";
import { InstagramAdapter } from "../channels/instagram.js";
import { MessengerAdapter } from "../channels/messenger.js";
import { TikTokAdapter } from "../channels/tiktok.js";
import { jsonError } from "./transport.js";

/**
 * Creates the Hono application instance.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @param {import('../config.js').AppConfig} params.config
 * @param {import('./events-bus.js').EventsBus} params.eventsBus
 * @param {import('../../application/ports/whatsapp.port.js').WhatsAppPort} [params.whatsappPort]
 * @param {Record<string, import('../../application/ports/channel.port.js').ChannelPort>} [params.channelAdapters]
 * @param {import('../../application/ports/wa-gateway.port.js').IDeterministicGuard} [params.deterministicGuard]
 * @param {import('../../application/ports/wa-gateway.port.js').IClock} [params.clock]
 * @param {import('../../application/ports/memory.port.js').MemoryVectorPort} [params.vectorPort]
 * @returns {Hono}
 */
export function createApp({
  sql,
  config,
  eventsBus,
  whatsappPort = createBaileysEngine({ sql, publishEvent: (orgId, ev, data) => eventsBus.publish(orgId, ev, data) }),
  channelAdapters = {
    whatsapp: new MetaWhatsAppAdapter(),
    instagram: new InstagramAdapter(),
    messenger: new MessengerAdapter(),
    tiktok: new TikTokAdapter()
  },
  deterministicGuard,
  clock,
  vectorPort
}) {
  const app = new Hono();

  const memoryIngestBodyLimit = bodyLimit({ maxSize: 131072, onError: (c) => jsonError(c, "PAYLOAD_TOO_LARGE", 413) });
  const globalApiBodyLimit = bodyLimit({ maxSize: 16384, onError: (c) => jsonError(c, "PAYLOAD_TOO_LARGE", 413) });
  const isMemoryIngestPost = (/** @type {import('hono').Context} */ c) =>
    c.req.method.toUpperCase() === "POST" && /^\/api\/memory\/datasets\/[0-9a-f-]{36}\/documents$/i.test(c.req.path);

  app.use("/api/memory/datasets/*/documents", async (c, next) => {
    if (isMemoryIngestPost(c)) return memoryIngestBodyLimit(c, next);
    return globalApiBodyLimit(c, next);
  });
  app.use("/api/*", async (c, next) => {
    if (isMemoryIngestPost(c)) return next();
    return globalApiBodyLimit(c, next);
  });

  // Global Session and Security Middleware for protected routes
  app.use("*", sessionMiddleware({ sql, configuredOrigin: config.origin }));

  app.get("/health", (c) => c.json({ status: "ok" }, 200));

  app.route("/", createPagesRoutes());

  // Mount Core CRM API Routers
  app.route("/api", createAuthRoutes({ sql, eventsBus, isProduction: config.isProduction || config.origin.startsWith("https:") }));
  app.route("/api/inbox", createInboxRoutes({ sql, eventsBus }));
  app.route("/api/pipeline", createPipelineRoutes({ sql, eventsBus }));
  app.route("/api/contacts", createContactsRoutes({ sql }));
  app.route("/api/bookings", createBookingsRoutes({ sql }));
  app.route("/api/results", createResultsRoutes({ sql }));
  app.route("/api/events", createEventsRoutes({ sql, eventsBus }));

  // Mount Spec 002 WhatsApp Gateway Routers
  app.route("/api/wa", createWaAdminRoutes({ sql }));
  app.route("/api/wa/sessions", createWaSessionsRoutes({ sql, whatsappPort }));
  app.route("/api/wa/chats", createWaChatsRoutes({ sql, channelAdapters, deterministicGuard, clock, publishEvent: (orgId, ev, d) => eventsBus.publish(orgId, ev, d) }));
  app.route("/api/wa-integrations", createWaIntegrationRoutes({ sql, channelAdapters }));
  app.route("/hooks/providers", createWaIngressRoutes({ sql, channelAdapters, publishEvent: (orgId, ev, d) => eventsBus.publish(orgId, ev, d) }));

  // Mount Spec 004 Memory & GraphRAG Router
  app.route("/api/memory", createMemoryRoutes({ sql, vectorPort, publishEvent: (orgId, ev, d) => eventsBus.publish(orgId, ev, d) }));

  // Global 404 handler for API routes
  app.notFound((c) => {
    if (c.req.path.startsWith("/api/")) {
      return jsonError(c, "NOT_FOUND", 404);
    }
    return c.text("Not Found", 404);
  });

  // Global Error handler
  app.onError((err, c) => {
    if (err instanceof RangeError && ["INVALID_CURSOR", "INVALID_LIMIT"].includes(err.message)) return jsonError(c, err.message, 400);
    console.error("Unhandled request error");
    if (c.req.path.startsWith("/api/")) {
      return jsonError(c, "INTERNAL_SERVER_ERROR", 500);
    }
    return c.text("Internal Server Error", 500);
  });

  return app;
}
