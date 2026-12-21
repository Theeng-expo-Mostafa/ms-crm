// src/web/modules/wa-add-ons.js
// WhatsApp Internal Add-ons Catalog & Automation Module (T048)

import { ApiClient } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the WhatsApp Add-ons view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderWaAddOnsView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column; gap: 1.5rem;">
      <div>
        <h3 style="font-size: 1.25rem; font-weight: 700; margin-bottom: 0.25rem;">${t(locale, "wa_add_ons.title")}</h3>
        <p style="color: var(--text-muted); font-size: 0.9rem;">${t(locale, "wa_add_ons.subtitle")}</p>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem; overflow-y: auto;">
        <!-- Add-on 1: Meta Marketing Integration -->
        <div class="glass-panel" style="padding: 1.5rem; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
              <span style="font-size: 1.5rem;">📈</span>
              <span style="padding: 0.2rem 0.6rem; border-radius: var(--radius-sm); background: rgba(16, 185, 129, 0.15); color: var(--status-online); font-size: 0.75rem; font-weight: 600;">ACTIVE</span>
            </div>
            <h4 style="font-size: 1.05rem; font-weight: 600; margin-bottom: 0.5rem;">${t(locale, "wa_add_ons.meta_marketing")}</h4>
            <p style="color: var(--text-secondary); font-size: 0.85rem; line-height: 1.5;">${t(locale, "wa_add_ons.meta_marketing_desc")}</p>
          </div>
          <div style="margin-top: 1.5rem;">
            <button class="btn btn-config-addon" style="
              width: 100%;
              padding: 0.5rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              cursor: pointer;
              font-size: 0.85rem;
            ">${t(locale, "wa_add_ons.configure")}</button>
          </div>
        </div>

        <!-- Add-on 2: Automated AI Debouncer -->
        <div class="glass-panel" style="padding: 1.5rem; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
              <span style="font-size: 1.5rem;">⏱️</span>
              <span style="padding: 0.2rem 0.6rem; border-radius: var(--radius-sm); background: rgba(16, 185, 129, 0.15); color: var(--status-online); font-size: 0.75rem; font-weight: 600;">ACTIVE</span>
            </div>
            <h4 style="font-size: 1.05rem; font-weight: 600; margin-bottom: 0.5rem;">${t(locale, "wa_add_ons.debouncer")}</h4>
            <p style="color: var(--text-secondary); font-size: 0.85rem; line-height: 1.5;">${t(locale, "wa_add_ons.debouncer_desc")}</p>
          </div>
          <div style="margin-top: 1.5rem;">
            <button class="btn btn-config-addon" style="
              width: 100%;
              padding: 0.5rem 1rem;
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              color: var(--text-primary);
              cursor: pointer;
              font-size: 0.85rem;
            ">${t(locale, "wa_add_ons.configure")}</button>
          </div>
        </div>

        <!-- Add-on 3: Telegram Notification Bridge -->
        <div class="glass-panel" style="padding: 1.5rem; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
              <span style="font-size: 1.5rem;">✈️</span>
              <span style="padding: 0.2rem 0.6rem; border-radius: var(--radius-sm); background: rgba(139, 92, 246, 0.15); color: var(--accent-purple); font-size: 0.75rem; font-weight: 600;">AVAILABLE</span>
            </div>
            <h4 style="font-size: 1.05rem; font-weight: 600; margin-bottom: 0.5rem;">${t(locale, "wa_add_ons.telegram_bridge")}</h4>
            <p style="color: var(--text-secondary); font-size: 0.85rem; line-height: 1.5;">${t(locale, "wa_add_ons.telegram_bridge_desc")}</p>
          </div>
          <div style="margin-top: 1.5rem;">
            <button class="btn btn-config-addon" style="
              width: 100%;
              padding: 0.5rem 1rem;
              background: var(--accent-purple);
              border: none;
              border-radius: var(--radius-md);
              color: #fff;
              cursor: pointer;
              font-size: 0.85rem;
              font-weight: 600;
            ">${t(locale, "wa_add_ons.enable")}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll(".btn-config-addon").forEach((btn) => {
    btn.addEventListener("click", () => {
      alert(t(locale, "wa_add_ons.configured_notice"));
    });
  });
}
