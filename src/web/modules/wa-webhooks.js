// src/web/modules/wa-webhooks.js
// WhatsApp Webhook Configuration & Delivery Attempts Module (T043)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Webhooks management view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaWebhooksView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_webhooks.title")}</h3>
        <button id="btn-create-webhook-modal" class="btn" style="
          padding: 0.5rem 1.25rem;
          background: var(--accent-purple);
          border: none;
          border-radius: var(--radius-md);
          color: #fff;
          font-weight: 600;
          cursor: pointer;
        ">
          + ${t(locale, "wa_webhooks.new_webhook")}
        </button>
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_webhooks.target_url")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_webhooks.events")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_webhooks.created_at")}</th>
              <th style="padding: 1rem 1.5rem; text-align: end;">${t(locale, "wa_webhooks.deliveries")}</th>
            </tr>
          </thead>
          <tbody id="wa-webhooks-table-body">
            <tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const createBtn = document.getElementById("btn-create-webhook-modal");
  if (createBtn) {
    createBtn.addEventListener("click", async () => {
      const url = prompt(t(locale, "wa_webhooks.enter_url_prompt"));
      if (url && url.startsWith("https://")) {
        const res = await ApiClient.post("/api/wa/webhooks", {
          targetUrl: url,
          eventTypes: ["wa.message.received", "wa.message.status"]
        });
        if (res?.signingSecret) {
          alert(`${t(locale, "wa_webhooks.secret_notice")}:\n\n${res.signingSecret}`);
        }
        await loadWebhooks(locale);
      } else if (url) {
        alert(t(locale, "wa_webhooks.https_required_alert"));
      }
    });
  }

  await loadWebhooks(locale);
}

/**
 * Loads webhooks list.
 * @param {'ar' | 'en'} locale
 */
async function loadWebhooks(locale) {
  const tbody = document.getElementById("wa-webhooks-table-body");
  if (!tbody) return;

  try {
    const data = await ApiClient.get("/api/wa/webhooks");
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "wa_webhooks.no_webhooks")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ w) => `
      <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.9rem;">
        <td style="padding: 1rem 1.5rem; font-family: monospace; font-weight: 600;">${escapeHtml(w.target_url)}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(Array.isArray(w.event_types) ? w.event_types.join(", ") : "all")}</td>
        <td style="padding: 1rem 1.5rem; color: var(--text-muted);">${escapeHtml(new Date(w.created_at).toLocaleDateString(locale))}</td>
        <td style="padding: 1rem 1.5rem; text-align: end;">
          <button class="btn btn-view-deliveries" data-id="${escapeHtml(w.id)}" style="
            padding: 0.35rem 0.75rem;
            background: var(--bg-glass-card);
            border: 1px solid var(--border-glass);
            border-radius: var(--radius-sm);
            color: var(--text-primary);
            cursor: pointer;
            font-size: 0.8rem;
          ">${t(locale, "wa_webhooks.view_deliveries")}</button>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".btn-view-deliveries").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        if (id) {
          const deliveries = await ApiClient.get(`/api/wa/webhooks/${id}/deliveries`);
          const items = deliveries?.items || [];
          alert(`${t(locale, "wa_webhooks.deliveries_count")}: ${items.length}`);
        }
      });
    });
  } catch {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
