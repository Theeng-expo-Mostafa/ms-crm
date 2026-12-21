import { escapeHtml } from "../html.js";
// src/web/modules/inbox.js
// Omnichannel Inbox module: conversation list, thread viewer, and status actions

import { ApiClient } from "../api.js";
import { t, tOr } from "../i18n/index.js";

/** @type {string | null} */
let selectedConversationId = null;

/**
 * Renders the Inbox view.
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderInboxView(container, locale) {
  container.innerHTML = `
    <div class="inbox-layout">
      <!-- Conversations list panel -->
      <div class="glass-panel inbox-list-panel">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
          <h3 style="font-size: 1.1rem; font-weight: 600;">${t(locale, "inbox.title")}</h3>
          <span style="font-size: 0.8rem; color: var(--text-muted);">${t(locale, "inbox.all_channels")}</span>
        </div>
        <div id="inbox-conversations-list" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem;">
          <p style="color: var(--text-muted); font-size: 0.9rem; text-align: center; padding: 2rem 0;">${t(locale, "common.loading")}</p>
        </div>
      </div>

      <!-- Thread panel -->
      <div class="glass-panel" id="inbox-thread-panel" style="flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 1.5rem;">
        <p style="color: var(--text-muted); text-align: center; margin: auto;">${t(locale, "inbox.select_conversation")}</p>
      </div>
    </div>
  `;

  await loadConversations(locale);
}

/**
 * @param {'ar' | 'en'} locale
 */
async function loadConversations(locale) {
  const listEl = document.getElementById("inbox-conversations-list");
  if (!listEl) return;

  try {
    const data = await ApiClient.get("/api/inbox/conversations");
    const items = data?.items || [];

    if (items.length === 0) {
      listEl.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem; text-align: center; padding: 2rem 0;">${t(locale, "inbox.no_conversations")}</p>`;
      return;
    }

    listEl.innerHTML = items.map((/** @type {any} */ c) => `
      <div class="conversation-item ${c.id === selectedConversationId ? "active" : ""}" data-id="${escapeHtml(c.id)}" style="
        padding: 0.75rem 1rem;
        background: ${c.id === selectedConversationId ? "rgba(139, 92, 246, 0.2)" : "var(--bg-glass-card)"};
        border: 1px solid ${c.id === selectedConversationId ? "var(--accent-purple)" : "var(--border-glass)"};
        border-radius: var(--radius-md);
        cursor: pointer;
        transition: all var(--transition-fast);
      ">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
          <strong style="font-size: 0.95rem;">${escapeHtml(c.contactName || t(locale, "inbox.contact_fallback"))}</strong>
          <span style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(c.channel)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; color: var(--text-secondary);">
          <span>${c.status === "open" ? "🟢 " + t(locale, "inbox.open") : "⚪ " + t(locale, "inbox.closed")}</span>
          <span style="font-size: 0.75rem; color: var(--text-muted);">${new Date(c.lastMessageAt).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-US", { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
      </div>
    `).join("");

    // Bind item clicks
    listEl.querySelectorAll(".conversation-item").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-id");
        if (id) {
          selectedConversationId = id;
          loadConversations(locale);
          loadThread(id, locale, "open");
        }
      });
    });

    // If an item was selected, reload its thread with its current status without losing selection
    if (selectedConversationId) {
      const selected = items.find((/** @type {any} */ c) => c.id === selectedConversationId);
      if (selected) {
        loadThread(selectedConversationId, locale, selected.status ?? "open");
      }
    }
  } catch {
    listEl.innerHTML = `<p style="color: var(--status-error); font-size: 0.85rem; text-align: center;">${t(locale, "common.load_error")}</p>`;
  }
}

/**
 * @param {string} conversationId
 * @param {'ar' | 'en'} locale
 * @param {'open' | 'closed'} [status]
 */
async function loadThread(conversationId, locale, status = "open") {
  const threadEl = document.getElementById("inbox-thread-panel");
  if (!threadEl) return;

  try {
    const data = await ApiClient.get(`/api/inbox/conversations/${conversationId}/messages`);
    const messages = (data?.items || []).reverse(); // Render chronologically
    const isOpen = status === "open";
    const actionKey = isOpen ? "inbox.close_conv" : "inbox.reopen";

    // Fetch send policy for conversation
    let policy = null;
    try {
      policy = await ApiClient.get(`/api/wa/chats/${conversationId}/policy`);
    } catch {
      // Non-whatsapp or policy unconfigured
    }

    const isWhatsApp = policy?.provider === "whatsapp";
    const canSendText = policy?.canSendText ?? true;

    threadEl.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 1rem; border-bottom: 1px solid var(--border-glass); margin-bottom: 0.75rem;">
        <h4 style="font-size: 1rem; font-weight: 600;">${t(locale, "inbox.conversation_label")}: ${escapeHtml(conversationId.slice(0, 8))}...</h4>
        <button type="button" class="btn-toggle-status" id="btn-toggle-conv-status" style="
          background: var(--bg-glass-card);
          border: 1px solid var(--border-glass);
          color: var(--text-primary);
          padding: 0.35rem 0.75rem;
          border-radius: var(--radius-sm);
          cursor: pointer;
          font-family: inherit;
          font-size: 0.85rem;
        ">${t(locale, actionKey)}</button>
      </div>

      ${isWhatsApp ? `
        <div id="csw-policy-banner" style="
          padding: 0.5rem 1rem;
          margin-bottom: 1rem;
          border-radius: var(--radius-md);
          font-size: 0.8rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: ${canSendText ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)"};
          color: ${canSendText ? "var(--status-online)" : "var(--highlight-amber)"};
          border: 1px solid ${canSendText ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)"};
        ">
          <span>${canSendText ? "🟢" : "⚠️"}</span>
          <span>${canSendText ? t(locale, "inbox.csw_banner_active") : t(locale, "inbox.csw_banner_expired")}</span>
        </div>
      ` : ""}

      <div style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1rem;">
        ${messages.map((/** @type {any} */ m) => `
          <div style="
            align-self: ${m.direction === "outbound" ? "flex-end" : "flex-start"};
            max-width: 70%;
            background: ${m.direction === "outbound" ? "linear-gradient(135deg, var(--accent-purple), #7C3AED)" : "var(--bg-glass-card)"};
            color: white;
            padding: 0.75rem 1rem;
            border-radius: var(--radius-md);
            border: 1px solid ${m.direction === "outbound" ? "transparent" : "var(--border-glass)"};
            box-shadow: 0 2px 8px rgba(0,0,0,0.2);
          ">
            <div style="font-size: 0.95rem; margin-bottom: 0.25rem;">${escapeHtml(m.body || "")}</div>
            <div style="font-size: 0.7rem; color: rgba(255,255,255,0.7); text-align: ${m.direction === "outbound" ? "left" : "right"};">
              ${new Date(m.createdAt).toLocaleTimeString()} • ${escapeHtml(tOr(locale, "status." + m.status, m.status))}
            </div>
          </div>
        `).join("")}
      </div>

      <!-- Message Composer -->
      <form id="form-inbox-reply" style="display: flex; gap: 0.5rem; align-items: center;">
        <input type="text" id="input-inbox-reply" placeholder="${t(locale, "inbox.type_message")}" style="
          flex: 1;
          padding: 0.65rem 1rem;
          background: var(--bg-surface);
          border: 1px solid var(--border-glass);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          font-family: inherit;
          font-size: 0.9rem;
        ">
        <button type="submit" id="btn-inbox-send" class="btn" style="
          padding: 0.65rem 1.25rem;
          background: var(--accent-purple);
          border: none;
          border-radius: var(--radius-md);
          color: #fff;
          font-weight: 600;
          cursor: pointer;
        ">${t(locale, "inbox.send")}</button>
      </form>
    `;

    const replyForm = document.getElementById("form-inbox-reply");
    const replyInput = /** @type {HTMLInputElement | null} */ (document.getElementById("input-inbox-reply"));
    if (replyForm && replyInput) {
      replyForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = replyInput.value.trim();
        if (!text) return;

        try {
          const idempKey = `inbox_${Date.now()}`;
          await ApiClient.post(`/api/wa/chats/${conversationId}/messages`, { text }, {
            headers: { "Idempotency-Key": idempKey }
          });
          replyInput.value = "";
          await loadThread(conversationId, locale, status);
        } catch {
          alert(t(locale, "common.load_error"));
        }
      });
    }

    document.getElementById("btn-toggle-conv-status")?.addEventListener("click", async () => {
      try {
        await ApiClient.patch(`/api/inbox/conversations/${conversationId}`, { status: isOpen ? "closed" : "open" });
      } catch {
        // Keep the current view; the next refresh reconciles with the server.
      }
      await loadConversations(locale);
    });
  } catch {
    threadEl.innerHTML = `<p style="color: var(--status-error); text-align: center;">${t(locale, "common.load_error")}</p>`;
  }
}
