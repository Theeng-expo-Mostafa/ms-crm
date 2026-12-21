// src/web/modules/wa-number-checker.js
// Single E.164 Number Verification Module (T042)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Number Checker view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaNumberCheckerView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <div class="glass-panel" style="width: 520px; max-width: 95%; padding: 2.5rem; text-align: center;">
        <div style="font-size: 2.5rem; margin-bottom: 1rem;">🔍</div>
        <h3 style="font-size: 1.35rem; font-weight: 700; margin-bottom: 0.5rem;">${t(locale, "wa_number_checker.title")}</h3>
        <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 2rem;">
          ${t(locale, "wa_number_checker.subtitle")}
        </p>

        <form id="form-number-check" style="display: flex; gap: 0.75rem; margin-bottom: 2rem;">
          <input type="text" id="input-phone-check" placeholder="+201012345678" style="
            flex: 1;
            padding: 0.75rem 1rem;
            background: var(--bg-surface);
            border: 1px solid var(--border-glass);
            border-radius: var(--radius-md);
            color: var(--text-primary);
            font-family: monospace;
            font-size: 1rem;
          " required>
          <button type="submit" id="btn-submit-check" class="btn" style="
            padding: 0.75rem 1.5rem;
            background: var(--accent-purple);
            border: none;
            border-radius: var(--radius-md);
            color: #fff;
            font-weight: 600;
            cursor: pointer;
          ">
            ${t(locale, "wa_number_checker.check")}
          </button>
        </form>

        <div id="check-result-card" style="
          display: none;
          padding: 1.5rem;
          background: var(--bg-surface);
          border-radius: var(--radius-md);
          border: 1px solid var(--border-glass);
          text-align: start;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
            <span style="font-weight: 600; font-size: 0.95rem;">${t(locale, "wa_number_checker.result")}</span>
            <span id="badge-check-status" style="font-weight: 700; font-size: 0.85rem;">—</span>
          </div>
          <div id="text-check-details" style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5;">
            —
          </div>
        </div>
      </div>
    </div>
  `;

  const form = document.getElementById("form-number-check");
  const phoneInput = /** @type {HTMLInputElement | null} */ (document.getElementById("input-phone-check"));
  const btn = document.getElementById("btn-submit-check");
  const resultCard = document.getElementById("check-result-card");
  const badge = document.getElementById("badge-check-status");
  const details = document.getElementById("text-check-details");

  if (form && phoneInput && btn && resultCard && badge && details) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const phone = phoneInput.value.trim();
      if (!phone) return;

      btn.textContent = t(locale, "common.loading");
      // @ts-ignore
      btn.disabled = true;

      try {
        const res = await ApiClient.post("/api/wa/number-check", { phone });
        resultCard.style.display = "block";

        if (res?.valid) {
          badge.textContent = "VALID (WhatsApp)";
          badge.style.color = "var(--status-online)";
          details.innerHTML = `
            <strong>${t(locale, "wa_number_checker.phone")}:</strong> ${escapeHtml(res.phone)}<br>
            <strong>${t(locale, "wa_number_checker.provider")}:</strong> WhatsApp Cloud / Baileys
          `;
        } else {
          badge.textContent = "UNSUPPORTED";
          badge.style.color = "var(--status-error)";
          details.innerHTML = `
            <strong>${t(locale, "wa_number_checker.reason")}:</strong> ${escapeHtml(res?.reason || "Not registered on WhatsApp network")}
          `;
        }
      } catch (err) {
        resultCard.style.display = "block";
        badge.textContent = "ERROR";
        badge.style.color = "var(--status-error)";
        details.textContent = t(locale, "common.load_error");
      } finally {
        btn.textContent = t(locale, "wa_number_checker.check");
        // @ts-ignore
        btn.disabled = false;
      }
    });
  }
}
