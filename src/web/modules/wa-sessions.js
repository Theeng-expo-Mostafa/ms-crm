// src/web/modules/wa-sessions.js
// WhatsApp Session Management Module (T040)
// Lists sessions, gates connect behind OWNER role + risk_acknowledged: true, handles QR/Pairing challenge

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Sessions management view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaSessionsView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 1.25rem; font-weight: 700;">${t(locale, "wa_sessions.title")}</h3>
        <button id="btn-create-session-modal" class="btn" style="
          padding: 0.5rem 1.25rem;
          background: var(--accent-purple);
          border: none;
          border-radius: var(--radius-md);
          color: #fff;
          font-weight: 600;
          cursor: pointer;
        ">
          + ${t(locale, "wa_sessions.new_session")}
        </button>
      </div>

      <div class="glass-panel" style="flex: 1; overflow-y: auto; padding: 0;">
        <table style="width: 100%; border-collapse: collapse; text-align: start;">
          <thead>
            <tr style="border-bottom: 1px solid var(--border-glass); color: var(--text-muted); font-size: 0.85rem;">
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_sessions.label")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_sessions.status")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_sessions.generation")}</th>
              <th style="padding: 1rem 1.5rem;">${t(locale, "wa_sessions.risk_acknowledged")}</th>
              <th style="padding: 1rem 1.5rem; text-align: end;">${t(locale, "wa_sessions.actions")}</th>
            </tr>
          </thead>
          <tbody id="wa-sessions-table-body">
            <tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "common.loading")}</td></tr>
          </tbody>
        </table>
      </div>

      <div id="wa-session-connect-modal" style="
        display: none;
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.7);
        backdrop-filter: var(--backdrop-blur);
        z-index: 100;
        align-items: center;
        justify-content: center;
      ">
        <div class="glass-panel" style="width: 440px; max-width: 90%; padding: 2rem; border-radius: var(--radius-lg);">
          <h4 id="modal-session-title" style="font-size: 1.15rem; font-weight: 700; margin-bottom: 1rem;">${t(locale, "wa_sessions.connect_modal_title")}</h4>
          <input type="hidden" id="modal-session-id" value="">
          
          <div style="margin-bottom: 1.25rem;">
            <label style="display: block; font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.5rem;">${t(locale, "wa_sessions.method")}</label>
            <select id="modal-session-method" style="
              width: 100%;
              padding: 0.65rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              font-family: inherit;
            ">
              <option value="qr">${t(locale, "wa_sessions.method_qr")}</option>
              <option value="pairing">${t(locale, "wa_sessions.method_pairing")}</option>
            </select>
          </div>

          <div id="modal-phone-group" style="display: none; margin-bottom: 1.25rem;">
            <label style="display: block; font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.5rem;">${t(locale, "wa_sessions.phone_e164")}</label>
            <input type="text" id="modal-session-phone" placeholder="+2010..." style="
              width: 100%;
              padding: 0.65rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              font-family: inherit;
            ">
          </div>

          <div style="margin-bottom: 1.5rem; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: var(--radius-md); padding: 1rem;">
            <label style="display: flex; align-items: flex-start; gap: 0.75rem; cursor: pointer; font-size: 0.85rem;">
              <input type="checkbox" id="modal-risk-ack" style="margin-top: 0.2rem;">
              <span>${t(locale, "wa_sessions.risk_ack_label")}</span>
            </label>
          </div>

          <div id="modal-challenge-display" style="display: none; text-align: center; margin-bottom: 1.5rem;">
            <div id="modal-challenge-val" style="
              font-family: monospace;
              font-size: 1.35rem;
              font-weight: 700;
              letter-spacing: 2px;
              color: var(--accent-purple);
              padding: 1rem;
              background: var(--bg-surface);
              border-radius: var(--radius-md);
              border: 1px dashed var(--border-focus);
            "></div>
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 0.75rem;">
            <button id="btn-cancel-session-connect" class="btn" style="
              padding: 0.5rem 1rem;
              background: transparent;
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-muted);
              cursor: pointer;
            ">${t(locale, "wa_sessions.cancel")}</button>
            <button id="btn-submit-session-connect" class="btn" style="
              padding: 0.5rem 1.25rem;
              background: var(--accent-purple);
              border: none;
              border-radius: var(--radius-md);
              color: #fff;
              font-weight: 600;
              cursor: pointer;
            ">${t(locale, "wa_sessions.connect_now")}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  bindModalEvents(locale);
  await loadSessionsList(locale);
}

/**
 * Binds modal interaction events.
 * @param {'ar' | 'en'} locale
 */
function bindModalEvents(locale) {
  const modal = document.getElementById("wa-session-connect-modal");
  const cancelBtn = document.getElementById("btn-cancel-session-connect");
  const submitBtn = document.getElementById("btn-submit-session-connect");
  const methodSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById("modal-session-method"));
  const phoneGroup = document.getElementById("modal-phone-group");

  if (methodSelect && phoneGroup) {
    methodSelect.addEventListener("change", () => {
      phoneGroup.style.display = methodSelect.value === "pairing" ? "block" : "none";
    });
  }

  if (cancelBtn && modal) {
    cancelBtn.addEventListener("click", () => {
      modal.style.display = "none";
    });
  }

  if (submitBtn && modal) {
    submitBtn.addEventListener("click", async () => {
      const sessionId = /** @type {HTMLInputElement} */ (document.getElementById("modal-session-id"))?.value;
      const method = methodSelect?.value || "qr";
      const riskAck = /** @type {HTMLInputElement} */ (document.getElementById("modal-risk-ack"))?.checked;
      const phone = /** @type {HTMLInputElement} */ (document.getElementById("modal-session-phone"))?.value;

      if (!riskAck) {
        alert(t(locale, "wa_sessions.risk_required_alert"));
        return;
      }

      submitBtn.textContent = t(locale, "common.loading");
      // @ts-ignore
      submitBtn.disabled = true;

      try {
        const res = await ApiClient.post(`/api/wa/sessions/${sessionId}/connect`, {
          method,
          risk_acknowledged: true,
          phone: method === "pairing" ? phone : undefined
        });

        if (res && res.attemptId) {
          const challengeRes = await ApiClient.get(`/api/wa/sessions/${sessionId}/pairing?attemptId=${res.attemptId}`);
          const display = document.getElementById("modal-challenge-display");
          const valBox = document.getElementById("modal-challenge-val");
          if (display && valBox && challengeRes?.challengeValue) {
            valBox.textContent = challengeRes.challengeValue;
            display.style.display = "block";
          }
        }
        await loadSessionsList(locale);
      } catch (err) {
        alert(t(locale, "common.load_error"));
      } finally {
        submitBtn.textContent = t(locale, "wa_sessions.connect_now");
        // @ts-ignore
        submitBtn.disabled = false;
      }
    });
  }

  const createBtn = document.getElementById("btn-create-session-modal");
  if (createBtn) {
    createBtn.addEventListener("click", async () => {
      const label = prompt(t(locale, "wa_sessions.enter_session_label"));
      if (label && label.trim()) {
        await ApiClient.post("/api/wa/sessions", { label: label.trim() });
        await loadSessionsList(locale);
      }
    });
  }
}

/**
 * Loads sessions into table.
 * @param {'ar' | 'en'} locale
 */
async function loadSessionsList(locale) {
  const tbody = document.getElementById("wa-sessions-table-body");
  if (!tbody) return;

  try {
    const data = await ApiClient.get("/api/wa/sessions");
    const items = data?.items || [];

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">${t(locale, "wa_sessions.no_sessions")}</td></tr>`;
      return;
    }

    tbody.innerHTML = items.map((/** @type {any} */ s) => {
      const isOnline = s.status === "online";
      const isPairing = s.status === "pairing";
      const statusColor = isOnline ? "var(--status-online)" : (isPairing ? "var(--highlight-amber)" : "var(--status-offline)");

      return `
        <tr style="border-bottom: 1px solid var(--border-glass); font-size: 0.9rem;">
          <td style="padding: 1rem 1.5rem; font-weight: 600;">${escapeHtml(s.label)}</td>
          <td style="padding: 1rem 1.5rem;">
            <span style="display:inline-flex; align-items:center; gap:0.4rem; color: ${statusColor}; font-weight:600;">
              <span style="width:8px; height:8px; border-radius:50%; background: ${statusColor};"></span>
              <span>${escapeHtml(s.status)}</span>
            </span>
          </td>
          <td style="padding: 1rem 1.5rem; color: var(--text-secondary);">${escapeHtml(s.generation ?? 0)}</td>
          <td style="padding: 1rem 1.5rem; color: ${s.risk_acknowledged ? "var(--status-online)" : "var(--status-offline)"};">
            ${s.risk_acknowledged ? "✔" : "✖"}
          </td>
          <td style="padding: 1rem 1.5rem; text-align: end;">
            ${isOnline || isPairing ? `
              <button class="btn btn-disconnect" data-id="${escapeHtml(s.id)}" style="
                padding: 0.4rem 0.85rem;
                background: rgba(239, 68, 68, 0.15);
                border: 1px solid rgba(239, 68, 68, 0.3);
                border-radius: var(--radius-sm);
                color: var(--status-error);
                cursor: pointer;
              ">${t(locale, "wa_sessions.disconnect")}</button>
            ` : `
              <button class="btn btn-connect" data-id="${escapeHtml(s.id)}" data-label="${escapeHtml(s.label)}" style="
                padding: 0.4rem 0.85rem;
                background: var(--accent-purple);
                border: none;
                border-radius: var(--radius-sm);
                color: #fff;
                cursor: pointer;
              ">${t(locale, "wa_sessions.connect")}</button>
            `}
          </td>
        </tr>
      `;
    }).join("");

    // Bind row action buttons
    tbody.querySelectorAll(".btn-connect").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const modal = document.getElementById("wa-session-connect-modal");
        const idInput = /** @type {HTMLInputElement} */ (document.getElementById("modal-session-id"));
        if (modal && idInput && id) {
          idInput.value = id;
          modal.style.display = "flex";
        }
      });
    });

    tbody.querySelectorAll(".btn-disconnect").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        if (id && confirm(t(locale, "wa_sessions.confirm_disconnect"))) {
          await ApiClient.post(`/api/wa/sessions/${id}/disconnect`, { mode: "stop" });
          await loadSessionsList(locale);
        }
      });
    });
  } catch {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--status-error);">${t(locale, "common.load_error")}</td></tr>`;
  }
}
