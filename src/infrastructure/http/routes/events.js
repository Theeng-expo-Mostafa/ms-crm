// src/infrastructure/http/routes/events.js
// Real-Time Server-Sent Events (SSE) stream
// Protocol:
// - Content-Type: text/event-stream; no-cache/no-transform
// - Heartbeat comment ': keepalive\n\n' every 15 seconds
// - Handshake event: 'ready' with '{}'
// - Change event: 'crm.changed' with { resource, id }
// - Strict tenant isolation: subscribers receive events only for their authenticated organization

import { createOperations } from "../../operations.js";
import { validateSession } from "../../../application/use-cases/manage-session.js";
import { Hono } from "hono";

/**
 * Creates SSE stream router.
 *
 * @param {Object} params
 * @param {import("postgres").Sql} params.sql
 * @param {import('../events-bus.js').EventsBus} params.eventsBus
 * @returns {Hono}
 */
export function createEventsRoutes({ sql, eventsBus }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/events/stream
  router.get("/stream", (c) => {
    const org = /** @type {any} */ (c).get("organization");
    if (!org) {
      return c.text("Unauthorized", 401);
    }

    const token = /** @type {any} */ (c).get("sessionToken");
    const signal = c.req.raw.signal;
    let stop = () => {};
    const stream = new ReadableStream({
      start(controller) {
        let closed = false;
        let pending = 0;
        let chain = Promise.resolve();
        const encoder = new TextEncoder();
        /** @param {string} payload */
        function send(payload) {
          if (closed) return;
          if (++pending > 8) return stop();
          chain = chain.then(async () => {
            if (closed) return;
            const session = await validateSession({ token, operations });
            if (closed) return;
            // desiredSize is null once the stream is errored; both states mean "stop writing".
            const capacity = controller.desiredSize;
            if (session?.organization.id !== org.id || capacity === null || capacity <= 0) return stop();
            controller.enqueue(encoder.encode(payload));
          }).catch(() => stop()).finally(() => { pending--; });
        }
        const unsubscribe = eventsBus.subscribe(org.id, (event, data) => {
          send("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
        });
        const heartbeat = setInterval(() => send(": keepalive\n\n"), 15000);
        const detach = eventsBus.onSessionClose(token, () => stop());
        stop = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          detach();
          signal.removeEventListener("abort", stop);
          try { controller.close(); } catch { /* Reader already cancelled. */ }
        };
        signal.addEventListener("abort", stop, {once: true});
        if (signal.aborted) stop();
        else controller.enqueue(encoder.encode("event: ready\ndata: {}\n\n"));
      },
      cancel() { stop(); }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
      }
    });
  });

  return router;
}
