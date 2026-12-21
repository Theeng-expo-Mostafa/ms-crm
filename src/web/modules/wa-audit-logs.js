// src/web/modules/wa-audit-logs.js
// WhatsApp Append-Only Audit Logs Viewer Module (T049)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Audit Logs view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaAuditLogsView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_audit_logs.title")}</h3>
        <button id="btn-refresh-audit" class="btn" style="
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

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_audit_logs.event_type")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_audit_logs.actor")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_audit_logs.details")}</th>
              <th style="padding: 1rem 1.5rem; text-align: end;">${t(locale, "wa_audit_logs.occurred_at")}</th>
            </tr>
          </thead>
          <tbody id="wa-audit-table-body">
            <tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const refreshBtn = document.getElementById("btn-refresh-audit");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => loadLogs(locale));
  }

  await loadLogs(locale);
}

/**
 * Loads audit logs into table.
 * @param {'ar' | 'en'} locale
 */
async function loadLogs(locale) {
  const tbody = document.getElementById("wa-audit-table-body");
  if (!tbody) return;

  try {
    const data = await ApiClient.get("/api/wa/audit-logs");
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "wa_audit_logs.no_logs")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ l) => `
      <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.85rem;">
        <td style="padding: 1rem 1.5rem; font-family: monospace; font-weight: 600; color: var(--accent-purple);">${escapeHtml(l.event_type)}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(l.actor_user_id ? l.actor_user_id.slice(0, 8) + '...' : 'system')}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-muted); font-family: monospace; max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          ${escapeHtml(typeof l.details === "object" ? JSON.stringify(l.details) : l.details || "—")}
        </td>
        <td style="padding: 1rem 1.5rem; text-align: end; color: var(--text-muted);">
          ${escapeHtml(new Date(l.occurred_at).toLocaleString(locale))}
        </td>
      </tr>
    `).join("");
  } catch {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
