import { escapeHtml } from "../html.js";
// src/web/modules/contacts.js
// Contacts searchable list module

import { ApiClient } from "../api.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Contacts view.
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderContactsView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "contacts.title")}</h3>
        <input type="text" id="input-contacts-search" placeholder="${t(locale, "contacts.search_placeholder")}" style="
          padding: 0.65rem 1rem;
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          font-family: inherit;
          font-size: 0.9rem;
          width: 300px;
        ">
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "contacts.name")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "contacts.phone")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "contacts.email")}</th>
            </tr>
          </thead>
          <tbody id="contacts-table-body">
            <tr><td colspan="3" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const searchInput = document.getElementById("input-contacts-search");
  if (searchInput) {
    /** @type {any} */
    let timeout;
    searchInput.addEventListener("input", (e) => {
      clearTimeout(timeout);
      // @ts-ignore
      const val = e.target.value;
      timeout = setTimeout(() => loadContacts(val, locale), 300);
    });
  }

  await loadContacts("", locale);
}

/**
 * @param {string} query
 * @param {'ar' | 'en'} locale
 */
async function loadContacts(query, locale) {
  const tbody = document.getElementById("contacts-table-body");
  if (!tbody) return;

  try {
    const endpoint = query ? `/api/contacts?q=${encodeURIComponent(query)}` : "/api/contacts";
    const data = await ApiClient.get(endpoint);
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "contacts.no_contacts")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ c) => `
      <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.9rem; transition: background var(--transition-fast);">
        <td style="padding: 1rem 1.5rem; font-weight: 600;">${escapeHtml(c.displayName)}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(c.phone || "—")}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(c.email || "—")}</td>
      </tr>
    `).join("");
  } catch {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
