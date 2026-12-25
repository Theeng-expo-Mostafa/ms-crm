// src/web/modules/memory-integrations.js
// Memory Integrations & API Keys View (/memory/integrations)
// Connection Details card (Base URL, Tenant ID, header snippet + copy buttons) + Memory API Keys table (+ Create key one-time reveal + Revoke)

import { ApiClient, MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Memory Integrations & API Keys view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderMemoryIntegrationsView(container, locale) {
  const apiBaseUrl = `${window.location.origin}/api/memory`;
  let tenantId = "—";
  /** @type {any[]} */
  let datasets = [];

  container.innerHTML = `
    <div class="memory-page-stack">
      <div class="memory-page-header">
        <div>
          <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_integrations.title")}</h3>
          <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0.2rem;">${t(locale, "memory_integrations.subtitle")}</p>
        </div>
        <button type="button" id="btn-open-create-mem-key" class="memory-btn-accent">
          + ${t(locale, "memory_integrations.create_key")}
        </button>
      </div>

      <div class="memory-overview-grid">
        <!-- Connection Details Card -->
        <section class="glass-panel memory-widget">
          <h4 style="font-size:1rem;font-weight:700;margin-bottom:0.85rem;">${t(locale, "memory_integrations.connection_title")}</h4>
          <div style="display:flex;flex-direction:column;gap:0.75rem;">
            <div class="memory-copy-row">
              <div style="min-width:0;flex:1;">
                <div class="memory-field-label">${t(locale, "memory_integrations.api_base_url")}</div>
                <code id="conn-base-url" class="memory-mono-val">${escapeHtml(apiBaseUrl)}</code>
              </div>
              <button type="button" class="memory-btn-ghost btn-copy-target" data-copy-id="conn-base-url">${t(locale, "common.copy")}</button>
            </div>

            <div class="memory-copy-row">
              <div style="min-width:0;flex:1;">
                <div class="memory-field-label">${t(locale, "memory_integrations.tenant_id")}</div>
                <code id="conn-tenant-id" class="memory-mono-val">—</code>
              </div>
              <button type="button" class="memory-btn-ghost btn-copy-target" data-copy-id="conn-tenant-id">${t(locale, "common.copy")}</button>
            </div>

            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.35rem;">
                <span class="memory-field-label" style="margin:0;">${t(locale, "memory_integrations.snippet_label")}</span>
                <button type="button" class="memory-btn-ghost btn-copy-target" data-copy-id="conn-curl-snippet">${t(locale, "common.copy")}</button>
              </div>
              <pre id="conn-curl-snippet" class="memory-code-block">curl -X POST ${escapeHtml(apiBaseUrl)}/search \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: mscrm_mem_YOUR_KEY" \\
  -d '{"query":"pricing plans","mode":"hybrid"}'</pre>
            </div>
          </div>
        </section>

        <!-- Agent Integration Guide -->
        <section class="glass-panel memory-widget">
          <h4 style="font-size:1rem;font-weight:700;margin-bottom:0.85rem;">${t(locale, "memory_integrations.guide_title")}</h4>
          <div style="display:flex;flex-direction:column;gap:0.75rem;font-size:0.88rem;color:var(--text-secondary);line-height:1.6;">
            <div class="memory-subcard">${t(locale, "memory_integrations.guide_step_1")}</div>
            <div class="memory-subcard">${t(locale, "memory_integrations.guide_step_2")}</div>
            <div class="memory-subcard">${t(locale, "memory_integrations.guide_step_3")}</div>
          </div>
        </section>
      </div>

      <!-- Memory API Keys Table -->
      <section class="glass-panel" style="padding:1.25rem;">
        <h4 style="font-size:1rem;font-weight:700;margin-bottom:0.85rem;">${t(locale, "memory_integrations.keys_title")}</h4>
        <div style="overflow-x:auto;">
          <table class="memory-table">
            <thead>
              <tr>
                <th>${t(locale, "memory_integrations.col_key")}</th>
                <th>${t(locale, "memory_integrations.col_scope")}</th>
                <th>${t(locale, "memory_integrations.col_status")}</th>
                <th>${t(locale, "memory_integrations.col_created")}</th>
                <th style="text-align:end;">${t(locale, "memory_integrations.col_actions")}</th>
              </tr>
            </thead>
            <tbody id="mem-keys-tbody">
              <tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text-muted);">${t(locale, "common.loading")}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Create Key Modal -->
      <div id="modal-create-mem-key" class="memory-modal-backdrop" style="display:none;">
        <div class="glass-panel memory-modal">
          <h4 style="font-size:1.1rem;font-weight:700;margin-bottom:1rem;">${t(locale, "memory_integrations.create_key")}</h4>
          <form id="form-create-mem-key" style="display:flex;flex-direction:column;gap:0.85rem;">
            <div>
              <label class="memory-field-label" for="mem-key-label">${t(locale, "memory_integrations.key_label")}</label>
              <input id="mem-key-label" type="text" required maxlength="160" class="memory-input" placeholder="${t(locale, "memory_integrations.key_label_placeholder")}" />
            </div>
            <div>
              <label class="memory-field-label" for="mem-key-dataset">${t(locale, "memory_integrations.key_dataset")}</label>
              <select id="mem-key-dataset" class="memory-select">
                <option value="">${t(locale, "memory_integrations.all_datasets_scope")}</option>
              </select>
            </div>
            <div id="mem-key-error" style="display:none;color:var(--status-error);font-size:0.82rem;"></div>
            <div style="display:flex;justify-content:flex-end;gap:0.6rem;margin-top:0.35rem;">
              <button type="button" id="btn-cancel-create-mem-key" class="memory-btn-ghost">${t(locale, "common.cancel")}</button>
              <button type="submit" class="memory-btn-accent">${t(locale, "memory_integrations.create_key")}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- One-Time Secret Reveal Modal -->
      <div id="modal-reveal-mem-key" class="memory-modal-backdrop" style="display:none;">
        <div class="glass-panel memory-modal">
          <h4 style="font-size:1.1rem;font-weight:700;color:var(--status-online);margin-bottom:0.5rem;">${t(locale, "memory_integrations.secret_modal_title")}</h4>
          <p style="font-size:0.84rem;color:var(--highlight-amber);margin-bottom:1rem;">${t(locale, "memory_integrations.secret_warning")}</p>
          <div class="memory-copy-row" style="margin-bottom:1.25rem;">
            <code id="revealed-mem-token" class="memory-mono-val" style="word-break:break-all;flex:1;"></code>
            <button type="button" class="memory-btn-accent btn-copy-target" data-copy-id="revealed-mem-token">${t(locale, "common.copy")}</button>
          </div>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" id="btn-close-reveal-modal" class="memory-btn-secondary">${t(locale, "common.close")}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const tbody = /** @type {HTMLElement} */ (document.getElementById("mem-keys-tbody"));
  const createModal = /** @type {HTMLElement} */ (document.getElementById("modal-create-mem-key"));
  const createForm = /** @type {HTMLFormElement} */ (document.getElementById("form-create-mem-key"));
  const createErr = /** @type {HTMLElement} */ (document.getElementById("mem-key-error"));
  const dsSelect = /** @type {HTMLSelectElement} */ (document.getElementById("mem-key-dataset"));
  const revealModal = /** @type {HTMLElement} */ (document.getElementById("modal-reveal-mem-key"));
  const revealTokenEl = /** @type {HTMLElement} */ (document.getElementById("revealed-mem-token"));

  // Copy helper buttons
  container.querySelectorAll(".btn-copy-target").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.getAttribute("data-copy-id");
      const targetEl = targetId ? document.getElementById(targetId) : null;
      const text = targetEl?.textContent?.trim() || "";
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        const orig = btn.textContent;
        btn.textContent = t(locale, "common.copied");
        setTimeout(() => { btn.textContent = orig; }, 1400);
      } catch { /* Clipboard fallback ignored */ }
    });
  });

  async function loadMetadata() {
    try {
      const [sess, dsResp] = await Promise.all([
        ApiClient.get("/api/auth/session"),
        MemoryApi.listDatasets().catch(() => ({ items: [] }))
      ]);
      tenantId = sess?.organization?.id || sess?.organization?.slug || "—";
      const tidEl = document.getElementById("conn-tenant-id");
      if (tidEl) tidEl.textContent = tenantId;

      datasets = dsResp?.items || [];
      for (const ds of datasets) {
        const opt = document.createElement("option");
        opt.value = ds.id;
        opt.textContent = ds.name;
        dsSelect.appendChild(opt);
      }
    } catch { /* Non-fatal */ }
  }

  async function loadKeys() {
    try {
      const resp = await MemoryApi.listApiKeys();
      const items = resp?.items || [];
      if (!items.length) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text-muted);">${t(locale, "memory_integrations.no_keys")}</td></tr>`;
        return;
      }

      tbody.innerHTML = items.map((/** @type {any} */ k) => {
        const revoked = Boolean(k.revokedAt);
        const scopeLabel = k.datasetName || t(locale, "memory_integrations.all_datasets_scope");
        return `
          <tr>
            <td>
              <strong>${escapeHtml(k.label || "Memory Key")}</strong>
              <div style="font-family:monospace;font-size:0.74rem;color:var(--text-muted);">${escapeHtml(k.id)}</div>
            </td>
            <td>${escapeHtml(scopeLabel)}</td>
            <td>
              <span class="memory-badge ${revoked ? "red" : "green"}">
                ${revoked ? t(locale, "memory_integrations.status_revoked") : t(locale, "memory_integrations.status_active")}
              </span>
            </td>
            <td style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(k.createdAt ? new Date(k.createdAt).toLocaleString() : "—")}</td>
            <td style="text-align:end;">
              ${!revoked ? `<button type="button" class="memory-btn-danger-xs btn-revoke-mem-key" data-id="${escapeHtml(k.id)}">${t(locale, "memory_integrations.revoke")}</button>` : "—"}
            </td>
          </tr>
        `;
      }).join("");

      tbody.querySelectorAll(".btn-revoke-mem-key").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-id");
          if (!id || !confirm(t(locale, "memory_integrations.confirm_revoke"))) return;
          await MemoryApi.revokeApiKey(id);
          await loadKeys();
        });
      });
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
    }
  }

  document.getElementById("btn-open-create-mem-key")?.addEventListener("click", () => {
    createErr.style.display = "none";
    createForm.reset();
    createModal.style.display = "flex";
  });
  document.getElementById("btn-cancel-create-mem-key")?.addEventListener("click", () => {
    createModal.style.display = "none";
  });
  document.getElementById("btn-close-reveal-modal")?.addEventListener("click", () => {
    revealModal.style.display = "none";
  });

  createForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const labelEl = /** @type {HTMLInputElement} */ (document.getElementById("mem-key-label"));
    createErr.style.display = "none";
    try {
      const res = await MemoryApi.createApiKey({
        label: labelEl.value.trim(),
        datasetId: dsSelect.value || null,
        scopes: ["read", "write", "search", "graph"]
      });
      createModal.style.display = "none";
      const rawToken = res?.token || res?.key || res?.rawKey;
      if (rawToken) {
        revealTokenEl.textContent = rawToken;
        revealModal.style.display = "flex";
      }
      await loadKeys();
    } catch (/** @type {any} */ err) {
      createErr.textContent = err?.message || t(locale, "common.load_error");
      createErr.style.display = "block";
    }
  });

  await Promise.all([loadMetadata(), loadKeys()]);
}
