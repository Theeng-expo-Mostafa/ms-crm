import { escapeHtml } from "../html.js";
// src/web/modules/bookings.js
// Bookings module: grouped by calendar day

import { ApiClient } from "../api.js";
import { t, tOr } from "../i18n/index.js";

/**
 * Renders the Bookings view.
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderBookingsView(container, locale) {
  const now = new Date();
  const fromDefault = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
  const toDefault = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().split("T")[0];

  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "bookings.title")}</h3>
        <div style="display: flex; gap: 0.75rem; align-items: center;">
          <input type="date" id="input-bookings-from" value="${fromDefault}" style="background: var(--bg-glass-card); border: 1px solid var(--border-glass); color: white; padding: 0.5rem; border-radius: var(--radius-sm); font-family: inherit;">
          <span style="color: var(--text-muted);">${t(locale, "bookings.to")}</span>
          <input type="date" id="input-bookings-to" value="${toDefault}" style="background: var(--bg-glass-card); border: 1px solid var(--border-glass); color: white; padding: 0.5rem; border-radius: var(--radius-sm); font-family: inherit;">
          <button type="button" id="btn-bookings-filter" style="background: var(--accent-purple); color: white; border: none; padding: 0.5rem 1rem; border-radius: var(--radius-sm); cursor: pointer; font-family: inherit;">${t(locale, "common.search")}</button>
        </div>
      </div>

      <div class="glass-panel" id="bookings-list-container" style="flex: 1; overflow-y: auto;">
        <p style="color: var(--text-muted); text-align: center; padding: 2rem;">${t(locale, "common.loading")}</p>
      </div>
    </div>
  `;

  document.getElementById("btn-bookings-filter")?.addEventListener("click", () => {
    // @ts-ignore
    const fromVal = document.getElementById("input-bookings-from")?.value;
    // @ts-ignore
    const toVal = document.getElementById("input-bookings-to")?.value;
    if (fromVal && toVal) {
      loadBookings(`${fromVal}T00:00:00Z`, `${toVal}T23:59:59Z`, locale);
    }
  });

  await loadBookings(`${fromDefault}T00:00:00Z`, `${toDefault}T23:59:59Z`, locale);
}

/**
 * @param {string} from
 * @param {string} to
 * @param {'ar' | 'en'} locale
 */
async function loadBookings(from, to, locale) {
  const container = document.getElementById("bookings-list-container");
  if (!container) return;

  try {
    const data = await ApiClient.get(`/api/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    const items = data?.items || [];

    if (items.length === 0) {
      container.innerHTML = `<p style="color: var(--text-muted); text-align: center; padding: 2rem;">${t(locale, "bookings.no_bookings")}</p>`;
      return;
    }

    // Group items by calendar day
    /** @type {Record<string, Array<any>>} */
    const grouped = {};
    for (const b of items) {
      const day = new Date(b.startsAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
      });
      if (!grouped[day]) grouped[day] = [];
      grouped[day].push(b);
    }

    container.innerHTML = Object.entries(grouped).map(([day, list]) => `
      <div style="margin-bottom: 1.5rem;">
        <h4 style="font-size: 1rem; font-weight: 600; color: var(--accent-purple); margin-bottom: 0.75rem; border-bottom: 1px solid var(--border-glass); padding-bottom: 0.35rem;">
          📅 ${day}
        </h4>
        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
          ${list.map((b) => `
            <div style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              padding: 0.85rem 1.25rem;
            ">
              <div>
                <strong style="font-size: 0.95rem;">${escapeHtml(b.title)}</strong>
                <div style="font-size: 0.8rem; color: var(--text-muted);">
                  ${new Date(b.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${new Date(b.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </div>
              </div>
              <span style="font-size: 0.8rem; padding: 0.25rem 0.65rem; border-radius: var(--radius-full); background: rgba(16, 185, 129, 0.15); color: var(--status-online);">
                ${escapeHtml(tOr(locale, "status." + b.status, b.status))}
              </span>
            </div>
          `).join("")}
        </div>
      </div>
    `).join("");
  } catch {
    container.innerHTML = `<p style="color: var(--status-error); text-align: center;">${t(locale, "common.load_error")}</p>`;
  }
}
