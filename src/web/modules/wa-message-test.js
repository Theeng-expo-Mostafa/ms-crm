// src/web/modules/wa-message-test.js
// WhatsApp Message Tester Module (T046)
// Provides send policy preview, test message dispatch, and guard verification

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Message Tester view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaMessageTestView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <div class="glass-panel" style="width: 560px; max-width: 95%; padding: 2.5rem;">
        <h3 style="font-size: 1.35rem; font-weight: 700; margin-bottom: 0.5rem; text-align: center;">${t(locale, "wa_message_test.title")}</h3>
        <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 2rem; text-align: center;">
          ${t(locale, "wa_message_test.subtitle")}
        </p>

        <form id="form-msg-test" style="display: flex; flex-direction: column; gap: 1.25rem;">
          <div>
            <label style="display: block; font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.5rem;">${t(locale, "wa_message_test.target_chat")}</label>
            <select id="select-test-chat" style="
              width: 100%;
              padding: 0.65rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              font-family: inherit;
            ">
              <option value="">${t(locale, "common.loading")}</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.5rem;">${t(locale, "wa_message_test.message_text")}</label>
            <textarea id="input-test-text" rows="3" placeholder="${t(locale, "wa_message_test.type_test_message")}" style="
              width: 100%;
              padding: 0.75rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              font-family: inherit;
              resize: vertical;
            "></textarea>
          </div>

          <div id="test-policy-status" style="
            padding: 1rem;
            background: var(--bg-surface);
            border-radius: var(--radius-md);
            border: 1px solid var(--border-glass);
            font-size: 0.85rem;
            display: none;
          "></div>

          <button type="submit" id="btn-submit-msg-test" class="btn" style="
            padding: 0.75rem 1.5rem;
            background: var(--accent-purple);
            border: none;
            border-radius: var(--radius-md);
            color: #fff;
            font-weight: 600;
            cursor: pointer;
            margin-top: 0.5rem;
          ">
            ${t(locale, "wa_message_test.send_test")}
          </button>
        </form>
      </div>
    </div>
  `;

  const chatSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById("select-test-chat"));
  const textInput = /** @type {HTMLTextAreaElement | null} */ (document.getElementById("input-test-text"));
  const form = document.getElementById("form-msg-test");
  const policyStatus = document.getElementById("test-policy-status");
  const submitBtn = document.getElementById("btn-submit-msg-test");

  if (chatSelect) {
    try {
      const convs = await ApiClient.get("/api/inbox/conversations?channel=whatsapp");
      const items = convs?.items || [];
      if (items.length > 0) {
        chatSelect.innerHTML = items.map((/** @type {any} */ c) => `
          <option value="${escapeHtml(c.id)}">${escapeHtml(c.contact_name || c.provider_chat_ref)} (${escapeHtml(c.provider_chat_ref || 'WA')})</option>
        `).join("");
      } else {
        chatSelect.innerHTML = `<option value="">${t(locale, "wa_chats.no_chats")}</option>`;
      }
    } catch {
      chatSelect.innerHTML = `<option value="">${t(locale, "common.load_error")}</option>`;
    }
  }

  if (form && chatSelect && textInput && policyStatus && submitBtn) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const chatId = chatSelect.value;
      const text = textInput.value.trim();
      if (!chatId || !text) return;

      submitBtn.textContent = t(locale, "common.loading");
      // @ts-ignore
      submitBtn.disabled = true;

      try {
        const idempKey = `test_${Date.now()}`;
        const res = await ApiClient.post(`/api/wa/chats/${chatId}/messages`, { text }, {
          headers: { "Idempotency-Key": idempKey }
        });

        policyStatus.style.display = "block";
        policyStatus.innerHTML = `
          <span style="color: var(--status-online); font-weight: 600;">✔ ${t(locale, "wa_message_test.sent_success")}</span><br>
          <span style="color: var(--text-muted); font-size: 0.8rem;">Operation ID: ${escapeHtml(res?.operationId || idempKey)}</span>
        `;
        textInput.value = "";
      } catch (err) {
        policyStatus.style.display = "block";
        policyStatus.innerHTML = `
          <span style="color: var(--status-error); font-weight: 600;">✖ ${t(locale, "wa_message_test.send_failed")}</span><br>
          <span style="color: var(--text-muted); font-size: 0.8rem;">${escapeHtml(/** @type {any} */ (err).message || "Policy violation")}</span>
        `;
      } finally {
        submitBtn.textContent = t(locale, "wa_message_test.send_test");
        // @ts-ignore
        submitBtn.disabled = false;
      }
    });
  }
}
