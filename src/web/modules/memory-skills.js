// src/web/modules/memory-skills.js
// Procedural Skills / Playbooks View (/memory/skills)
// Dataset-grouped skills, search by name/maintainer/tag, expandable declaredTools + procedure, + Add skill modal

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Procedural Skills view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderMemorySkillsView(container, locale) {
  let searchQuery = "";
  let filterDatasetId = "";
  /** @type {any[]} */
  let datasets = [];
  /** @type {any[]} */
  let skills = [];
  /** @type {Set<string>} */
  const expandedIds = new Set();

  container.innerHTML = `
    <div class="memory-page-stack">
      <div class="memory-page-header">
        <div>
          <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_skills.title")}</h3>
          <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0.2rem;">${t(locale, "memory_skills.subtitle")}</p>
        </div>
        <button type="button" id="btn-open-add-skill" class="memory-btn-accent">
          + ${t(locale, "memory_skills.add_skill")}
        </button>
      </div>

      <div class="glass-panel" style="padding:1rem;display:flex;gap:0.75rem;flex-wrap:wrap;align-items:center;">
        <input id="skills-search-input" type="search" class="memory-input" style="flex:1;min-width:220px;" placeholder="${t(locale, "memory_skills.search_placeholder")}" />
        <select id="skills-dataset-filter" class="memory-select" style="width:240px;">
          <option value="">${t(locale, "memory_skills.all_datasets")}</option>
        </select>
      </div>

      <div id="skills-groups-container" style="display:flex;flex-direction:column;gap:1.25rem;">
        <div class="glass-panel" style="text-align:center;padding:2rem;color:var(--text-muted);">${t(locale, "common.loading")}</div>
      </div>

      <!-- Add Skill Modal -->
      <div id="modal-add-skill" class="memory-modal-backdrop" style="display:none;">
        <div class="glass-panel memory-modal" style="width:560px;">
          <h4 style="font-size:1.1rem;font-weight:700;margin-bottom:1rem;">${t(locale, "memory_skills.add_skill")}</h4>
          <form id="form-add-skill" style="display:flex;flex-direction:column;gap:0.8rem;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              <div>
                <label class="memory-field-label" for="skill-input-name">${t(locale, "memory_skills.skill_name")}</label>
                <input id="skill-input-name" type="text" required maxlength="120" class="memory-input" placeholder="${t(locale, "memory_skills.skill_name_placeholder")}" />
              </div>
              <div>
                <label class="memory-field-label" for="skill-input-dataset">${t(locale, "memory_skills.skill_dataset")}</label>
                <select id="skill-input-dataset" class="memory-select">
                  <option value="">${t(locale, "memory_skills.ungrouped")}</option>
                </select>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              <div>
                <label class="memory-field-label" for="skill-input-maintainer">${t(locale, "memory_skills.skill_maintainer")}</label>
                <input id="skill-input-maintainer" type="text" class="memory-input" placeholder="${t(locale, "memory_skills.skill_maintainer_placeholder")}" />
              </div>
              <div>
                <label class="memory-field-label" for="skill-input-tags">${t(locale, "memory_skills.skill_tags")}</label>
                <input id="skill-input-tags" type="text" class="memory-input" placeholder="${t(locale, "memory_skills.skill_tags_placeholder")}" />
              </div>
            </div>
            <div>
              <label class="memory-field-label" for="skill-input-tools">${t(locale, "memory_skills.skill_tools")}</label>
              <input id="skill-input-tools" type="text" class="memory-input" placeholder="${t(locale, "memory_skills.skill_tools_placeholder")}" />
            </div>
            <div>
              <label class="memory-field-label" for="skill-input-body">${t(locale, "memory_skills.skill_procedure")}</label>
              <textarea id="skill-input-body" rows="5" required maxlength="65536" class="memory-input" placeholder="${t(locale, "memory_skills.skill_procedure_placeholder")}"></textarea>
            </div>
            <div id="skill-modal-error" style="display:none;color:var(--status-error);font-size:0.82rem;"></div>
            <div style="display:flex;justify-content:flex-end;gap:0.6rem;margin-top:0.35rem;">
              <button type="button" id="btn-cancel-add-skill" class="memory-btn-ghost">${t(locale, "common.cancel")}</button>
              <button type="submit" class="memory-btn-accent">${t(locale, "common.save")}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  const searchEl = /** @type {HTMLInputElement} */ (document.getElementById("skills-search-input"));
  const dsFilterEl = /** @type {HTMLSelectElement} */ (document.getElementById("skills-dataset-filter"));
  const groupsEl = /** @type {HTMLElement} */ (document.getElementById("skills-groups-container"));
  const modalEl = /** @type {HTMLElement} */ (document.getElementById("modal-add-skill"));
  const modalForm = /** @type {HTMLFormElement} */ (document.getElementById("form-add-skill"));
  const modalDsSelect = /** @type {HTMLSelectElement} */ (document.getElementById("skill-input-dataset"));
  const modalErr = /** @type {HTMLElement} */ (document.getElementById("skill-modal-error"));

  async function loadDatasets() {
    try {
      const resp = await MemoryApi.listDatasets();
      datasets = resp?.items || [];
      for (const ds of datasets) {
        const opt1 = document.createElement("option");
        opt1.value = ds.id;
        opt1.textContent = ds.name;
        dsFilterEl.appendChild(opt1);

        const opt2 = document.createElement("option");
        opt2.value = ds.id;
        opt2.textContent = ds.name;
        modalDsSelect.appendChild(opt2);
      }
    } catch { /* Non-fatal */ }
  }

  async function loadSkills() {
    try {
      const resp = await MemoryApi.listSkills({
        datasetId: filterDatasetId || undefined,
        q: searchQuery.trim() || undefined
      });
      skills = resp?.items || [];
      renderGroups();
    } catch {
      groupsEl.innerHTML = `<div class="glass-panel" style="text-align:center;padding:2rem;color:var(--status-error);">${t(locale, "common.load_error")}</div>`;
    }
  }

  function renderGroups() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = skills.filter((sk) => {
      if (!q) return true;
      const hay = [
        sk.name,
        sk.maintainer,
        ...(Array.isArray(sk.tags) ? sk.tags : []),
        sk.body
      ].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      groupsEl.innerHTML = `<div class="glass-panel" style="text-align:center;padding:2rem;color:var(--text-muted);">${t(locale, "memory_skills.no_skills")}</div>`;
      return;
    }

    /** @type {Record<string, { label: string, items: any[] }>} */
    const grouped = {};
    for (const sk of filtered) {
      const gid = sk.datasetId || "__global__";
      if (!grouped[gid]) {
        grouped[gid] = {
          label: sk.datasetName || t(locale, "memory_skills.ungrouped"),
          items: []
        };
      }
      grouped[gid].items.push(sk);
    }

    groupsEl.innerHTML = Object.entries(grouped).map(([, grp]) => `
      <section class="glass-panel" style="padding:1.25rem;display:flex;flex-direction:column;gap:0.85rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-glass);padding-bottom:0.6rem;">
          <h4 style="font-size:1rem;font-weight:700;">📁 ${escapeHtml(grp.label)}</h4>
          <span class="memory-chip">${grp.items.length}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:0.65rem;">
          ${grp.items.map((sk) => {
            const open = expandedIds.has(sk.id);
            const tags = Array.isArray(sk.tags) ? sk.tags : [];
            const tools = Array.isArray(sk.declaredTools) ? sk.declaredTools : [];
            return `
              <div class="memory-skill-card" data-skill-id="${escapeHtml(sk.id)}">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
                  <div>
                    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                      <strong style="font-size:0.95rem;">${escapeHtml(sk.name)}</strong>
                      ${sk.version ? `<span class="memory-chip">v${escapeHtml(sk.version)}</span>` : ""}
                      ${sk.maintainer ? `<span class="memory-badge cyan">${escapeHtml(sk.maintainer)}</span>` : ""}
                    </div>
                    ${tags.length ? `
                      <div style="display:flex;flex-wrap:wrap;gap:0.35rem;margin-top:0.4rem;">
                        ${tags.map((/** @type {string} */ tag) => `<span class="memory-chip">#${escapeHtml(tag)}</span>`).join("")}
                      </div>
                    ` : ""}
                  </div>
                  <div style="display:flex;gap:0.45rem;">
                    <button type="button" class="memory-btn-ghost btn-toggle-skill" data-toggle-id="${escapeHtml(sk.id)}">
                      ${open ? t(locale, "memory_skills.collapse") : t(locale, "memory_skills.expand")}
                    </button>
                    <button type="button" class="memory-btn-danger-xs btn-delete-skill" data-del-id="${escapeHtml(sk.id)}">
                      ${t(locale, "common.delete")}
                    </button>
                  </div>
                </div>

                ${open ? `
                  <div style="margin-top:0.85rem;padding-top:0.85rem;border-top:1px solid var(--border-glass);display:flex;flex-direction:column;gap:0.75rem;">
                    <div>
                      <div class="memory-field-label">${t(locale, "memory_skills.declared_tools")}</div>
                      <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
                        ${tools.length ? tools.map((/** @type {string} */ tl) => `<span class="memory-badge purple">${escapeHtml(tl)}</span>`).join("") : `<span style="font-size:0.8rem;color:var(--text-muted);">—</span>`}
                      </div>
                    </div>
                    <div>
                      <div class="memory-field-label">${t(locale, "memory_skills.procedure_label")}</div>
                      <pre class="memory-code-block" dir="auto" style="direction:inherit;text-align:start;font-family:inherit;">${escapeHtml(sk.body || "")}</pre>
                    </div>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </section>
    `).join("");

    groupsEl.querySelectorAll(".btn-toggle-skill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-toggle-id");
        if (!id) return;
        if (expandedIds.has(id)) expandedIds.delete(id);
        else expandedIds.add(id);
        renderGroups();
      });
    });

    groupsEl.querySelectorAll(".btn-delete-skill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-id");
        if (!id || !confirm(t(locale, "memory_skills.confirm_delete"))) return;
        await MemoryApi.deleteSkill(id);
        await loadSkills();
      });
    });
  }

  searchEl.addEventListener("input", () => {
    searchQuery = searchEl.value;
    renderGroups();
  });

  dsFilterEl.addEventListener("change", () => {
    filterDatasetId = dsFilterEl.value;
    loadSkills();
  });

  document.getElementById("btn-open-add-skill")?.addEventListener("click", () => {
    modalErr.style.display = "none";
    modalForm.reset();
    modalEl.style.display = "flex";
  });

  document.getElementById("btn-cancel-add-skill")?.addEventListener("click", () => {
    modalEl.style.display = "none";
  });

  modalForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nameEl = /** @type {HTMLInputElement} */ (document.getElementById("skill-input-name"));
    const dsEl = /** @type {HTMLSelectElement} */ (document.getElementById("skill-input-dataset"));
    const maintEl = /** @type {HTMLInputElement} */ (document.getElementById("skill-input-maintainer"));
    const tagsEl = /** @type {HTMLInputElement} */ (document.getElementById("skill-input-tags"));
    const toolsEl = /** @type {HTMLInputElement} */ (document.getElementById("skill-input-tools"));
    const bodyEl = /** @type {HTMLTextAreaElement} */ (document.getElementById("skill-input-body"));

    const splitList = (/** @type {string} */ s) => s.split(",").map((x) => x.trim()).filter(Boolean);
    modalErr.style.display = "none";

    try {
      const created = await MemoryApi.createSkill({
        name: nameEl.value.trim(),
        datasetId: dsEl.value || null,
        maintainer: maintEl.value.trim() || undefined,
        tags: splitList(tagsEl.value),
        declaredTools: splitList(toolsEl.value),
        body: bodyEl.value.trim(),
        isActive: true
      });
      modalEl.style.display = "none";
      if (created?.id) expandedIds.add(created.id);
      await loadSkills();
    } catch (/** @type {any} */ err) {
      modalErr.textContent = err?.message || t(locale, "common.load_error");
      modalErr.style.display = "block";
    }
  });

  await loadDatasets();
  await loadSkills();
}
