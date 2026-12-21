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
    return this.request(endpoint, { method: "DELETE" });
  }
}
