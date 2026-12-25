// src/web/modules/memory-graph.js
// Mindmap Knowledge Graph View (/memory/graph)
// Pure Vanilla HTML5 Canvas 2D Mindmap + HUD overlays (sources/types rail, search/ask, mode dock, legend, inspector, shortest path, impact)

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";
import { MemoryMindmapCanvas } from "./memory-canvas.js";

/**
 * Renders the Memory Mindmap view and returns a cleanup callback.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 * @returns {Promise<() => void>}
 */
export async function renderMemoryGraphView(container, locale) {
  const urlParams = new URLSearchParams(window.location.search);
  let activeDatasetId = urlParams.get("datasetId") || "";
  /** @type {'business' | 'players' | 'connections' | 'records'} */
  let activeMode = "business";
  /** @type {'sources' | 'types'} */
  let activeTab = "sources";
  /** @type {'type' | 'source'} */
  let colorMode = "source";
  /** @type {Set<string>} */
  const focusSets = new Set();
  /** @type {Set<string>} */
  const focusTypes = new Set();

  /** @type {any[]} */
  let datasets = [];
  /** @type {any[]} */
  let rawNodes = [];
  /** @type {any[]} */
  let rawLinks = [];
  /** @type {Record<string, any>} */
  let rawNodeById = {};
  /** @type {string | null} */
  let selectedId = null;
  /** @type {Record<string, HTMLElement | null>} */
  let sourceCardMap = {};
  /** @type {any} */
  let activePathData = null;
  /** @type {any} */
  let activeImpactData = null;

  container.innerHTML = `
    <div class="memory-canvas-shell" id="memory-graph-shell">
      <div class="memory-canvas-stage" id="memory-canvas-stage">
        <canvas id="memory-mindmap-canvas"></canvas>
        <div id="memory-graph-empty" class="memory-canvas-empty" style="display:none;">
          <div style="font-size:2rem;margin-bottom:0.5rem;">🧠</div>
          <p>${t(locale, "memory_graph.empty_graph")}</p>
        </div>
        <div id="memory-graph-tooltip" class="memory-graph-tooltip" style="display:none;"></div>
      </div>

      <!-- Top-left: Dataset selector + sources | types rail -->
      <aside class="memory-hud-top-left">
        <div class="memory-hud-card">
          <label class="memory-hud-label" for="graph-dataset-select">${t(locale, "memory_graph.dataset_label")}</label>
          <select id="graph-dataset-select" class="memory-select">
            <option value="">${t(locale, "memory_graph.all_datasets")}</option>
          </select>

          <div class="memory-tabs" role="tablist" style="margin-top:0.65rem;">
            <button type="button" class="memory-tab active" data-tab="sources">${t(locale, "memory_graph.tab_sources")}</button>
            <button type="button" class="memory-tab" data-tab="types">${t(locale, "memory_graph.tab_types")}</button>
          </div>

          <div id="graph-rail-list" class="memory-rail-list"></div>
        </div>
      </aside>

      <!-- Top-center: Search / Ask bar -->
      <form id="graph-ask-form" class="memory-hud-top-center">
        <input id="graph-ask-input" type="text" class="memory-ask-input" placeholder="${t(locale, "memory_graph.search_placeholder")}" />
        <button type="submit" class="memory-btn-accent">${t(locale, "memory_graph.ask_btn")}</button>
      </form>

      <!-- Top-right (inline-end): Floating Inspector Drawer -->
      <aside id="graph-inspector" class="memory-inspector" style="display:none;">
        <div class="memory-inspector-header">
          <h4 id="inspector-node-title" style="font-size:0.95rem;font-weight:700;">${t(locale, "memory_graph.inspector_title")}</h4>
          <button type="button" id="btn-close-inspector" class="memory-icon-btn" aria-label="${t(locale, "common.close")}">✕</button>
        </div>
        <div id="inspector-body" class="memory-inspector-body"></div>
      </aside>

      <!-- Bottom-left: Color by + Legend -->
      <div class="memory-hud-bottom-left">
        <div class="memory-hud-pill-row">
          <span style="font-size:0.75rem;color:var(--text-muted);">${t(locale, "memory_graph.color_by")}</span>
          <div class="memory-seg-toggle">
            <button type="button" class="memory-seg-btn" data-color="type">${t(locale, "memory_graph.color_type")}</button>
            <button type="button" class="memory-seg-btn active" data-color="source">${t(locale, "memory_graph.color_source")}</button>
          </div>
          <button type="button" id="btn-graph-legend" class="memory-btn-ghost">${t(locale, "memory_graph.legend_btn")}</button>
        </div>
        <div id="graph-legend-popover" class="memory-legend-popover" style="display:none;">
          <div style="font-weight:700;margin-bottom:0.45rem;font-size:0.85rem;">${t(locale, "memory_graph.legend_title")}</div>
          <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:0.25rem;">${t(locale, "memory_graph.legend_shapes")}</div>
          <ul class="memory-legend-list">
            <li><span class="legend-dot circle"></span>${t(locale, "memory_graph.legend_circle")}</li>
            <li><span class="legend-dot rect"></span>${t(locale, "memory_graph.legend_rect")}</li>
            <li><span class="legend-dot square"></span>${t(locale, "memory_graph.legend_square")}</li>
            <li><span class="legend-dot diamond"></span>${t(locale, "memory_graph.legend_diamond")}</li>
          </ul>
          <div style="font-size:0.72rem;color:var(--text-muted);margin:0.45rem 0 0.25rem;">${t(locale, "memory_graph.legend_rings")}</div>
          <ul class="memory-legend-list">
            <li><span class="legend-ring amber"></span>${t(locale, "memory_graph.legend_ring_amber")}</li>
            <li><span class="legend-ring green"></span>${t(locale, "memory_graph.legend_ring_green")}</li>
            <li><span class="legend-ring bone"></span>${t(locale, "memory_graph.legend_ring_bone")}</li>
            <li><span class="legend-ring cyan"></span>${t(locale, "memory_graph.legend_ring_cyan")}</li>
            <li><span class="legend-ring orphan"></span>${t(locale, "memory_graph.legend_ring_orphan")}</li>
          </ul>
        </div>
      </div>

      <!-- Bottom-center: Narration + Altimeter mode dock -->
      <div class="memory-hud-bottom-center">
        <div id="graph-narration-line" class="memory-narration-line"></div>
        <div class="memory-mode-dock">
          <button type="button" class="memory-dock-btn active" data-mode="business" data-level="0">${t(locale, "memory_graph.mode_business")}</button>
          <button type="button" class="memory-dock-btn" data-mode="players" data-level="1">${t(locale, "memory_graph.mode_players")}</button>
          <button type="button" class="memory-dock-btn" data-mode="connections" data-level="2">${t(locale, "memory_graph.mode_connections")}</button>
          <button type="button" class="memory-dock-btn" data-mode="records" data-level="3">${t(locale, "memory_graph.mode_records")}</button>
          <span class="memory-live-chip"><span class="live-dot"></span> ${t(locale, "memory_graph.live_badge")}</span>
          <button type="button" id="btn-graph-fit" class="memory-dock-btn">${t(locale, "memory_graph.fit_btn")}</button>
        </div>
      </div>
    </div>
  `;

  const stage = /** @type {HTMLElement} */ (document.getElementById("memory-canvas-stage"));
  const canvasEl = /** @type {HTMLCanvasElement} */ (document.getElementById("memory-mindmap-canvas"));
  const tooltipEl = /** @type {HTMLElement} */ (document.getElementById("memory-graph-tooltip"));
  const emptyEl = /** @type {HTMLElement} */ (document.getElementById("memory-graph-empty"));
  const datasetSelect = /** @type {HTMLSelectElement} */ (document.getElementById("graph-dataset-select"));
  const railList = /** @type {HTMLElement} */ (document.getElementById("graph-rail-list"));
  const inspectorEl = /** @type {HTMLElement} */ (document.getElementById("graph-inspector"));
  const inspectorTitle = /** @type {HTMLElement} */ (document.getElementById("inspector-node-title"));
  const inspectorBody = /** @type {HTMLElement} */ (document.getElementById("inspector-body"));
  const narrationEl = /** @type {HTMLElement} */ (document.getElementById("graph-narration-line"));
  const legendBtn = /** @type {HTMLElement} */ (document.getElementById("btn-graph-legend"));
  const legendPopover = /** @type {HTMLElement} */ (document.getElementById("graph-legend-popover"));

  const mindmap = new MemoryMindmapCanvas({
    container: stage,
    canvas: canvasEl,
    getSourceCards: () => sourceCardMap,
    onSelectEntity: async (entity, shiftKey) => {
      if (shiftKey && selectedId && selectedId !== entity.id) {
        await runShortestPath(selectedId, entity.id);
        return;
      }
      selectedId = entity.id;
      activePathData = null;
      activeImpactData = null;
      mindmap.setSelectedId(entity.id);
      mindmap.clearHighlights();
      renderInspector();
    },
    onBackgroundClick: () => {
      selectedId = null;
      activePathData = null;
      activeImpactData = null;
      mindmap.setSelectedId(null);
      mindmap.clearHighlights();
      inspectorEl.style.display = "none";
    },
    onHover: (hit, sx, sy) => {
      if (!hit) {
        tooltipEl.style.display = "none";
        return;
      }
      const label = hit.kind === "entity" ? hit.node.name : hit.node.name;
      const sub = hit.kind === "entity"
        ? `${hit.node.entityType || "entity"} · ${hit.node.sourceName || ""}`
        : `${hit.node.members?.length || 0}`;
      tooltipEl.innerHTML = `<div style="font-weight:700;">${escapeHtml(label)}</div><div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(sub)}</div>`;
      tooltipEl.style.display = "block";
      tooltipEl.style.left = `${Math.min(stage.clientWidth - 200, Math.max(8, sx + 14))}px`;
      tooltipEl.style.top = `${Math.min(stage.clientHeight - 70, Math.max(8, sy + 14))}px`;
    },
    onLevelChange: (level, plumbing) => {
      const targetMode = plumbing ? "records" : level === 0 ? "business" : level === 1 ? "players" : "connections";
      container.querySelectorAll(".memory-dock-btn[data-mode]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-mode") === targetMode);
      });
    }
  });

  async function loadGraph() {
    try {
      const [dsResp, graphResp] = await Promise.all([
        datasets.length ? Promise.resolve({ items: datasets }) : MemoryApi.listDatasets(),
        MemoryApi.getGraph({
          datasetId: activeDatasetId || undefined,
          maxNodes: 1000,
          mode: activeMode
        })
      ]);

      datasets = dsResp?.items || [];
      if (datasetSelect.options.length <= 1 && datasets.length > 0) {
        for (const ds of datasets) {
          const opt = document.createElement("option");
          opt.value = ds.id;
          opt.textContent = ds.name;
          datasetSelect.appendChild(opt);
        }
        datasetSelect.value = activeDatasetId;
      }

      rawNodes = graphResp?.nodes || [];
      rawLinks = graphResp?.links || [];
      rawNodeById = {};
      for (const n of rawNodes) rawNodeById[n.id] = n;

      const entities = [];
      const plumbingNodes = [];
      /** @type {Record<string, string>} */
      const plumbingEntityId = {};

      for (const n of rawNodes) {
        const src = n.datasetName || n.datasetId || "default";
        const mapped = {
          id: n.id,
          name: n.label || n.id,
          entityType: n.entityType || "Entity",
          stage: n.nodeKind === "chunk" || n.nodeKind === "summary" || n.nodeKind === "context" ? "plumbing" : "entity",
          sets: [src],
          sourceName: src,
          importance: Number(n.importance ?? (n.degree || 1)),
          shape: n.shape,
          labelPriority: Number(n.degree || 0) >= 2,
          raw: n
        };
        if (mapped.stage === "plumbing" && activeMode === "records") {
          plumbingNodes.push(mapped);
          if (n.sourceChunkId) plumbingEntityId[n.id] = n.sourceChunkId;
        } else {
          entities.push(mapped);
        }
      }

      const links = rawLinks.map((l) => ({
        sourceId: l.source,
        targetId: l.target,
        relation: l.relationType || "related_to",
        weight: Number(l.weight ?? 0.5),
        explanation: l.explanation || ""
      }));

      /** @type {Record<string, string>} */
      const sourceColors = {};
      /** @type {Record<string, string>} */
      const bySource = graphResp?.colorMaps?.bySource || {};
      for (const n of rawNodes) {
        const src = n.datasetName || n.datasetId || "default";
        if (bySource[n.datasetId]) sourceColors[src] = bySource[n.datasetId];
      }

      mindmap.setGraphData({
        entities,
        links,
        plumbingNodes,
        plumbingEntityId,
        sourceColors,
        typeColors: graphResp?.colorMaps?.byType || {},
        fit: true
      });

      emptyEl.style.display = entities.length === 0 && plumbingNodes.length === 0 ? "flex" : "none";
      renderRail();
      updateNarration();
    } catch {
      emptyEl.style.display = "flex";
    }
  }

  function updateNarration() {
    const types = new Set(rawNodes.map((n) => n.entityType || "Entity")).size;
    const sources = new Set(rawNodes.map((n) => n.datasetName || n.datasetId || "default")).size;
    narrationEl.textContent = t(locale, "memory_graph.narration_summary", {
      types: String(types),
      sources: String(sources),
      entities: String(rawNodes.length)
    });
  }

  function renderRail() {
    sourceCardMap = {};
    if (activeTab === "sources") {
      /** @type {Record<string, { count: number, color: string }>} */
      const bySrc = {};
      for (const n of rawNodes) {
        const src = n.datasetName || n.datasetId || "default";
        if (!bySrc[src]) bySrc[src] = { count: 0, color: n.color || "#43D9E8" };
        bySrc[src].count += 1;
      }
      const entries = Object.entries(bySrc);
      railList.innerHTML = entries.map(([name, info]) => {
        const active = focusSets.has(name);
        return `
          <button type="button" class="memory-rail-card ${active ? "active" : ""}" data-source="${escapeHtml(name)}">
            <span class="memory-rail-swatch" style="background:${escapeHtml(info.color)};"></span>
            <span style="flex:1;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
            <span class="memory-rail-count">${info.count}</span>
          </button>
        `;
      }).join("");

      railList.querySelectorAll(".memory-rail-card").forEach((el) => {
        const name = el.getAttribute("data-source") || "";
        sourceCardMap[name] = /** @type {HTMLElement} */ (el);
        el.addEventListener("click", () => {
          if (focusSets.has(name)) focusSets.delete(name);
          else focusSets.add(name);
          mindmap.setFocusSets(focusSets.size ? focusSets : null);
          renderRail();
        });
      });
    } else {
      /** @type {Record<string, number>} */
      const byType = {};
      for (const n of rawNodes) {
        const tp = n.entityType || "Entity";
        byType[tp] = (byType[tp] || 0) + 1;
      }
      railList.innerHTML = Object.entries(byType)
        .sort((a, b) => b[1] - a[1])
        .map(([tp, count]) => {
          const active = focusTypes.has(tp);
          return `
            <button type="button" class="memory-rail-card ${active ? "active" : ""}" data-type="${escapeHtml(tp)}">
              <span style="flex:1;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(tp)}</span>
              <span class="memory-rail-count">${count}</span>
            </button>
          `;
        }).join("");

      railList.querySelectorAll(".memory-rail-card").forEach((el) => {
        const tp = el.getAttribute("data-type") || "";
        el.addEventListener("click", () => {
          if (focusTypes.has(tp)) focusTypes.delete(tp);
          else focusTypes.add(tp);
          mindmap.setFocusTypes(focusTypes.size ? focusTypes : null);
          renderRail();
        });
      });
    }
  }

  /**
   * @param {string} fromId
   * @param {string} toId
   */
  async function runShortestPath(fromId, toId) {
    try {
      const dsId = rawNodeById[fromId]?.datasetId || activeDatasetId || undefined;
      const res = await MemoryApi.tracePath({ datasetId: dsId, fromId, toId, maxHops: 4 });
      activePathData = res;
      if (res?.found && Array.isArray(res.nodeIds)) {
        const edgePairs = (res.edges || []).map((/** @type {any} */ e) => ({
          fromId: e.source,
          toId: e.target
        }));
        mindmap.setHighlightedPath(res.nodeIds, edgePairs);
      } else {
        mindmap.setHighlightedPath([], []);
      }
      renderInspector();
    } catch {
      activePathData = { found: false };
      renderInspector();
    }
  }

  /** @param {string} nodeId */
  async function runImpactAnalysis(nodeId) {
    try {
      const res = await MemoryApi.getImpact(nodeId, 3);
      activeImpactData = res;
      const ids = (res?.nodes || []).map((/** @type {any} */ n) => n.id);
      const edges = (res?.edges || []).map((/** @type {any} */ e) => ({
        fromId: e.source,
        toId: e.target
      }));
      mindmap.setHighlightedPath([nodeId, ...ids], edges);
      renderInspector();
    } catch {
      activeImpactData = { affectedCount: 0, nodes: [] };
      renderInspector();
    }
  }

  function renderInspector() {
    if (!selectedId || !rawNodeById[selectedId]) {
      inspectorEl.style.display = "none";
      return;
    }
    const node = rawNodeById[selectedId];
    inspectorEl.style.display = "flex";
    inspectorTitle.textContent = node.label || node.id;

    const neighbors = rawLinks
      .filter((l) => l.source === node.id || l.target === node.id)
      .map((l) => {
        const otherId = l.source === node.id ? l.target : l.source;
        const other = rawNodeById[otherId];
        return {
          id: otherId,
          label: other?.label || otherId,
          relation: l.relationType || "related_to"
        };
      });

    inspectorBody.innerHTML = `
      <div class="memory-meta-grid">
        <div><span>${t(locale, "memory_graph.inspector_type")}</span><strong>${escapeHtml(node.entityType || "Entity")}</strong></div>
        <div><span>${t(locale, "memory_graph.inspector_source")}</span><strong>${escapeHtml(node.datasetName || "—")}</strong></div>
        <div><span>${t(locale, "memory_graph.inspector_importance")}</span><strong>${Number(node.importance ?? 0).toFixed(2)}</strong></div>
      </div>

      <div class="memory-shift-hint">${t(locale, "memory_graph.inspector_shift_hint")}</div>

      <div style="display:flex;flex-direction:column;gap:0.45rem;">
        <button type="button" id="btn-node-impact" class="memory-btn-secondary" style="width:100%;">
          ${t(locale, "memory_graph.inspector_impact_btn")}
        </button>
        ${(activePathData || activeImpactData) ? `
          <button type="button" id="btn-clear-trace" class="memory-btn-ghost" style="width:100%;">
            ${t(locale, "memory_graph.inspector_clear_trace")}
          </button>
        ` : ""}
      </div>

      ${activePathData ? `
        <div class="memory-inspector-box">
          <div style="font-weight:600;margin-bottom:0.35rem;color:#56DB7D;">${t(locale, "memory_graph.inspector_path_title")}</div>
          ${activePathData.found ? `
            <div style="font-size:0.8rem;display:flex;flex-wrap:wrap;gap:0.3rem;align-items:center;">
              ${(activePathData.nodes || []).map((/** @type {any} */ pn) => `<span class="memory-chip">${escapeHtml(pn.label || pn.id)}</span>`).join("<span>→</span>")}
            </div>
          ` : `<div style="font-size:0.8rem;color:var(--text-muted);">${t(locale, "memory_graph.inspector_path_none")}</div>`}
        </div>
      ` : ""}

      ${activeImpactData ? `
        <div class="memory-inspector-box">
          <div style="font-weight:600;margin-bottom:0.35rem;color:var(--highlight-amber);">
            ${t(locale, "memory_graph.inspector_impact_title")} (${activeImpactData.affectedCount ?? (activeImpactData.nodes?.length || 0)} ${t(locale, "memory_graph.inspector_impact_count")})
          </div>
          <div style="display:flex;flex-direction:column;gap:0.25rem;max-height:130px;overflow-y:auto;">
            ${(activeImpactData.nodes || []).map((/** @type {any} */ imp) => `
              <button type="button" class="memory-neighbor-btn" data-jump-id="${escapeHtml(imp.id)}">
                <span>${escapeHtml(imp.label || imp.id)}</span>
                <span style="font-size:0.7rem;color:var(--text-muted);">d=${imp.depth ?? 1}</span>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div>
        <div style="font-size:0.8rem;font-weight:600;margin-bottom:0.4rem;color:var(--text-secondary);">
          ${t(locale, "memory_graph.inspector_neighbors")} (${neighbors.length})
        </div>
        ${neighbors.length === 0
          ? `<div style="font-size:0.8rem;color:var(--text-muted);">${t(locale, "memory_graph.inspector_no_neighbors")}</div>`
          : `<div style="display:flex;flex-direction:column;gap:0.3rem;max-height:170px;overflow-y:auto;">
              ${neighbors.map((nb) => `
                <button type="button" class="memory-neighbor-btn" data-jump-id="${escapeHtml(nb.id)}">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(nb.label)}</span>
                  <span style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(nb.relation)}</span>
                </button>
              `).join("")}
            </div>`}
      </div>
    `;

    document.getElementById("btn-node-impact")?.addEventListener("click", () => runImpactAnalysis(node.id));
    document.getElementById("btn-clear-trace")?.addEventListener("click", () => {
      activePathData = null;
      activeImpactData = null;
      mindmap.clearHighlights();
      renderInspector();
    });
    inspectorBody.querySelectorAll("[data-jump-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const jid = btn.getAttribute("data-jump-id");
        if (!jid || !rawNodeById[jid]) return;
        selectedId = jid;
        mindmap.setSelectedId(jid);
        const canvasNode = mindmap.byId[jid];
        if (canvasNode && canvasNode.x != null && canvasNode.y != null) {
          mindmap.centerOnWorld(canvasNode.x, canvasNode.y);
        }
        renderInspector();
      });
    });
  }

  // Event bindings
  datasetSelect.addEventListener("change", () => {
    activeDatasetId = datasetSelect.value;
    selectedId = null;
    inspectorEl.style.display = "none";
    loadGraph();
  });

  container.querySelectorAll(".memory-tab[data-tab]").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const next = tabBtn.getAttribute("data-tab") === "types" ? "types" : "sources";
      activeTab = next;
      container.querySelectorAll(".memory-tab[data-tab]").forEach((b) => b.classList.toggle("active", b === tabBtn));
      renderRail();
    });
  });

  container.querySelectorAll(".memory-seg-btn[data-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      colorMode = btn.getAttribute("data-color") === "type" ? "type" : "source";
      mindmap.setColorMode(colorMode);
      container.querySelectorAll(".memory-seg-btn[data-color]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  container.querySelectorAll(".memory-dock-btn[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = /** @type {'business' | 'players' | 'connections' | 'records'} */ (btn.getAttribute("data-mode") || "business");
      const level = Number(btn.getAttribute("data-level") || 0);
      const prevMode = activeMode;
      activeMode = mode;
      container.querySelectorAll(".memory-dock-btn[data-mode]").forEach((b) => b.classList.toggle("active", b === btn));
      if (mode === "records" || prevMode === "records") {
        loadGraph().then(() => mindmap.goToAltimeterLevel(level));
      } else {
        mindmap.goToAltimeterLevel(level);
      }
    });
  });

  document.getElementById("btn-graph-fit")?.addEventListener("click", () => mindmap.fitToEntities(true));
  document.getElementById("btn-close-inspector")?.addEventListener("click", () => {
    selectedId = null;
    mindmap.setSelectedId(null);
    mindmap.clearHighlights();
    inspectorEl.style.display = "none";
  });

  legendBtn.addEventListener("click", () => {
    legendPopover.style.display = legendPopover.style.display === "none" ? "block" : "none";
  });

  const askForm = /** @type {HTMLFormElement} */ (document.getElementById("graph-ask-form"));
  const askInput = /** @type {HTMLInputElement} */ (document.getElementById("graph-ask-input"));
  askForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = askInput.value.trim();
    if (!q) return;
    try {
      const res = await MemoryApi.search({
        query: q,
        mode: "hybrid",
        datasetId: activeDatasetId || undefined,
        limit: 12
      });
      /** @type {Set<string>} */
      const hitIds = new Set();
      for (const n of res?.graphNodes || []) hitIds.add(n.id);
      for (const r of res?.results || []) {
        for (const c of r.citations || []) hitIds.add(c.nodeId);
      }
      if (hitIds.size === 0) {
        const lower = q.toLowerCase();
        for (const n of rawNodes) {
          if ((n.label || "").toLowerCase().includes(lower)) hitIds.add(n.id);
        }
      }
      mindmap.triggerSpotlight(Array.from(hitIds), "answer", 9000);
    } catch {
      const lower = q.toLowerCase();
      const matched = rawNodes.filter((n) => (n.label || "").toLowerCase().includes(lower)).map((n) => n.id);
      mindmap.triggerSpotlight(matched, "answer", 9000);
    }
  });

  await loadGraph();

  return () => {
    mindmap.destroy();
  };
}
