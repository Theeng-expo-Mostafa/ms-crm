// src/web/modules/memory-sessions.js
// Memory Sessions & Token Trace View (/memory/sessions)
// 24h / 7d / 30d / all filter pills, stats summary, master-detail session list + turn trace inspector

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Memory Sessions view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderMemorySessionsView(container, locale) {
  let range = "30d";
  /** @type {any[]} */
  let sessions = [];
  /** @type {string | null} */
  let nextCursor = null;
  /** @type {string | null} */
  let selectedId = null;

  container.innerHTML = `
    <div class="memory-page-stack" style="height:100%;">
      <div class="memory-page-header">
        <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_sessions.title")}</h3>
        <div class="memory-pill-group" id="sessions-range-pills">
          <button type="button" class="memory-pill" data-range="24h">${t(locale, "memory_sessions.range_24h")}</button>
          <button type="button" class="memory-pill" data-range="7d">${t(locale, "memory_sessions.range_7d")}</button>
          <button type="button" class="memory-pill active" data-range="30d">${t(locale, "memory_sessions.range_30d")}</button>
          <button type="button" class="memory-pill" data-range="all">${t(locale, "memory_sessions.range_all")}</button>
        </div>
      </div>

      <!-- Summary KPIs -->
      <div class="memory-kpi-grid">
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_sessions.total_sessions")}</div>
          <div id="sess-kpi-count" class="memory-kpi-value" style="color:var(--accent-purple);">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_sessions.success_rate")}</div>
          <div id="sess-kpi-success" class="memory-kpi-value" style="color:var(--status-online);">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_sessions.total_tokens")}</div>
          <div id="sess-kpi-tokens" class="memory-kpi-value" style="color:#43D9E8;">—</div>
        </div>
        <div class="glass-panel memory-kpi-card">
          <div class="memory-kpi-label">${t(locale, "memory_sessions.estimated_cost")}</div>
          <div id="sess-kpi-cost" class="memory-kpi-value" style="color:var(--highlight-amber);">—</div>
        </div>
      </div>

      <!-- Master-Detail -->
      <div class="memory-split-pane">
        <aside class="glass-panel memory-master-pane">
          <div style="font-weight:700;font-size:0.9rem;">${t(locale, "memory_sessions.sessions_list")}</div>
          <div id="sessions-list" class="memory-scroll-list">
            <div style="color:var(--text-muted);text-align:center;padding:1.5rem;">${t(locale, "common.loading")}</div>
          </div>
          <button type="button" id="btn-sessions-more" class="memory-btn-secondary" style="display:none;">
            ${t(locale, "common.load_more")}
          </button>
        </aside>

        <section class="glass-panel memory-detail-pane" id="sessions-detail-pane">
          <div class="memory-empty-state">${t(locale, "memory_sessions.select_session")}</div>
        </section>
      </div>
    </div>
  `;

  const listEl = /** @type {HTMLElement} */ (document.getElementById("sessions-list"));
  const moreBtn = /** @type {HTMLButtonElement} */ (document.getElementById("btn-sessions-more"));
  const detailEl = /** @type {HTMLElement} */ (document.getElementById("sessions-detail-pane"));

  /** @param {boolean} reset */
  async function loadSessions(reset) {
    if (reset) {
      sessions = [];
      nextCursor = null;
    }
    try {
      const [stats, listResp] = await Promise.all([
        reset ? MemoryApi.getSessionStats(range) : Promise.resolve(null),
        MemoryApi.listSessions({ range, cursor: reset ? null : nextCursor, limit: 25 })
      ]);

      if (stats) {
        const setTxt = (/** @type {string} */ id, /** @type {string} */ val) => {
          const el = document.getElementById(id);
          if (el) el.textContent = val;
        };
        const rawRate = Number(stats.successRate ?? 1);
        const pct = rawRate <= 1 ? rawRate * 100 : rawRate;
        const totTok = Number(stats.totalTokensIn ?? 0) + Number(stats.totalTokensOut ?? 0);
        setTxt("sess-kpi-count", String(stats.sessionCount ?? 0));
        setTxt("sess-kpi-success", `${pct.toFixed(1)}%`);
        setTxt("sess-kpi-tokens", totTok.toLocaleString());
        setTxt("sess-kpi-cost", `$${Number(stats.estimatedCostUsd ?? 0).toFixed(4)}`);
      }

      const items = listResp?.items || [];
      sessions = reset ? items : sessions.concat(items);
      nextCursor = listResp?.nextCursor || null;
      moreBtn.style.display = nextCursor ? "block" : "none";

      if (reset && sessions.length > 0 && !sessions.some((s) => s.id === selectedId)) {
        selectedId = sessions[0].id;
      }
      renderList();
      if (selectedId) {
        await loadDetail(selectedId);
      } else {
        detailEl.innerHTML = `<div class="memory-empty-state">${t(locale, "memory_sessions.select_session")}</div>`;
      }
    } catch {
      listEl.innerHTML = `<div style="color:var(--status-error);text-align:center;padding:1.5rem;">${t(locale, "common.load_error")}</div>`;
    }
  }

  function renderList() {
    if (!sessions.length) {
      listEl.innerHTML = `<div style="color:var(--text-muted);text-align:center;padding:1.5rem;">${t(locale, "memory_sessions.no_sessions")}</div>`;
      return;
    }

    listEl.innerHTML = sessions.map((s) => `
      <div class="memory-list-item ${s.id === selectedId ? "active" : ""}" data-sess-id="${escapeHtml(s.id)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
          <strong style="font-size:0.88rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(s.title || s.conversationId || s.id)}</strong>
          <span class="memory-badge ${s.status === "saved" ? "green" : "cyan"}">${escapeHtml(s.status || "active")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.74rem;color:var(--text-muted);margin-top:0.35rem;">
          <span>${Number(s.turnCount ?? 0)} ${t(locale, "memory_sessions.turns_label")} · ${Number(s.tokensIn ?? 0) + Number(s.tokensOut ?? 0)} tok</span>
          <span>$${Number(s.estimatedCostUsd ?? 0).toFixed(4)}</span>
        </div>
      </div>
    `).join("");

    listEl.querySelectorAll(".memory-list-item").forEach((el) => {
      el.addEventListener("click", async () => {
        const id = el.getAttribute("data-sess-id");
        if (!id || id === selectedId) return;
        selectedId = id;
        renderList();
        await loadDetail(id);
      });
    });
  }

  /** @param {string} id */
  async function loadDetail(id) {
    detailEl.innerHTML = `<div class="memory-empty-state">${t(locale, "common.loading")}</div>`;
    try {
      const detail = await MemoryApi.getSessionDetail(id);
      const turns = detail?.turns || [];
      detailEl.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:1rem;height:100%;">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-glass);padding-bottom:0.75rem;">
            <div>
              <h4 style="font-size:1.05rem;font-weight:700;">${t(locale, "memory_sessions.trace_title")}</h4>
              <div style="font-size:0.76rem;color:var(--text-muted);">${escapeHtml(detail.conversationId || id)} · ${escapeHtml(detail.channelPrefix || "web")}</div>
            </div>
            <span class="memory-badge cyan">${escapeHtml(detail.status || "open")}</span>
          </div>

          <div style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:0.75rem;">
            ${turns.map((/** @type {any} */ turn) => {
              const isUser = turn.role === "user";
              return `
                <div class="memory-trace-card ${isUser ? "user" : "assistant"}">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.45rem;">
                    <div style="display:flex;align-items:center;gap:0.45rem;">
                      <span class="memory-badge ${isUser ? "muted" : "purple"}">${isUser ? t(locale, "memory_sessions.role_user") : t(locale, "memory_sessions.role_assistant")}</span>
                      <span class="memory-chip">${t(locale, "memory_sessions.memory_state")}: ${escapeHtml(turn.memoryState || "none")}</span>
                      ${turn.modelName ? `<span class="memory-chip">${escapeHtml(turn.modelName)}</span>` : ""}
                    </div>
                    <div style="font-size:0.74rem;color:var(--text-muted);">
                      ${Number(turn.tokensIn ?? 0)}→${Number(turn.tokensOut ?? 0)} tok · ${Number(turn.latencyMs ?? 0)}ms · ${t(locale, "memory_sessions.cost_label")}: $${Number(turn.cost ?? 0).toFixed(5)}
                    </div>
                  </div>
                  <div style="font-size:0.86rem;line-height:1.55;white-space:pre-wrap;">${escapeHtml(turn.body || "")}</div>
                  ${turn.trace && Object.keys(turn.trace).length > 0 ? `
                    <pre class="memory-code-block" style="margin-top:0.55rem;">${escapeHtml(JSON.stringify(turn.trace, null, 2))}</pre>
                  ` : ""}
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    } catch {
      detailEl.innerHTML = `<div style="color:var(--status-error);padding:2rem;text-align:center;">${t(locale, "common.load_error")}</div>`;
    }
  }

  container.querySelectorAll("#sessions-range-pills .memory-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      range = pill.getAttribute("data-range") || "30d";
      container.querySelectorAll("#sessions-range-pills .memory-pill").forEach((p) => p.classList.toggle("active", p === pill));
      selectedId = null;
      loadSessions(true);
    });
  });

  moreBtn.addEventListener("click", () => loadSessions(false));
  await loadSessions(true);
}
