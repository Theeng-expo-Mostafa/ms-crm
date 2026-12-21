// src/web/modules/wa-infrastructure.js
// WhatsApp Infrastructure Health & Queue Observability Module (T047)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Infrastructure Observability view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaInfrastructureView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_infrastructure.title")}</h3>
        <button id="btn-refresh-infra" class="btn" style="
          padding: 0.5rem 1rem;
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          cursor: pointer;
        ">
          🔄 ${t(locale, "common.loading")}
        </button>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem;">
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_infrastructure.system_health")}</div>
          <div id="infra-health" style="font-size: 1.8rem; font-weight: 700; color: var(--status-online);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_infrastructure.db_version")}</div>
          <div id="infra-db-version" style="font-size: 1.8rem; font-weight: 700; color: var(--accent-purple);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_infrastructure.queue_depth")}</div>
          <div id="infra-queue-depth" style="font-size: 1.8rem; font-weight: 700; color: var(--highlight-amber);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_infrastructure.active_leases")}</div>
          <div id="infra-active-leases" style="font-size: 1.8rem; font-weight: 700; color: var(--text-primary);">—</div>
        </div>
      </div>

      <div class="glass-panel" style="flex: 1; padding: 1.5rem; overflow-y: auto;">
        <h4 style="font-size: 1rem; font-weight: 600; margin-bottom: 1rem;">${t(locale, "wa_infrastructure.configured_channels")}</h4>
        <div id="infra-providers-list" style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
          <span style="color: var(--text-muted);">${t(locale, "common.loading")}</span>
        </div>
      </div>
    </div>
  `;

  const refreshBtn = document.getElementById("btn-refresh-infra");
  if (refreshBtn) {
    refreshBtn.textContent = `🔄 ${t(locale, "wa_dashboard.refresh")}`;
    refreshBtn.addEventListener("click", () => loadInfra(locale));
  }

  await loadInfra(locale);
}

/**
 * Loads infrastructure metrics.
 * @param {'ar' | 'en'} locale
 */
async function loadInfra(locale) {
  try {
    const data = await ApiClient.get("/api/wa/infrastructure");
    if (!data) return;

    const healthEl = document.getElementById("infra-health");
    const dbVerEl = document.getElementById("infra-db-version");
    const qEl = document.getElementById("infra-queue-depth");
    const leaseEl = document.getElementById("infra-active-leases");
    const provContainer = document.getElementById("infra-providers-list");

    if (healthEl) healthEl.textContent = data.health?.toUpperCase() || "HEALTHY";
    if (dbVerEl) dbVerEl.textContent = `PG ${data.dbVersion || 180006}`;
    if (qEl) qEl.textContent = String(data.queueDepth ?? 0);
    if (leaseEl) leaseEl.textContent = String(data.activeLeases ?? 0);

    if (provContainer && Array.isArray(data.configuredProviders)) {
      provContainer.innerHTML = data.configuredProviders.map((/** @type {string} */ p) => `
        <div style="
          padding: 0.5rem 1rem;
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
          font-weight: 600;
          font-size: 0.9rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
        ">
          <span style="width: 8px; height: 8px; border-radius: 50%; background: var(--status-online);"></span>
          <span>${escapeHtml(p.toUpperCase())}</span>
        </div>
      `).join("");
    }
  } catch {
    const healthEl = document.getElementById("infra-health");
    if (healthEl) {
      healthEl.textContent = "ERROR";
      healthEl.style.color = "var(--status-error)";
    }
  }
}
