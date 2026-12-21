// src/web/modules/wa-templates.js
// WhatsApp Templates Management Module (T044)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Templates management view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaTemplatesView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_templates.title")}</h3>
        <button id="btn-create-template-modal" class="btn" style="
          padding: 0.5rem 1.25rem;
          background: var(--accent-purple);
          border: none;
          border-radius: var(--radius-md);
          color: #fff;
          font-weight: 600;
          cursor: pointer;
        ">
          + ${t(locale, "wa_templates.new_template")}
        </button>
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_templates.name")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_templates.locale")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_templates.body")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_templates.status")}</th>
            </tr>
          </thead>
          <tbody id="wa-templates-table-body">
            <tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const createBtn = document.getElementById("btn-create-template-modal");
  if (createBtn) {
    createBtn.addEventListener("click", async () => {
      const name = prompt(t(locale, "wa_templates.enter_name"));
      if (!name) return;
      const body = prompt(t(locale, "wa_templates.enter_body"));
      if (!body) return;

      await ApiClient.post("/api/wa/templates", {
        name: name.trim(),
        locale,
        body: body.trim(),
        providerState: "approved"
      });
      await loadTemplates(locale);
    });
  }

  await loadTemplates(locale);
}

/**
 * Loads templates from API.
 * @param {'ar' | 'en'} locale
 */
async function loadTemplates(locale) {
  const tbody = document.getElementById("wa-templates-table-body");
  if (!tbody) return;

  try {
    const data = await ApiClient.get("/api/wa/templates");
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "wa_templates.no_templates")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ tmpl) => `
      <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.9rem;">
        <td style="padding: 1rem 1.5rem; font-weight: 600;">${escapeHtml(tmpl.name)}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-secondary); text-transform: uppercase;">${escapeHtml(tmpl.locale)}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-primary); max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(tmpl.body)}</td>
        <td style="padding: 1rem 1.5rem;">
          <span style="color: var(--status-online); font-weight: 600;">${escapeHtml(tmpl.provider_state || 'approved')}</span>
        </td>
      </tr>
    `).join("");
  } catch {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
