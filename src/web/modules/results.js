import { escapeHtml } from "../html.js";
// src/web/modules/results.js
// Results & Metrics view

import { ApiClient } from "../api.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Results view.
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderResultsView(container, locale) {
  const now = new Date();
  const fromDefault = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
  const toDefault = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().split("T")[0];

  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "results.title")}</h3>
        <div style="display: flex; gap: 0.75rem; align-items: center;">
          <input type="date" id="input-results-from" value="${fromDefault}" style="background: var(--bg-glass-card); border: 1px solid var(--border-glass); color: white; padding: 0.5rem; border-radius: var(--radius-sm); font-family: inherit;">
          <span style="color: var(--text-muted);">${t(locale, "bookings.to")}</span>
          <input type="date" id="input-results-to" value="${toDefault}" style="background: var(--bg-glass-card); border: 1px solid var(--border-glass); color: white; padding: 0.5rem; border-radius: var(--radius-sm); font-family: inherit;">
          <button type="button" id="btn-results-filter" style="background: var(--accent-purple); color: white; border: none; padding: 0.5rem 1rem; border-radius: var(--radius-sm); cursor: pointer; font-family: inherit;">${t(locale, "common.search")}</button>
        </div>
      </div>

      <div id="results-cards-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1.25rem;">
        <p style="color: var(--text-muted);">${t(locale, "common.loading")}</p>
      </div>
    </div>
  `;

  document.getElementById("btn-results-filter")?.addEventListener("click", () => {
    // @ts-ignore
    const fromVal = document.getElementById("input-results-from")?.value;
    // @ts-ignore
    const toVal = document.getElementById("input-results-to")?.value;
    if (fromVal && toVal) {
      loadResults(`${fromVal}T00:00:00Z`, `${toVal}T23:59:59Z`, locale);
    }
  });

  await loadResults(`${fromDefault}T00:00:00Z`, `${toDefault}T23:59:59Z`, locale);
}

/**
 * @param {string} from
 * @param {string} to
 * @param {'ar' | 'en'} locale
 */
async function loadResults(from, to, locale) {
  const grid = document.getElementById("results-cards-grid");
  if (!grid) return;

  try {
    const data = await ApiClient.get(`/api/results?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    const counts = data?.counts || {};

    const cards = [
      { key: "results.inbound", value: counts.inboundMessages ?? 0, icon: "📥", color: "var(--accent-purple)" },
      { key: "results.outbound", value: counts.outboundMessages ?? 0, icon: "📤", color: "#3B82F6" },
      { key: "results.new_leads", value: counts.newLeads ?? 0, icon: "🎯", color: "var(--highlight-amber)" },
      { key: "results.scheduled", value: counts.scheduledBookings ?? 0, icon: "⏳", color: "#60A5FA" },
      { key: "results.confirmed", value: counts.confirmedBookings ?? 0, icon: "✅", color: "var(--status-online)" },
      { key: "results.completed", value: counts.completedBookings ?? 0, icon: "🎉", color: "#10B981" },
      { key: "results.cancelled", value: counts.cancelledBookings ?? 0, icon: "❌", color: "var(--status-error)" }
    ];

    grid.innerHTML = cards.map((c) => `
      <div class="glass-panel" style="padding: 1.5rem; display: flex; flex-direction: column; gap: 0.5rem; border-inline-start: 4px solid ${c.color};">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 0.85rem; color: var(--text-muted);">${t(locale, c.key)}</span>
          <span style="font-size: 1.25rem;">${c.icon}</span>
        </div>
        <div style="font-size: 2rem; font-weight: 700; color: var(--text-primary);">${escapeHtml(c.value)}</div>
      </div>
    `).join("");
  } catch {
    grid.innerHTML = `<p style="color: var(--status-error);">${t(locale, "common.load_error")}</p>`;
  }
}
