// src/web/modules/memory-search.js
// Hybrid Search & Recall Playground (/memory/search)
// Split-pane: left controls + suggested prompts + history; right query input + cited results with scores

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Memory Search & Recall view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderMemorySearchView(container, locale) {
  /** @type {'text' | 'hybrid' | 'graph'} */
  let mode = "hybrid";
  let datasetId = "";
  /** @type {Array<{ query: string, mode: string, count: number, latencyMs: number }>} */
  const history = [];

  container.innerHTML = `
    <div class="memory-page-stack" style="height:100%;">
      <div class="memory-page-header">
        <div>
          <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_search.title")}</h3>
          <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0.2rem;">${t(locale, "memory_search.subtitle")}</p>
        </div>
      </div>

      <div class="memory-split-pane">
        <!-- Left/Start Controls Pane -->
        <aside class="glass-panel memory-master-pane" style="gap:1rem;">
          <div>
            <label class="memory-field-label" for="search-dataset-select">${t(locale, "memory_search.dataset_label")}</label>
            <select id="search-dataset-select" class="memory-select">
              <option value="">${t(locale, "memory_search.all_datasets")}</option>
            </select>
          </div>

          <div>
            <div class="memory-field-label">${t(locale, "memory_search.mode_label")}</div>
            <div class="memory-pill-group" id="search-mode-pills">
              <button type="button" class="memory-pill" data-mode="text">${t(locale, "memory_search.mode_text")}</button>
              <button type="button" class="memory-pill active" data-mode="hybrid">${t(locale, "memory_search.mode_hybrid")}</button>
              <button type="button" class="memory-pill" data-mode="graph">${t(locale, "memory_search.mode_graph")}</button>
            </div>
          </div>

          <div>
            <div class="memory-field-label">${t(locale, "memory_search.suggested_title")}</div>
            <div style="display:flex;flex-direction:column;gap:0.45rem;">
              <button type="button" class="memory-prompt-chip">${t(locale, "memory_search.prompt_1")}</button>
              <button type="button" class="memory-prompt-chip">${t(locale, "memory_search.prompt_2")}</button>
              <button type="button" class="memory-prompt-chip">${t(locale, "memory_search.prompt_3")}</button>
            </div>
          </div>

          <div style="flex:1;overflow-y:auto;">
            <div class="memory-field-label">${t(locale, "memory_search.recent_queries")}</div>
            <div id="search-history-list" style="display:flex;flex-direction:column;gap:0.4rem;">
              <div style="font-size:0.8rem;color:var(--text-muted);">${t(locale, "memory_search.no_history")}</div>
            </div>
          </div>
        </aside>

        <!-- Right/End Results Playground -->
        <section class="glass-panel memory-detail-pane" style="display:flex;flex-direction:column;gap:1rem;">
          <form id="form-memory-search" style="display:flex;gap:0.65rem;flex-wrap:wrap;">
            <input id="input-memory-search" type="text" required maxlength="500" class="memory-input" style="flex:1;min-width:220px;" placeholder="${t(locale, "memory_search.input_placeholder")}" />
            <button type="submit" id="btn-run-memory-search" class="memory-btn-accent">${t(locale, "memory_search.submit_btn")}</button>
          </form>

          <div id="search-results-area" style="flex:1;overflow-y:auto;">
            <div class="memory-empty-state">${t(locale, "memory_search.empty_state")}</div>
          </div>
        </section>
      </div>
    </div>
  `;

  const dsSelect = /** @type {HTMLSelectElement} */ (document.getElementById("search-dataset-select"));
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-memory-search"));
  const input = /** @type {HTMLInputElement} */ (document.getElementById("input-memory-search"));
  const submitBtn = /** @type {HTMLButtonElement} */ (document.getElementById("btn-run-memory-search"));
  const resultsEl = /** @type {HTMLElement} */ (document.getElementById("search-results-area"));
  const historyEl = /** @type {HTMLElement} */ (document.getElementById("search-history-list"));

  // Populate datasets
  MemoryApi.listDatasets().then((resp) => {
    for (const ds of resp?.items || []) {
      const opt = document.createElement("option");
      opt.value = ds.id;
      opt.textContent = ds.name;
      dsSelect.appendChild(opt);
    }
  }).catch(() => { /* Non-fatal */ });

  dsSelect.addEventListener("change", () => {
    datasetId = dsSelect.value;
  });

  container.querySelectorAll("#search-mode-pills .memory-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      mode = /** @type {'text' | 'hybrid' | 'graph'} */ (pill.getAttribute("data-mode") || "hybrid");
      container.querySelectorAll("#search-mode-pills .memory-pill").forEach((p) => p.classList.toggle("active", p === pill));
    });
  });

  container.querySelectorAll(".memory-prompt-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      input.value = chip.textContent?.trim() || "";
      executeSearch(input.value);
    });
  });

  function renderHistory() {
    if (!history.length) return;
    historyEl.innerHTML = history.map((h) => `
      <button type="button" class="memory-history-item" data-q="${escapeHtml(h.query)}">
        <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.82rem;">${escapeHtml(h.query)}</div>
        <div style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(h.mode)} · ${h.count} · ${h.latencyMs}ms</div>
      </button>
    `).join("");

    historyEl.querySelectorAll(".memory-history-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.getAttribute("data-q") || "";
        input.value = q;
        executeSearch(q);
      });
    });
  }

  /** @param {string} q */
  async function executeSearch(q) {
    const query = q.trim();
    if (!query) return;

    submitBtn.disabled = true;
    submitBtn.textContent = t(locale, "memory_search.searching");
    resultsEl.innerHTML = `<div class="memory-empty-state">${t(locale, "memory_search.searching")}</div>`;

    try {
      const resp = await MemoryApi.search({
        query,
        mode,
        datasetId: datasetId || undefined,
        limit: 12
      });
      const items = resp?.results || [];
      const graphNodes = resp?.graphNodes || [];
      const latencyMs = Number(resp?.latencyMs ?? 0);

      history.unshift({ query, mode, count: items.length, latencyMs });
      if (history.length > 10) history.pop();
      renderHistory();

      if (items.length === 0 && graphNodes.length === 0) {
        resultsEl.innerHTML = `<div class="memory-empty-state">${t(locale, "memory_search.no_results")}</div>`;
        return;
      }

      resultsEl.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:0.85rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
            <div style="font-weight:700;font-size:0.95rem;">${t(locale, "memory_search.results_title")} (${items.length})</div>
            <div style="display:flex;gap:0.4rem;align-items:center;">
              <span class="memory-chip">${escapeHtml(resp?.engine || mode)}</span>
              <span class="memory-chip">${latencyMs} ms</span>
            </div>
          </div>

          ${graphNodes.length > 0 ? `
            <div class="memory-subcard">
              <div style="font-size:0.8rem;font-weight:600;color:var(--text-muted);margin-bottom:0.45rem;">Graph Entities (${graphNodes.length})</div>
              <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
                ${graphNodes.map((/** @type {any} */ gn) => `
                  <a href="/memory/graph${datasetId ? `?datasetId=${encodeURIComponent(datasetId)}` : ""}" class="memory-chip" style="text-decoration:none;">
                    ${escapeHtml(gn.label || gn.id)} · <span style="opacity:0.75;">${escapeHtml(gn.entityType || "Entity")}</span>
                  </a>
                `).join("")}
              </div>
            </div>
          ` : ""}

          ${items.map((/** @type {any} */ item) => `
            <article class="memory-result-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">
                <div>
                  <strong style="font-size:0.94rem;">${escapeHtml(item.title || "Document")}</strong>
                  <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">
                    ${escapeHtml(item.datasetName || "")} · ${escapeHtml(item.sourceRef || "")} · #${Number(item.ordinal ?? 0)}
                  </div>
                </div>
                <div style="display:flex;gap:0.4rem;align-items:center;">
                  <span class="memory-badge cyan">${escapeHtml(item.source || mode)}</span>
                  <span class="memory-badge green">${t(locale, "memory_search.score_label")}: ${Number(item.score ?? 0).toFixed(2)}</span>
                </div>
              </div>
              <p style="font-size:0.86rem;color:var(--text-secondary);line-height:1.55;margin-top:0.65rem;white-space:pre-wrap;">${escapeHtml(item.snippet || "")}</p>
              ${Array.isArray(item.citations) && item.citations.length > 0 ? `
                <div style="display:flex;flex-wrap:wrap;gap:0.35rem;margin-top:0.6rem;">
                  ${item.citations.map((/** @type {any} */ c) => `
                    <a href="/memory/graph?datasetId=${encodeURIComponent(item.datasetId || "")}" class="memory-chip" style="text-decoration:none;">
                      🔗 ${escapeHtml(c.label)} (${escapeHtml(c.entityType)})
                    </a>
                  `).join("")}
                </div>
              ` : ""}
            </article>
          `).join("")}
        </div>
      `;
    } catch {
      resultsEl.innerHTML = `<div style="color:var(--status-error);padding:2rem;text-align:center;">${t(locale, "common.load_error")}</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = t(locale, "memory_search.submit_btn");
    }
  }

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    executeSearch(input.value);
  });
}
