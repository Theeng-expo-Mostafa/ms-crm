// src/application/ports/events.port.js
// Server-Sent Events (SSE) and In-Process Event Bus Port
// Pure JSDoc contract — zero infrastructure imports

/**
 * @typedef {Object} CrmChangeEvent
 * @property {'conversation' | 'pipeline'} resource
 * @property {string} id - UUID of changed resource
 */

/**
 * @typedef {Object} EventsBusPort
 * @property {(orgId: string, event: CrmChangeEvent) => void} publishCrmChange
 * @property {(orgId: string, subscriberId: string, onEvent: (event: CrmChangeEvent) => void) => () => void} subscribe
 * @property {(subscriberId: string) => void} unsubscribe
 */

export {};
