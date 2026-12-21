// src/main.js
// Single entry point for MS - CRM server process
// Clean Architecture & DDIA:
// - Single Node.js process (~80MB target memory footprint)
// - Pure ESM JavaScript + Hono + postgres.js
// - Graceful shutdown on SIGINT / SIGTERM with zero-leak pool drain

import { serve } from "@hono/node-server";
import { loadConfig } from "./infrastructure/config.js";
import { getDb, closeDb } from "./infrastructure/db/client.js";
import { EventsBus } from "./infrastructure/http/events-bus.js";
import { createApp } from "./infrastructure/http/app.js";
import { createBaileysEngine } from "./infrastructure/channels/baileys-engine.js";

async function bootstrap() {
  const config = loadConfig();
  const sql = getDb(config.databaseUrl);
  const eventsBus = new EventsBus();

  const whatsappPort = createBaileysEngine({
    sql,
    publishEvent: (orgId, ev, data) => eventsBus.publish(orgId, ev, data)
  });

  const app = createApp({
    sql,
    config,
    eventsBus,
    whatsappPort
  });

  const server = serve(
    {
      fetch: app.fetch,
      port: config.port,
      hostname: process.env.HOST || "0.0.0.0"
    },
    (info) => {
      const memMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
      console.log("====================================================");
      console.log(` MS - CRM Server started successfully (PID: ${process.pid})`);
      console.log(` Environment : ${config.env}`);
      console.log(` Origin      : ${config.origin}`);
      console.log(` Listening on: http://localhost:${info.port}`);
      console.log(` RSS Memory  : ${memMb} MB (target ~80MB)`);
      console.log("====================================================");
    }
  );

  // Periodic gateway task maintenance timer (releases stale outbox leases every 60s)
  const maintenanceInterval = setInterval(async () => {
    try {
      await sql`
        UPDATE crm.dispatch_outbox
        SET state = 'pending', lease_token = null, leased_until = null
        WHERE state = 'leased' AND leased_until < now();
      `;
    } catch {
      // Ignore background sweep errors
    }
  }, 60000);
  maintenanceInterval.unref();

  let isShuttingDown = false;
  /**
   * @param {string} signal
   */
  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n[server] Received ${signal}. Starting graceful shutdown...`);

    // 1. Stop background maintenance timer
    clearInterval(maintenanceInterval);

    // 2. Close HTTP server
    server.close();

    // 3. Clean up real-time events bus
    eventsBus.clear();

    // 4. Drain and close database connection pool
    try {
      await closeDb();
      console.log("[server] Database pool drained and closed.");
    } catch (err) {
      console.error("[server] Error closing database pool:", err);
    }

    console.log("[server] Graceful shutdown completed.");
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[server] Fatal startup error:", err);
  process.exit(1);
});
