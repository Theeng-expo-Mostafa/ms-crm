// src/infrastructure/http/events-bus.js
// Tenant-partitioned in-memory Event Bus for live SSE streams
// DDIA: Tenant boundary isolation, post-commit publishing only, safe subscriber cleanup

/**
 * @typedef {Object} InvalidationEvent
 * @property {'conversation' | 'pipeline' | 'memory_dataset' | 'memory_graph' | 'memory_pipeline' | string} resource
 * @property {string} id
 * @property {string} [action]
 * @property {string} [datasetId]
 * @property {string} [status]
 * @property {number} [nodesCreated]
 * @property {number} [edgesCreated]
 */

export class EventsBus {
  constructor() {
    /** @type {Map<string, Set<(eventName: string, data: any) => void>>} */
    this.subscribersByOrg = new Map();
    /** @type {Map<string, Set<() => void>>} */
    this.sessionClosers = new Map();
  }

  /** @param {string} token @param {() => void} close */
  onSessionClose(token, close) {
    const listeners = this.sessionClosers.get(token) ?? new Set();
    this.sessionClosers.set(token, listeners);
    listeners.add(close);
    return () => {
      listeners.delete(close);
      if (!listeners.size) this.sessionClosers.delete(token);
    };
  }

  /** @param {string} token */
  closeSession(token) {
    for (const close of this.sessionClosers.get(token) ?? []) close();
  }

  /**
   * Subscribes a listener to a specific organization's event stream.
   *
   * @param {string} organizationId
   * @param {(eventName: string, data: any) => void} listener
   * @returns {() => void} Unsubscribe function
   */
  subscribe(organizationId, listener) {
    if (!this.subscribersByOrg.has(organizationId)) {
      this.subscribersByOrg.set(organizationId, new Set());
    }
    const set = this.subscribersByOrg.get(organizationId);
    set?.add(listener);

    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.subscribersByOrg.delete(organizationId);
      }
    };
  }

  /**
   * Publishes an event strictly to subscribers of the matching organization.
   *
   * @param {string} organizationId
   * @param {string} eventName
   * @param {InvalidationEvent} data
   */
  publish(organizationId, eventName, data) {
    const set = this.subscribersByOrg.get(organizationId);
    if (!set || set.size === 0) {
      return;
    }

    for (const listener of set) {
      try {
        listener(eventName, data);
      } catch (err) {
        console.warn("Event listener error:", err);
      }
    }
  }

  /**
   * Closes all active subscriptions for an organization (e.g. on tenant teardown).
   * @param {string} organizationId
   */
  clearOrganization(organizationId) {
    this.subscribersByOrg.delete(organizationId);
  }

  /**
   * Clears all active subscriptions across all organizations.
   */
  clear() {
    for (const token of this.sessionClosers.keys()) this.closeSession(token);
    this.subscribersByOrg.clear();
  }
}
