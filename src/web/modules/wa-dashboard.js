// src/web/modules/wa-dashboard.js
// WhatsApp Gateway Dashboard & Analytics Module (T039)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Dashboard view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaDashboardView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_dashboard.title")}</h3>
        <button id="btn-refresh-wa-dashboard" class="btn" style="
          padding: 0.5rem 1rem;
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          cursor: pointer;
        ">
          🔄 ${t(locale, "wa_dashboard.refresh")}
        </button>
      </div>

      <div id="wa-dashboard-metrics" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem;">
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_dashboard.total_messages")}</div>
          <div id="metric-total-messages" style="font-size: 2rem; font-weight: 700; color: var(--accent-purple);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_dashboard.inbound")}</div>
          <div id="metric-inbound-messages" style="font-size: 2rem; font-weight: 700; color: var(--status-online);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_dashboard.outbound")}</div>
          <div id="metric-outbound-messages" style="font-size: 2rem; font-weight: 700; color: var(--highlight-amber);">—</div>
        </div>
        <div class="glass-panel" style="padding: 1.5rem; text-align: center;">
          <div style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 0.5rem;">${t(locale, "wa_dashboard.active_sessions")}</div>
          <div id="metric-active-sessions" style="font-size: 2rem; font-weight: 700; color: var(--text-primary);">—</div>
        </div>
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 1.5rem;">
        <h4 style="font-size: 1rem; font-weight: 600; margin-bottom: 1rem;">${t(locale, "wa_dashboard.recent_breakdown")}</h4>
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.metric")}</th>
              <th style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.value")}</th>
            </tr>
          </thead>
          <tbody id="wa-dashboard-table-body">
            <tr><td colspan="2" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const refreshBtn = document.getElementById("btn-refresh-wa-dashboard");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => loadDashboardData(locale));
  }

  await loadDashboardData(locale);
}

/**
 * Loads dashboard metrics from API.
 * @param {'ar' | 'en'} locale
 */
async function loadDashboardData(locale) {
  try {
    const data = await ApiClient.get("/api/wa/dashboard");
    if (!data) return;

    const totalEl = document.getElementById("metric-total-messages");
    const inEl = document.getElementById("metric-inbound-messages");
    const outEl = document.getElementById("metric-outbound-messages");
    const sessEl = document.getElementById("metric-active-sessions");
    const tbody = document.getElementById("wa-dashboard-table-body");

    const total = data.counts?.totalMessages || 0;
    const inbound = data.counts?.inbound || 0;
    const outbound = data.counts?.outbound || 0;
    const sessions = data.counts?.activeSessions || 0;

    if (totalEl) totalEl.textContent = String(total);
    if (inEl) inEl.textContent = String(inbound);
    if (outEl) outEl.textContent = String(outbound);
    if (sessEl) sessEl.textContent = String(sessions);

    if (tbody) {
      tbody.innerHTML = `
        <tr style="border-bottom: 1px solid var(--border-glass);">
          <td style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.total_messages")}</td>
          <td style="padding: 0.75rem 1rem; font-weight: 600;">${total}</td>
        </tr>
        <tr style="border-bottom: 1px solid var(--border-glass);">
          <td style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.inbound")}</td>
          <td style="padding: 0.75rem 1rem; font-weight: 600;">${inbound}</td>
        </tr>
        <tr style="border-bottom: 1px solid var(--border-glass);">
          <td style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.outbound")}</td>
          <td style="padding: 0.75rem 1rem; font-weight: 600;">${outbound}</td>
        </tr>
        <tr style="border-bottom: 1px solid var(--border-glass);">
          <td style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.active_sessions")}</td>
          <td style="padding: 0.75rem 1rem; font-weight: 600;">${sessions}</td>
        </tr>
        <tr>
          <td style="padding: 0.75rem 1rem;">${t(locale, "wa_dashboard.last_sample")}</td>
          <td style="padding: 0.75rem 1rem; color: var(--text-muted);">${escapeHtml(data.asOf || new Date().toISOString())}</td>
        </tr>
      `;
    }
  } catch {
    const tbody = document.getElementById("wa-dashboard-table-body");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="2" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
    }
  }
}
