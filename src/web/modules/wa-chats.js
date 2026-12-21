// src/web/modules/wa-chats.js
// WhatsApp Gateway Chats Module (T041)
// Displays chat list, provider details, and 24h Customer Service Window policy status

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Chats view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaChatsView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: grid; grid-template-columns: 320px 1fr; gap: 1rem;">
      <div class="glass-panel" style="padding: 0; display: flex; flex-direction: column; overflow: hidden;">
        <div style="padding: 1rem 1.25rem; border-bottom: 1px solid var(--border-glass);">
          <h4 style="font-size: 1.05rem; font-weight: 700;">${t(locale, "wa_chats.title")}</h4>
        </div>
        <div id="wa-chats-list" style="flex: 1; overflow-y: auto;">
          <div style="padding: 2rem; text-align: center; color: var(--text-muted);">${t(locale, "common.loading")}</div>
        </div>
      </div>

      <div class="glass-panel" style="padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem;">
        <div id="wa-chat-details-header" style="border-bottom: 1px solid var(--border-glass); padding-bottom: 1rem;">
          <h4 id="wa-chat-contact-name" style="font-size: 1.15rem; font-weight: 700; margin-bottom: 0.25rem;">—</h4>
          <span id="wa-chat-ref" style="color: var(--text-muted); font-size: 0.85rem;">—</span>
        </div>

        <div id="wa-chat-policy-card" style="
          padding: 1.25rem;
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
        ">
          <div style="font-size: 0.9rem; font-weight: 600; margin-bottom: 0.5rem; display: flex; justify-content: space-between;">
            <span>${t(locale, "wa_chats.policy_title")}</span>
            <span id="wa-policy-provider-badge" style="font-size: 0.8rem; color: var(--accent-purple);">—</span>
          </div>
          <div id="wa-policy-desc" style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5;">
            ${t(locale, "wa_chats.select_chat_prompt")}
          </div>
        </div>

        <div style="flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-muted); font-size: 0.9rem;">
          <a href="/inbox" class="btn" style="
            padding: 0.65rem 1.25rem;
            background: var(--accent-purple);
            border: none;
            border-radius: var(--radius-md);
            color: #fff;
            text-decoration: none;
            font-weight: 600;
          ">
            💬 ${t(locale, "wa_chats.open_in_inbox")}
          </a>
        </div>
      </div>
    </div>
  `;

  await loadChats(locale);
}

/**
 * Loads conversations from CRM inbox API.
 * @param {'ar' | 'en'} locale
 */
async function loadChats(locale) {
  const listContainer = document.getElementById("wa-chats-list");
  if (!listContainer) return;

  try {
    const data = await ApiClient.get("/api/inbox/conversations?channel=whatsapp");
    const items = data?.items || [];

    if (items.length === 0) {
      listContainer.innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--text-muted);">${t(locale, "wa_chats.no_chats")}</div>`;
      return;
    }

    listContainer.innerHTML = items.map((/** @type {any} */ c) => `
      <div class="chat-item" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.contact_name || c.provider_chat_ref)}" data-ref="${escapeHtml(c.provider_chat_ref || '')}" style="
        padding: 1rem 1.25rem;
        border-bottom: 1px solid var(--border-glass);
        cursor: pointer;
        transition: background var(--transition-fast);
      ">
        <div style="font-weight: 600; font-size: 0.95rem; margin-bottom: 0.25rem;">${escapeHtml(c.contact_name || c.provider_chat_ref)}</div>
        <div style="color: var(--text-muted); font-size: 0.8rem;">${escapeHtml(c.provider_chat_ref || '—')}</div>
      </div>
    `).join("");

    listContainer.querySelectorAll(".chat-item").forEach((item) => {
      item.addEventListener("click", () => {
        const id = item.getAttribute("data-id");
        const name = item.getAttribute("data-name");
        const ref = item.getAttribute("data-ref");
        if (id) selectChat(id, name || "", ref || "", locale);
      });
    });
  } catch {
    listContainer.innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--status-error);">${t(locale, "common.load_error")}</div>`;
  }
}

/**
 * Selects a chat and evaluates policy.
 * @param {string} chatId
 * @param {string} name
 * @param {string} ref
 * @param {'ar' | 'en'} locale
 */
async function selectChat(chatId, name, ref, locale) {
  const nameEl = document.getElementById("wa-chat-contact-name");
  const refEl = document.getElementById("wa-chat-ref");
  const badgeEl = document.getElementById("wa-policy-provider-badge");
  const descEl = document.getElementById("wa-policy-desc");

  if (nameEl) nameEl.textContent = name;
  if (refEl) refEl.textContent = ref;

  try {
    const policy = await ApiClient.get(`/api/wa/chats/${chatId}/policy`);
    if (!policy) return;

    if (badgeEl) badgeEl.textContent = policy.provider?.toUpperCase() || "WHATSAPP";

    if (descEl) {
      if (policy.canSendText) {
        descEl.innerHTML = `
          <span style="color: var(--status-online); font-weight: 600;">✔ ${t(locale, "wa_chats.can_send_text")}</span><br>
          <span style="color: var(--text-muted);">${t(locale, "wa_chats.window_expires")}: ${policy.windowExpiresAt ? escapeHtml(new Date(policy.windowExpiresAt).toLocaleString(locale)) : "N/A"}</span>
        `;
      } else {
        descEl.innerHTML = `
          <span style="color: var(--status-error); font-weight: 600;">✖ ${t(locale, "wa_chats.window_expired")}</span><br>
          <span style="color: var(--text-muted);">${t(locale, "wa_chats.template_only_notice")} (${escapeHtml(policy.reasonCode || '')})</span>
        `;
      }
    }
  } catch {
    if (descEl) descEl.textContent = t(locale, "common.load_error");
  }
}
