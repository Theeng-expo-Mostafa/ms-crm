// src/web/events.js
// Client EventSource wrapper for SSE real-time updates
// Handles ready handshake, reconnection, and live invalidations

export class EventsClient {
  /**
   * Connects to /api/events/stream and binds invalidation handlers.
   *
   * @param {Object} handlers
   * @param {() => void} [handlers.onReady]
   * @param {(data: { resource: string, id: string }) => void} [handlers.onChange]
   * @param {(err: any) => void} [handlers.onError]
   * @returns {() => void} Close function
   */
  static connect({ onReady, onChange, onError }) {
    const es = new EventSource("/api/events/stream");

    es.addEventListener("ready", () => {
      onReady?.();
    });

    es.addEventListener("crm.changed", (e) => {
      try {
        const payload = JSON.parse(e.data);
        onChange?.(payload);
      } catch {
        // Ignore parse error
      }
    });

    es.onerror = async (err) => {
      onError?.(err);
      try {
        const session = await fetch("/api/auth/session", {cache: "no-store"});
        if ([401, 403].includes(session.status)) {
          es.close();
          window.location.assign("/login");
        }
      } catch { /* EventSource retries transient network failures. */ }
    };

    return () => {
      es.close();
    };
  }
}
