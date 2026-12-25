// src/web/modules/memory-datasets.js
// Memory Datasets & Document Ingestion View (/memory/datasets)
// Master-Detail split pane with search, status pills (All/Ready/Processing/Attention), create modal, and inline text document ingestion

import { MemoryApi } from "../api.js";
import { escapeHtml } from "../html.js";
import { t } from "../i18n/index.js";

/**
 * Renders the Memory Datasets view.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 */
export async function renderMemoryDatasetsView(container, locale) {
  let statusFilter = "all";
  let searchQuery = "";
  /** @type {any[]} */
  let datasets = [];
  /** @type {string | null} */
  let selectedId = null;
  /** @type {any[]} */
  let documents = [];
  /** @type {string | null} */
  let nextCursor = null;

  container.innerHTML = `
    <div class="memory-page-stack" style="height:100%;">
      <div class="memory-page-header">
        <h3 style="font-size:1.25rem;font-weight:700;">${t(locale, "memory_datasets.title")}</h3>
        <button type="button" id="btn-open-new-dataset" class="memory-btn-accent">
          + ${t(locale, "memory_datasets.new_dataset")}
        </button>
      </div>

      <div class="memory-split-pane">
        <!-- Master Pane -->
        <aside class="glass-panel memory-master-pane">
          <input type="search" id="datasets-search-input" class="memory-input" placeholder="${t(locale, "memory_datasets.search_placeholder")}" />

          <div class="memory-pill-group" id="datasets-status-pills">
            <button type="button" class="memory-pill active" data-status="all">${t(locale, "memory_datasets.filter_all")}</button>
            <button type="button" class="memory-pill" data-status="ready">${t(locale, "memory_datasets.filter_ready")}</button>
            <button type="button" class="memory-pill" data-status="processing">${t(locale, "memory_datasets.filter_processing")}</button>
            <button type="button" class="memory-pill" data-status="error">${t(locale, "memory_datasets.filter_attention")}</button>
          </div>

          <div id="datasets-list" class="memory-scroll-list">
            <div style="color:var(--text-muted);text-align:center;padding:1.5rem;">${t(locale, "common.loading")}</div>
          </div>
        </aside>

        <!-- Detail Pane -->
        <section class="glass-panel memory-detail-pane" id="datasets-detail-pane">
          <div class="memory-empty-state">${t(locale, "memory_datasets.select_prompt")}</div>
        </section>
      </div>

      <!-- Create Dataset Modal -->
      <div id="modal-new-dataset" class="memory-modal-backdrop" style="display:none;">
        <div class="glass-panel memory-modal">
          <h4 style="font-size:1.1rem;font-weight:700;margin-bottom:1rem;">${t(locale, "memory_datasets.create_modal_title")}</h4>
          <form id="form-new-dataset" style="display:flex;flex-direction:column;gap:0.85rem;">
            <div>
              <label class="memory-field-label" for="input-dataset-name">${t(locale, "memory_datasets.dataset_name")}</label>
              <input id="input-dataset-name" type="text" required maxlength="160" class="memory-input" placeholder="${t(locale, "memory_datasets.dataset_name_placeholder")}" />
            </div>
            <div>
              <label class="memory-field-label" for="input-dataset-desc">${t(locale, "memory_datasets.dataset_desc")}</label>
              <textarea id="input-dataset-desc" rows="3" maxlength="4096" class="memory-input" placeholder="${t(locale, "memory_datasets.dataset_desc_placeholder")}"></textarea>
            </div>
            <div id="dataset-modal-error" style="display:none;color:var(--status-error);font-size:0.82rem;"></div>
            <div style="display:flex;justify-content:flex-end;gap:0.6rem;margin-top:0.4rem;">
              <button type="button" id="btn-cancel-new-dataset" class="memory-btn-ghost">${t(locale, "common.cancel")}</button>
              <button type="submit" class="memory-btn-accent">${t(locale, "common.save")}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  const searchInput = /** @type {HTMLInputElement} */ (document.getElementById("datasets-search-input"));
  const listEl = /** @type {HTMLElement} */ (document.getElementById("datasets-list"));
  const detailEl = /** @type {HTMLElement} */ (document.getElementById("datasets-detail-pane"));
  const modalEl = /** @type {HTMLElement} */ (document.getElementById("modal-new-dataset"));
  const modalForm = /** @type {HTMLFormElement} */ (document.getElementById("form-new-dataset"));
  const modalErr = /** @type {HTMLElement} */ (document.getElementById("dataset-modal-error"));

  /** @param {string} status */
  function statusBadge(status) {
    if (status === "ready") return `<span class="memory-badge green">${t(locale, "memory_datasets.status_ready")}</span>`;
    if (status === "processing") return `<span class="memory-badge amber">${t(locale, "memory_datasets.status_processing")}</span>`;
    if (status === "error") return `<span class="memory-badge red">${t(locale, "memory_datasets.status_attention")}</span>`;
    return `<span class="memory-badge muted">${escapeHtml(status || t(locale, "memory_datasets.status_empty"))}</span>`;
  }

  async function loadDatasets() {
    try {
      const resp = await MemoryApi.listDatasets({
        q: searchQuery.trim() || undefined,
        status: statusFilter
      });
      datasets = resp?.items || [];
      if (selectedId && !datasets.some((d) => d.id === selectedId)) {
        selectedId = datasets[0]?.id || null;
      } else if (!selectedId && datasets.length > 0) {
        selectedId = datasets[0].id;
      }
      renderDatasetsList();
      if (selectedId) {
        await loadDocuments(selectedId, true);
      } else {
        detailEl.innerHTML = `<div class="memory-empty-state">${t(locale, "memory_datasets.select_prompt")}</div>`;
      }
    } catch {
      listEl.innerHTML = `<div style="color:var(--status-error);text-align:center;padding:1.5rem;">${t(locale, "common.load_error")}</div>`;
    }
  }

  function renderDatasetsList() {
    if (!datasets.length) {
      listEl.innerHTML = `<div style="color:var(--text-muted);text-align:center;padding:1.5rem;">${t(locale, "memory_datasets.no_datasets")}</div>`;
      return;
    }

    listEl.innerHTML = datasets.map((ds) => `
      <div class="memory-list-item ${ds.id === selectedId ? "active" : ""}" data-dataset-id="${escapeHtml(ds.id)}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
          <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(ds.name)}</div>
          ${statusBadge(ds.processingStatus)}
        </div>
        ${ds.description ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-top:0.25rem;">${escapeHtml(ds.description)}</div>` : ""}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.55rem;font-size:0.75rem;color:var(--text-muted);">
          <span>${Number(ds.docCount ?? 0)} ${t(locale, "memory_datasets.docs_count")} · ${Number(ds.numNodes ?? 0)} ${t(locale, "memory_datasets.nodes_count")} · ${Number(ds.numEdges ?? 0)} ${t(locale, "memory_datasets.edges_count")}</span>
          <button type="button" class="memory-btn-danger-xs btn-delete-dataset" data-del-id="${escapeHtml(ds.id)}">${t(locale, "common.delete")}</button>
        </div>
      </div>
    `).join("");

    listEl.querySelectorAll(".memory-list-item").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        if (ev.target instanceof Element && ev.target.closest(".btn-delete-dataset")) return;
        const id = el.getAttribute("data-dataset-id");
        if (!id || id === selectedId) return;
        selectedId = id;
        renderDatasetsList();
        await loadDocuments(id, true);
      });
    });

    listEl.querySelectorAll(".btn-delete-dataset").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute("data-del-id");
        if (!id || !confirm(t(locale, "memory_datasets.confirm_delete_dataset"))) return;
        await MemoryApi.deleteDataset(id);
        if (selectedId === id) selectedId = null;
        await loadDatasets();
      });
    });
  }

  /**
   * @param {string} datasetId
   * @param {boolean} reset
   */
  async function loadDocuments(datasetId, reset) {
    if (reset) {
      documents = [];
      nextCursor = null;
    }
    const ds = datasets.find((d) => d.id === datasetId);
    if (!ds) return;

    try {
      const resp = await MemoryApi.listDocuments(datasetId, reset ? null : nextCursor);
      const items = resp?.items || [];
      documents = reset ? items : documents.concat(items);
      nextCursor = resp?.nextCursor || null;
      renderDetailPane(ds);
    } catch {
      detailEl.innerHTML = `<div style="color:var(--status-error);padding:2rem;text-align:center;">${t(locale, "common.load_error")}</div>`;
    }
  }

  /** @param {any} ds */
  function renderDetailPane(ds) {
    detailEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:1.25rem;height:100%;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;border-bottom:1px solid var(--border-glass);padding-bottom:1rem;">
          <div>
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <h4 style="font-size:1.1rem;font-weight:700;">${escapeHtml(ds.name)}</h4>
              ${statusBadge(ds.processingStatus)}
            </div>
            ${ds.description ? `<p style="font-size:0.84rem;color:var(--text-muted);margin-top:0.3rem;">${escapeHtml(ds.description)}</p>` : ""}
          </div>
          <a href="/memory/graph?datasetId=${encodeURIComponent(ds.id)}" class="memory-btn-secondary" style="text-decoration:none;">
            🧠 ${t(locale, "memory_datasets.open_in_graph")}
          </a>
        </div>

        <!-- Inline Add Text Document Form -->
        <form id="form-add-document" class="memory-subcard">
          <div style="font-weight:700;font-size:0.92rem;margin-bottom:0.75rem;">${t(locale, "memory_datasets.add_doc_title")}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.75rem;">
            <div>
              <label class="memory-field-label" for="input-doc-title">${t(locale, "memory_datasets.doc_title")}</label>
              <input id="input-doc-title" type="text" required maxlength="256" class="memory-input" placeholder="${t(locale, "memory_datasets.doc_title_placeholder")}" />
            </div>
            <div>
              <label class="memory-field-label" for="input-doc-ref">${t(locale, "memory_datasets.doc_source_ref")}</label>
              <input id="input-doc-ref" type="text" maxlength="1024" class="memory-input" placeholder="${t(locale, "memory_datasets.doc_source_placeholder")}" />
            </div>
          </div>
          <div style="margin-bottom:0.75rem;">
            <label class="memory-field-label" for="input-doc-body">${t(locale, "memory_datasets.doc_body")}</label>
            <textarea id="input-doc-body" rows="4" required maxlength="100000" class="memory-input" placeholder="${t(locale, "memory_datasets.doc_body_placeholder")}"></textarea>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span id="doc-form-status" style="font-size:0.8rem;color:var(--status-error);"></span>
            <button type="submit" id="btn-submit-doc" class="memory-btn-accent">${t(locale, "memory_datasets.submit_doc")}</button>
          </div>
        </form>

        <!-- Documents List -->
        <div style="flex:1;overflow-y:auto;">
          <div style="font-weight:700;font-size:0.92rem;margin-bottom:0.65rem;">
            ${t(locale, "memory_datasets.documents_list")} (${documents.length})
          </div>
          ${documents.length === 0
            ? `<div style="color:var(--text-muted);padding:1.5rem;text-align:center;">${t(locale, "memory_datasets.no_documents")}</div>`
            : `<div style="display:flex;flex-direction:column;gap:0.65rem;">
                ${documents.map((doc) => `
                  <div class="memory-doc-row">
                    <div style="flex:1;min-width:0;">
                      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                        <strong style="font-size:0.9rem;">${escapeHtml(doc.title)}</strong>
                        ${statusBadge(doc.status)}
                        <span class="memory-chip">${Number(doc.chunkCount ?? 0)} ${t(locale, "memory_datasets.chunks_label")}</span>
                      </div>
                      <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.25rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        ${escapeHtml(doc.sourceRef || "manual")} · ${Number(doc.tokenCount ?? 0)} tok · ${escapeHtml(doc.createdAt ? new Date(doc.createdAt).toLocaleString() : "")}
                      </div>
                    </div>
                    <button type="button" class="memory-btn-danger-xs btn-delete-doc" data-doc-id="${escapeHtml(doc.id)}">
                      ${t(locale, "common.delete")}
                    </button>
                  </div>
                `).join("")}
              </div>`
          }
          ${nextCursor ? `
            <div style="text-align:center;margin-top:0.85rem;">
              <button type="button" id="btn-load-more-docs" class="memory-btn-secondary">${t(locale, "common.load_more")}</button>
            </div>
          ` : ""}
        </div>
      </div>
    `;

    const docForm = /** @type {HTMLFormElement} */ (document.getElementById("form-add-document"));
    const submitBtn = /** @type {HTMLButtonElement} */ (document.getElementById("btn-submit-doc"));
    const statusEl = /** @type {HTMLElement} */ (document.getElementById("doc-form-status"));

    docForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const titleInput = /** @type {HTMLInputElement} */ (document.getElementById("input-doc-title"));
      const refInput = /** @type {HTMLInputElement} */ (document.getElementById("input-doc-ref"));
      const bodyInput = /** @type {HTMLTextAreaElement} */ (document.getElementById("input-doc-body"));

      submitBtn.disabled = true;
      submitBtn.textContent = t(locale, "memory_datasets.submitting_doc");
      statusEl.textContent = "";

      try {
        await MemoryApi.createDocument(ds.id, {
          title: titleInput.value.trim(),
          sourceRef: refInput.value.trim() || undefined,
          content: bodyInput.value,
          mimeType: "text/plain"
        });
        await loadDatasets();
      } catch (/** @type {any} */ err) {
        statusEl.textContent = err?.message || t(locale, "common.load_error");
        submitBtn.disabled = false;
        submitBtn.textContent = t(locale, "memory_datasets.submit_doc");
      }
    });

    detailEl.querySelectorAll(".btn-delete-doc").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const docId = btn.getAttribute("data-doc-id");
        if (!docId || !confirm(t(locale, "memory_datasets.confirm_delete_doc"))) return;
        await MemoryApi.deleteDocument(ds.id, docId);
        await loadDatasets();
      });
    });

    document.getElementById("btn-load-more-docs")?.addEventListener("click", () => {
      loadDocuments(ds.id, false);
    });
  }

  // Filter pills
  container.querySelectorAll("#datasets-status-pills .memory-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      statusFilter = pill.getAttribute("data-status") || "all";
      container.querySelectorAll("#datasets-status-pills .memory-pill").forEach((p) => p.classList.toggle("active", p === pill));
      loadDatasets();
    });
  });

  // Search debounce
  /** @type {ReturnType<typeof setTimeout> | null} */
  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadDatasets(), 220);
  });

  // Modal controls
  document.getElementById("btn-open-new-dataset")?.addEventListener("click", () => {
    modalErr.style.display = "none";
    modalForm.reset();
    modalEl.style.display = "flex";
  });
  document.getElementById("btn-cancel-new-dataset")?.addEventListener("click", () => {
    modalEl.style.display = "none";
  });

  modalForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nameEl = /** @type {HTMLInputElement} */ (document.getElementById("input-dataset-name"));
    const descEl = /** @type {HTMLTextAreaElement} */ (document.getElementById("input-dataset-desc"));
    modalErr.style.display = "none";
    try {
      const created = await MemoryApi.createDataset({
        name: nameEl.value.trim(),
        description: descEl.value.trim() || undefined
      });
      modalEl.style.display = "none";
      if (created?.id) selectedId = created.id;
      await loadDatasets();
    } catch (/** @type {any} */ err) {
      modalErr.textContent = err?.message || t(locale, "common.load_error");
      modalErr.style.display = "block";
    }
  });

  await loadDatasets();
}
