import { escapeHtml } from "../html.js";
// src/web/modules/pipeline.js
// Pipeline Kanban stage columns with lead movement

import { ApiClient } from "../api.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Pipeline Kanban view.
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderPipelineView(container, locale) {
  container.innerHTML = `
    <div style="height: 100%; display: flex; flex-direction: column;">
      <h3 style="font-size: 1.25rem; font-weight: 700; margin-bottom: 1.25rem;">${t(locale, "pipeline.title")}</h3>
      <div id="pipeline-stages-container" style="display: flex; gap: 1.25rem; flex: 1; overflow-x: auto; padding-bottom: 1rem;">
        <p style="color: var(--text-muted);">${t(locale, "common.loading")}</p>
      </div>
    </div>
  `;

  try {
    const stagesData = await ApiClient.get("/api/pipeline/stages");
    const stages = stagesData?.items || [];

    const containerEl = document.getElementById("pipeline-stages-container");
    if (!containerEl) return;

    if (stages.length === 0) {
      containerEl.innerHTML = `<p style="color: var(--text-muted);">${t(locale, "pipeline.no_stages")}</p>`;
      return;
    }

    // Load leads for all stages
    const stagesWithLeads = await Promise.all(
      stages.map(async (/** @type {any} */ st) => {
        const leadsData = await ApiClient.get(`/api/pipeline/stages/${st.id}/leads?limit=50`);
        return { ...st, leads: leadsData?.items || [] };
      })
    );

    containerEl.innerHTML = stagesWithLeads.map((/** @type {any} */ st) => `
      <div class="glass-panel" style="width: 320px; flex-shrink: 0; display: flex; flex-direction: column; padding: 1.25rem; max-height: 100%;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; border-bottom: 1px solid var(--border-glass); padding-bottom: 0.75rem;">
          <strong style="font-size: 1.05rem;">${escapeHtml(st.name)}</strong>
          <span style="font-size: 0.8rem; background: rgba(139, 92, 246, 0.2); color: var(--accent-purple); padding: 0.15rem 0.5rem; border-radius: var(--radius-full); font-weight: 600;">
            ${st.leads.length}
          </span>
        </div>

        <div style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.75rem;">
          ${st.leads.length === 0 ? `<p style="color: var(--text-muted); font-size: 0.85rem; text-align: center; padding: 2rem 0;">${t(locale, "pipeline.no_leads")}</p>` : ""}
          ${st.leads.map((/** @type {any} */ l) => `
            <div style="
              background: var(--bg-surface);
              border: 1px solid var(--border-glass);
              border-radius: var(--radius-md);
              padding: 0.85rem;
              display: flex;
              flex-direction: column;
              gap: 0.5rem;
            ">
              <strong style="font-size: 0.95rem;">${escapeHtml(l.title)}</strong>
              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; color: var(--text-muted);">
                <span>${new Date(l.createdAt).toLocaleDateString()}</span>
                <!-- Move dropdown button -->
                <select class="select-move-stage" data-lead-id="${escapeHtml(l.id)}" style="
                  background: var(--bg-glass-card);
                  border: 1px solid var(--border-glass);
                  color: var(--text-secondary);
                  padding: 0.2rem 0.4rem;
                  border-radius: var(--radius-sm);
                  font-family: inherit;
                  font-size: 0.75rem;
                ">
                  <option value="" disabled selected>${t(locale, "pipeline.move_to")}</option>
                  ${stages.filter((/** @type {any} */ s) => s.id !== st.id).map((/** @type {any} */ s) => `
                    <option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>
                  `).join("")}
                </select>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `).join("");

    // Bind stage move select changes
    containerEl.querySelectorAll(".select-move-stage").forEach((sel) => {
      sel.addEventListener("change", async (e) => {
        const leadId = sel.getAttribute("data-lead-id");
        // @ts-ignore
        const targetStageId = e.target.value;
        if (leadId && targetStageId) {
          await ApiClient.patch(`/api/pipeline/leads/${leadId}/stage`, { stageId: targetStageId });
          renderPipelineView(container, locale);
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<p style="color: var(--status-error);">${t(locale, "common.load_error")}</p>`;
  }
}
