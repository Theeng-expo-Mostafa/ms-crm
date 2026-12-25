// src/web/modules/memory-overview.js
// Live Memory & Knowledge Overview (/memory/overview)
// 4 real PostgreSQL-backed widgets (Live mini-graph preview, Estimated savings, Memory coverage, Recent pipeline runs)

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";
import { MemoryMindmapCanvas } from "./memory-canvas.js";

/**
 * Renders the Memory Overview view and returns a cleanup callback.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 * @returns {Promise<() => void>}
 */
export async function renderMemoryOverviewView(container, locale) {
  /** @type {MemoryMindmapCanvas | null} */
  let miniCanvas = null;

  container.innerHTML = `
    <div class="memory-page-stack">
      <div class="memory-page-header">
        <div>
          <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_overview.title")}</h3>
          <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0.2rem;">${t(locale, "memory_overview.subtitle")}</p>
        </div>
        <button type="button" id="btn-refresh-memory-overview" class="memory-btn-secondary">
          🔄 ${t(locale, "common.refresh")}
        </button>
      </div>

      <!-- Quick Connect Banner (PG-backed, zero cloud upsells) -->
      <div class="glass-panel memory-banner">
        <div>
          <div style="font-weight:700;font-size:0.95rem;">${t(locale, "memory_overview.quick_connect_title")}</div>
          <div style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">${t(locale, "memory_overview.quick_connect_desc")}</div>
        </div>
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
          <a href="/memory/datasets" class="memory-btn-secondary" style="text-decoration:none;">${t(locale, "memory_overview.manage_datasets")}</a>
          <a href="/memory/integrations" class="memory-btn-accent" style="text-decoration:none;">${t(locale, "memory_overview.manage_keys")}</a>
        </div>
      </div>

      <!-- KPI Strip -->
      <div class="memory-kpi-grid">
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_overview.datasets_count")}</div>
          <div id="ov-kpi-datasets" class="memory-kpi-value" style="color:var(--accent-purple);">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_overview.documents_count")}</div>
          <div id="ov-kpi-docs" class="memory-kpi-value" style="color:var(--status-online);">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_overview.entities_count")}</div>
          <div id="ov-kpi-nodes" class="memory-kpi-value" style="color:#43D9E8;">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_overview.edges_count")}</div>
          <div id="ov-kpi-edges" class="memory-kpi-value" style="color:var(--highlight-amber);">—</div>
        </div>
      </div>

      <!-- 4 Core PostgreSQL Widgets -->
      <div class="memory-overview-grid">
        <!-- Widget 1: Live Mini-Graph Preview Canvas -->
        <section class="glass-panel memory-widget memory-widget-wide">
          <div class="memory-widget-header">
            <h4 style="font-size:1rem;font-weight:700;">${t(locale, "memory_overview.preview_title")}</h4>
            <a href="/memory/graph" class="memory-btn-accent" style="text-decoration:none;font-size:0.82rem;">
              ${t(locale, "memory_overview.open_mindmap")} →
            </a>
          </div>
          <div id="ov-mini-graph-wrap" class="memory-mini-graph-wrap">
            <canvas id="ov-mini-graph-canvas"></canvas>
            <div id="ov-mini-graph-empty" class="memory-canvas-empty" style="display:none;">
              <p>${t(locale, "memory_overview.empty_graph_hint")}</p>
            </div>
          </div>
        </section>

        <!-- Widget 2: Estimated Token & Cost Savings -->
        <section class="glass-panel memory-widget">
          <div class="memory-widget-header">
            <h4 style="font-size:1rem;font-weight:700;">${t(locale, "memory_overview.savings_title")}</h4>
            <span class="memory-badge amber">${t(locale, "memory_overview.estimated_badge")}</span>
          </div>
          <div class="memory-stat-rows">
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.estimated_tokens_saved")}</span>
              <strong id="ov-saved-tokens" style="color:var(--status-online);">—</strong>
            </div>
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.estimated_cost_saved")}</span>
              <strong id="ov-saved-cost" style="color:#43D9E8;">—</strong>
            </div>
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.total_tokens_used")}</span>
              <strong id="ov-total-tokens">—</strong>
            </div>
          </div>
          <p style="font-size:0.76rem;color:var(--text-muted);margin-top:0.85rem;line-height:1.5;">
            ${t(locale, "memory_overview.savings_disclaimer")}
          </p>
        </section>

        <!-- Widget 3: Memory Coverage -->
        <section class="glass-panel memory-widget">
          <div class="memory-widget-header">
            <h4 style="font-size:1rem;font-weight:700;">${t(locale, "memory_overview.coverage_title")}</h4>
            <strong id="ov-coverage-pct" style="color:var(--accent-purple);font-size:1.1rem;">—</strong>
          </div>
          <div class="memory-progress-track">
            <div id="ov-coverage-bar" class="memory-progress-fill" style="width:0%;"></div>
          </div>
          <div class="memory-stat-rows" style="margin-top:0.85rem;">
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.chunks_indexed")}</span>
              <strong id="ov-chunks-indexed" style="color:var(--status-online);">—</strong>
            </div>
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.chunks_total")}</span>
              <strong id="ov-chunks-total">—</strong>
            </div>
            <div class="memory-stat-row">
              <span>${t(locale, "memory_overview.unindexed_chunks")}</span>
              <strong id="ov-chunks-pending" style="color:var(--highlight-amber);">—</strong>
            </div>
          </div>
        </section>

        <!-- Widget 4: Recent cognify/memify Pipeline Runs -->
        <section class="glass-panel memory-widget memory-widget-wide">
          <div class="memory-widget-header">
            <h4 style="font-size:1rem;font-weight:700;">${t(locale, "memory_overview.pipeline_title")}</h4>
          </div>
          <div style="overflow-x:auto;">
            <table class="memory-table">
              <thead>
                <tr>
                  <th>${t(locale, "memory_overview.pipeline_kind")}</th>
                  <th>${t(locale, "memory_overview.pipeline_dataset")}</th>
                  <th>${t(locale, "memory_overview.pipeline_status")}</th>
                  <th>${t(locale, "memory_overview.pipeline_items")}</th>
                  <th>${t(locale, "memory_overview.pipeline_time")}</th>
                </tr>
              </thead>
              <tbody id="ov-pipeline-tbody">
                <tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:1.5rem;">${t(locale, "common.loading")}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `;

  const miniWrap = /** @type {HTMLElement} */ (document.getElementById("ov-mini-graph-wrap"));
  const miniCanvasEl = /** @type {HTMLCanvasElement} */ (document.getElementById("ov-mini-graph-canvas"));
  const miniEmptyEl = /** @type {HTMLElement} */ (document.getElementById("ov-mini-graph-empty"));

  miniCanvas = new MemoryMindmapCanvas({
    container: miniWrap,
    canvas: miniCanvasEl,
    showMinimap: false,
    onSelectEntity: () => {
      window.location.href = "/memory/graph";
    }
  });

  async function loadOverview() {
    try {
      const [overview, graphResp] = await Promise.all([
        MemoryApi.getOverview(),
        MemoryApi.getGraph({ maxNodes: 80, mode: "players" }).catch(() => ({ nodes: [], links: [], colorMaps: {} }))
      ]);

      const counts = overview?.counts || {};
      const coverage = overview?.coverage || {};
      const savings = overview?.estimatedSavings || {};
      const runs = overview?.recentRuns || [];

      const setTxt = (/** @type {string} */ id, /** @type {string} */ val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };

      setTxt("ov-kpi-datasets", String(counts.datasets ?? 0));
      setTxt("ov-kpi-docs", String(counts.documents ?? 0));
      setTxt("ov-kpi-nodes", String(counts.nodes ?? 0));
      setTxt("ov-kpi-edges", String(counts.edges ?? 0));

      const totalTokens = Number(counts.totalTokensIn ?? 0) + Number(counts.totalTokensOut ?? 0);
      setTxt("ov-saved-tokens", Number(savings.savedTokens ?? 0).toLocaleString());
      setTxt("ov-saved-cost", `$${Number(savings.estimatedCostSavedUsd ?? 0).toFixed(4)}`);
      setTxt("ov-total-tokens", totalTokens.toLocaleString());

      const indexed = Number(coverage.indexedChunks ?? counts.indexedChunks ?? 0);
      const totalChunks = Number(coverage.totalChunks ?? counts.chunks ?? 0);
      const pending = Math.max(0, totalChunks - indexed);
      const pct = Number(coverage.percent ?? (totalChunks > 0 ? (indexed / totalChunks) * 100 : 0));

      setTxt("ov-coverage-pct", `${pct.toFixed(1)}%`);
      setTxt("ov-chunks-indexed", String(indexed));
      setTxt("ov-chunks-total", String(totalChunks));
      setTxt("ov-chunks-pending", String(pending));
      const bar = document.getElementById("ov-coverage-bar");
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;

      const nodes = (graphResp?.nodes || []).map((/** @type {any} */ n) => ({
        id: n.id,
        name: n.label || n.id,
        entityType: n.entityType || "Entity",
        sets: [n.datasetName || n.datasetId || "default"],
        sourceName: n.datasetName || "default",
        importance: Number(n.importance ?? (n.degree || 1)),
        shape: n.shape
      }));
      const links = (graphResp?.links || []).map((/** @type {any} */ l) => ({
        sourceId: l.source,
        targetId: l.target,
        relation: l.relationType || "related_to",
        weight: Number(l.weight ?? 0.5)
      }));

      miniCanvas?.setGraphData({
        entities: nodes,
        links,
        typeColors: graphResp?.colorMaps?.byType || {},
        fit: true
      });
      miniEmptyEl.style.display = nodes.length === 0 ? "flex" : "none";

      const tbody = document.getElementById("ov-pipeline-tbody");
      if (tbody) {
        if (!runs.length) {
          tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:1.5rem;">${t(locale, "memory_overview.no_pipeline_runs")}</td></tr>`;
        } else {
          tbody.innerHTML = runs.map((/** @type {any} */ r) => {
            const st = String(r.status || "completed");
            const badgeClass = st === "completed" ? "green" : st === "failed" ? "red" : "amber";
            return `
              <tr>
                <td><span class="memory-chip">${escapeHtml(r.pipelineType || "cognify")}</span></td>
                <td>${escapeHtml(r.datasetName || r.datasetId || "—")}</td>
                <td><span class="memory-badge ${badgeClass}">${escapeHtml(st)}</span></td>
                <td>${Number(r.chunksProcessed ?? 0)} ch / ${Number(r.nodesCreated ?? 0)} n / ${Number(r.edgesCreated ?? 0)} e</td>
                <td style="color:var(--text-muted);font-size:0.8rem;">${escapeHtml(r.createdAt ? new Date(r.createdAt).toLocaleString() : "—")}</td>
              </tr>
            `;
          }).join("");
        }
      }
    } catch {
      const tbody = document.getElementById("ov-pipeline-tbody");
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--status-error);padding:1.5rem;">${t(locale, "common.load_error")}</td></tr>`;
      }
    }
  }

  document.getElementById("btn-refresh-memory-overview")?.addEventListener("click", loadOverview);
  await loadOverview();

  return () => {
    miniCanvas?.destroy();
    miniCanvas = null;
  };
}
