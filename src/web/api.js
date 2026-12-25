// src/web/api.js
// Same-origin API client with automatic session cookie and error parsing

export class ApiClient {
  /**
   * Performs a fetch request to same-origin API.
   *
   * @param {string} endpoint
   * @param {RequestInit} [options]
   * @returns {Promise<any>}
   */
  static async request(endpoint, options = {}) {
    const url = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

    /** @type {Record<string, string>} */
    const headers = {
      "Accept": "application/json"
    };

    if (options.headers && typeof options.headers === "object") {
      Object.assign(headers, options.headers);
    }

    if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }

    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin"
    });

    if (response.status === 401 && window.location.pathname !== "/login") {
      window.location.href = "/login";
      return null;
    }

    if (response.status === 204) {
      return null;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const err = new Error(data?.error?.code || `HTTP_${response.status}`);
      // @ts-ignore
      err.status = response.status;
      // @ts-ignore
      err.data = data;
      throw err;
    }

    return data;
  }

  /**
   * @param {string} endpoint
   * @returns {Promise<any>}
   */
  static get(endpoint) {
    return this.request(endpoint, { method: "GET" });
  }

  /**
   * @param {string} endpoint
   * @param {any} [body]
   * @param {RequestInit} [options]
   * @returns {Promise<any>}
   */
  static post(endpoint, body, options = {}) {
    return this.request(endpoint, { ...options, method: "POST", body });
  }

  /**
   * @param {string} endpoint
   * @param {any} [body]
   * @returns {Promise<any>}
   */
  static patch(endpoint, body) {
    return this.request(endpoint, { method: "PATCH", body });
  }

  /**
   * @param {string} endpoint
   * @param {any} [body]
   * @returns {Promise<any>}
   */
  static put(endpoint, body) {
    return this.request(endpoint, { method: "PUT", body });
  }

  /**
   * @param {string} endpoint
   * @returns {Promise<any>}
   */
  static delete(endpoint) {
    return this.request(endpoint, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" }
    });
  }
}

/**
 * Builds a URL query string omitting undefined/null/empty values.
 * @param {Record<string, string | number | boolean | null | undefined>} params
 * @returns {string}
 */
function toQuery(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

/**
 * Spec 004 Memory & GraphRAG API helpers.
 */
export const MemoryApi = {
  /** @returns {Promise<any>} */
  getOverview() {
    return ApiClient.get("/api/memory/overview");
  },

  /**
   * @param {{ status?: string, q?: string }} [params]
   * @returns {Promise<any>}
   */
  listDatasets(params = {}) {
    return ApiClient.get(`/api/memory/datasets${toQuery(params)}`);
  },

  /**
   * @param {{ name: string, description?: string }} payload
   * @returns {Promise<any>}
   */
  createDataset(payload) {
    return ApiClient.post("/api/memory/datasets", payload);
  },

  /**
   * @param {string} id
   * @returns {Promise<any>}
   */
  deleteDataset(id) {
    return ApiClient.delete(`/api/memory/datasets/${encodeURIComponent(id)}`);
  },

  /**
   * @param {string} datasetId
   * @param {string | null} [cursor]
   * @returns {Promise<any>}
   */
  listDocuments(datasetId, cursor = null) {
    return ApiClient.get(`/api/memory/datasets/${encodeURIComponent(datasetId)}/documents${toQuery({ cursor })}`);
  },

  /**
   * @param {string} datasetId
   * @param {{ title: string, sourceRef?: string, content: string, mimeType?: string }} payload
   * @returns {Promise<any>}
   */
  createDocument(datasetId, payload) {
    return ApiClient.post(`/api/memory/datasets/${encodeURIComponent(datasetId)}/documents`, payload);
  },

  /**
   * @param {string} datasetId
   * @param {string} docId
   * @returns {Promise<any>}
   */
  deleteDocument(datasetId, docId) {
    return ApiClient.delete(`/api/memory/datasets/${encodeURIComponent(datasetId)}/documents/${encodeURIComponent(docId)}`);
  },

  /**
   * @param {string} datasetId
   * @param {string} docId
   * @returns {Promise<any>}
   */
  listDocumentChunks(datasetId, docId) {
    return ApiClient.get(`/api/memory/datasets/${encodeURIComponent(datasetId)}/documents/${encodeURIComponent(docId)}/chunks`);
  },

  /** @returns {Promise<any>} */
  getGraphSummary() {
    return ApiClient.get("/api/memory/graph/summary");
  },

  /**
   * @param {{ datasetId?: string, maxNodes?: number, mode?: 'business' | 'players' | 'connections' | 'records' }} [params]
   * @returns {Promise<any>}
   */
  getGraph(params = {}) {
    return ApiClient.get(`/api/memory/graph${toQuery({ maxNodes: 1000, ...params })}`);
  },

  /** @returns {Promise<any>} */
  getGovernanceGraph() {
    return ApiClient.get("/api/memory/graph/governance");
  },

  /**
   * @param {{ datasetId?: string, fromId: string, toId: string, maxHops?: number }} params
   * @returns {Promise<any>}
   */
  tracePath(params) {
    return ApiClient.get(`/api/memory/graph/path${toQuery({ maxHops: 4, ...params })}`);
  },

  /**
   * @param {string} nodeId
   * @param {number} [maxHops=3]
   * @returns {Promise<any>}
   */
  getImpact(nodeId, maxHops = 3) {
    return ApiClient.get(`/api/memory/graph/impact/${encodeURIComponent(nodeId)}${toQuery({ maxHops })}`);
  },

  /**
   * @param {{ query: string, mode?: 'text' | 'hybrid' | 'graph', datasetId?: string, limit?: number }} payload
   * @returns {Promise<any>}
   */
  search(payload) {
    return ApiClient.post("/api/memory/search", payload);
  },

  /**
   * @param {{ range?: string, cursor?: string | null, limit?: number }} [params]
   * @returns {Promise<any>}
   */
  listSessions(params = {}) {
    return ApiClient.get(`/api/memory/sessions${toQuery(params)}`);
  },

  /**
   * @param {string} [range='30d']
   * @returns {Promise<any>}
   */
  getSessionStats(range = "30d") {
    return ApiClient.get(`/api/memory/sessions/stats${toQuery({ range })}`);
  },

  /**
   * @param {string} id
   * @returns {Promise<any>}
   */
  getSessionDetail(id) {
    return ApiClient.get(`/api/memory/sessions/${encodeURIComponent(id)}`);
  },

  /**
   * @param {{ datasetId?: string, q?: string, includeInactive?: boolean }} [params]
   * @returns {Promise<any>}
   */
  listSkills(params = {}) {
    return ApiClient.get(`/api/memory/skills${toQuery(params)}`);
  },

  /**
   * @param {{ name: string, body: string, datasetId?: string | null, version?: string, maintainer?: string, tags?: string[], declaredTools?: string[], isActive?: boolean }} payload
   * @returns {Promise<any>}
   */
  createSkill(payload) {
    return ApiClient.post("/api/memory/skills", payload);
  },

  /**
   * @param {string} id
   * @param {Record<string, any>} payload
   * @returns {Promise<any>}
   */
  updateSkill(id, payload) {
    return ApiClient.patch(`/api/memory/skills/${encodeURIComponent(id)}`, payload);
  },

  /**
   * @param {string} id
   * @returns {Promise<any>}
   */
  deleteSkill(id) {
    return ApiClient.delete(`/api/memory/skills/${encodeURIComponent(id)}`);
  },

  /** @returns {Promise<any>} */
  listApiKeys() {
    return ApiClient.get("/api/memory/api-keys");
  },

  /**
   * @param {{ label: string, datasetId?: string | null, scopes?: string[], expiresAt?: string | null }} payload
   * @returns {Promise<any>}
   */
  createApiKey(payload) {
    return ApiClient.post("/api/memory/api-keys", payload);
  },

  /**
   * @param {string} id
   * @returns {Promise<any>}
   */
  revokeApiKey(id) {
    return ApiClient.delete(`/api/memory/api-keys/${encodeURIComponent(id)}`);
  }
};

