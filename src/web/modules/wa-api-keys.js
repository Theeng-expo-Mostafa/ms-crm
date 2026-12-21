// src/web/modules/wa-api-keys.js
// WhatsApp Scoped API Keys Management Module (T045)
// Lists keys with masked token digests, OWNER issuance with single secret display, revocation

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp API Keys management view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaApiKeysView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_api_keys.title")}</h3>
        <button id="btn-create-key-modal" class="btn" style="
          padding: 0.5rem 1.25rem;
          background: var(--accent-purple);
          border: none;
          border-radius: var(--radius-md);
          color: #fff;
          font-weight: 600;
          cursor: pointer;
        ">
          + ${t(locale, "wa_api_keys.new_key")}
        </button>
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_api_keys.digest")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_api_keys.scope")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_api_keys.permissions")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_api_keys.status")}</th>
              <th style="padding: 1rem 1.5rem; text-align: end;">${t(locale, "wa_api_keys.actions")}</th>
            </tr>
          </thead>
          <tbody id="wa-api-keys-table-body">
            <tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const createBtn = document.getElementById("btn-create-key-modal");
  if (createBtn) {
    createBtn.addEventListener("click", async () => {
      // First, get a session to bind to
      const sessions = await ApiClient.get("/api/wa/sessions");
      const firstSession = sessions?.items?.[0];
      if (!firstSession) {
        alert(t(locale, "wa_api_keys.no_session_alert"));
        return;
      }

      const res = await ApiClient.post("/api/wa/api-keys", {
        sessionId: firstSession.id,
        scope: "session",
        permissions: ["read", "send"]
      });

      if (res?.token) {
        prompt(`${t(locale, "wa_api_keys.token_notice")}:`, res.token);
      }
      await loadApiKeys(locale);
    });
  }

  await loadApiKeys(locale);
}

/**
 * Loads API keys list.
 * @param {'ar' | 'en'} locale
 */
async function loadApiKeys(locale) {
  const tbody = document.getElementById("wa-api-keys-table-body");
  if (!tbody) return;

  try {
    const data = await ApiClient.get("/api/wa/api-keys");
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "wa_api_keys.no_keys")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ k) => {
      const isRevoked = Boolean(k.revoked_at);
      return `
        <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.9rem;">
          <td style="padding: 1rem 1.5rem; font-family: monospace; font-weight: 600;">${escapeHtml(k.token_digest ? k.token_digest.slice(0, 16) + '...' : '••••••••••••••••')}</td>
          <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(k.scope)}</td>
          <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(Array.isArray(k.permissions) ? k.permissions.join(", ") : "read, send")}</td>
          <td style="padding: 1rem 1.5rem;">
            <span style="color: ${isRevoked ? "var(--status-error)" : "var(--status-online)"}; font-weight: 600;">
              ${isRevoked ? t(locale, "wa_api_keys.revoked") : t(locale, "wa_api_keys.active")}
            </span>
          </td>
          <td style="padding: 1rem 1.5rem; text-align: end;">
            ${!isRevoked ? `
              <button class="btn btn-revoke-key" data-id="${escapeHtml(k.id)}" style="
                padding: 0.35rem 0.75rem;
                background: rgba(239, 68, 68, 0.15);
                border: 1px solid rgba(239, 68, 68, 0.3);
                border-radius: var(--radius-sm);
                color: var(--status-error);
                cursor: pointer;
                font-size: 0.8rem;
              ">${t(locale, "wa_api_keys.revoke")}</button>
            ` : '—'}
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".btn-revoke-key").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        if (id && confirm(t(locale, "wa_api_keys.confirm_revoke"))) {
          await ApiClient.delete(`/api/wa/api-keys/${id}`);
          await loadApiKeys(locale);
        }
      });
    });
  } catch {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
