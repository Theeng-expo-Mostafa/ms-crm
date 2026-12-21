// src/web/shell.js
// Client shell orchestrator: routing, dynamic module rendering, live SSE events, locale toggle

import { ApiClient } from "./api.js";
import { EventsClient } from "./events.js";
import { renderNavigation } from "./nav.js";
import { t } from "./i18n/index.js";

// Import UI module views
import { renderInboxView } from "./modules/inbox.js";
import { renderPipelineView } from "./modules/pipeline.js";
import { renderContactsView } from "./modules/contacts.js";
import { renderBookingsView } from "./modules/bookings.js";
import { renderResultsView } from "./modules/results.js";

// Import Spec 002 WhatsApp Gateway views
import { renderWaDashboardView } from "./modules/wa-dashboard.js";
import { renderWaSessionsView } from "./modules/wa-sessions.js";
import { renderWaChatsView } from "./modules/wa-chats.js";
import { renderWaNumberCheckerView } from "./modules/wa-number-checker.js";
import { renderWaWebhooksView } from "./modules/wa-webhooks.js";
import { renderWaTemplatesView } from "./modules/wa-templates.js";
import { renderWaApiKeysView } from "./modules/wa-api-keys.js";
import { renderWaMessageTestView } from "./modules/wa-message-test.js";
import { renderWaInfrastructureView } from "./modules/wa-infrastructure.js";
import { renderWaAddOnsView } from "./modules/wa-add-ons.js";
import { renderWaAuditLogsView } from "./modules/wa-audit-logs.js";

/** @type {'ar' | 'en'} */
let currentLocale = document.documentElement.lang === "en" ? "en" : "ar";
let currentUser = null;
let currentOrg = null;
let refreshRunning = false;
let refreshQueued = false;

async function init() {
  // 1. Fetch authenticated session
  const sessionData = await ApiClient.get("/api/auth/session");
  if (!sessionData) {
    window.location.href = "/login";
    return;
  }

  currentUser = sessionData.user;
  currentOrg = sessionData.organization;

  // 2. Bind top navbar controls
  const tenantBadge = document.getElementById("lbl-tenant-slug");
  if (tenantBadge) tenantBadge.textContent = currentOrg.name || currentOrg.slug;

  const userBadge = document.getElementById("user-display-name");
  if (userBadge) userBadge.textContent = currentUser.displayName;

  const loadingLabel = document.getElementById("lbl-loading");
  if (loadingLabel) loadingLabel.textContent = t(currentLocale, "common.loading");

  const sseText = document.getElementById("sse-status-text");
  if (sseText) sseText.textContent = t(currentLocale, "common.loading");

  const langBtn = document.getElementById("btn-toggle-lang");
  if (langBtn) {
    langBtn.textContent = t(currentLocale, "common.switch_language");
    langBtn.addEventListener("click", async () => {
      const nextLocale = currentLocale === "ar" ? "en" : "ar";
      await ApiClient.put("/api/preferences/locale", { locale: nextLocale });
      window.location.reload();
    });
  }

  const logoutBtn = document.getElementById("btn-logout");
  if (logoutBtn) {
    logoutBtn.textContent = t(currentLocale, "nav.logout");
    logoutBtn.addEventListener("click", async () => {
      await ApiClient.post("/api/auth/logout");
      window.location.href = "/login";
    });
  }

  // 3. Bind the mobile sidebar drawer
  bindMobileSidebar();

  // 4. Render sidebar navigation
  const sidebarContainer = document.getElementById("sidebar-nav-container");
  const currentPath = window.location.pathname;
  if (sidebarContainer) {
    renderNavigation(sidebarContainer, currentLocale, currentPath);
  }

  // 5. Render active view module
  await renderActiveView(currentPath);

  // 6. Connect SSE real-time stream
  EventsClient.connect({
    onReady: () => {
      const indicator = document.getElementById("sse-status-indicator");
      if (indicator) {
        indicator.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--status-online);"></span><span>${currentLocale === "ar" ? "متصل" : "Live"}</span>`;
      }
      requestRefresh();
    },
    onChange: () => {
      // Invalidation event arrived; refetch the active view.
      requestRefresh();
    },
    onError: () => {
      const indicator = document.getElementById("sse-status-indicator");
      if (indicator) {
        indicator.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--highlight-amber);"></span><span>${t(currentLocale, "common.reconnecting")}</span>`;
      }
    }
  });
}

/**
 * Wires the hamburger button and the sidebar drawer on small screens.
 */
function bindMobileSidebar() {
  const menuBtn = document.getElementById("btn-toggle-sidebar");
  const sidebar = document.getElementById("sidebar");
  if (!menuBtn || !sidebar) return;

  menuBtn.setAttribute("aria-label", t(currentLocale, "common.toggle_menu"));

  /** @param {boolean} open */
  const setOpen = (open) => {
    sidebar.classList.toggle("mobile-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  };

  menuBtn.addEventListener("click", () => {
    setOpen(!sidebar.classList.contains("mobile-open"));
  });

  sidebar.addEventListener("click", (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest("a")) {
      setOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });
}

/**
 * Serializes soft refreshes. Events arriving during an in-flight render are
 * coalesced into exactly one trailing refetch instead of being dropped.
 */
function requestRefresh() {
  refreshQueued = true;
  if (refreshRunning) return;

  refreshRunning = true;
  void (async () => {
    try {
      while (refreshQueued) {
        refreshQueued = false;
        await renderActiveView(window.location.pathname);
      }
    } finally {
      refreshRunning = false;
    }
  })();
}

/**
 * @param {string} path
 */
async function renderActiveView(path) {
  const content = document.getElementById("main-content");
  const title = document.getElementById("view-title");
  if (!content || !title) return;

  if (path === "/inbox") {
    title.textContent = t(currentLocale, "inbox.title");
    await renderInboxView(content, currentLocale);
  } else if (path === "/pipeline") {
    title.textContent = t(currentLocale, "pipeline.title");
    await renderPipelineView(content, currentLocale);
  } else if (path === "/contacts") {
    title.textContent = t(currentLocale, "contacts.title");
    await renderContactsView(content, currentLocale);
  } else if (path === "/bookings") {
    title.textContent = t(currentLocale, "bookings.title");
    await renderBookingsView(content, currentLocale);
  } else if (path === "/results") {
    title.textContent = t(currentLocale, "results.title");
    await renderResultsView(content, currentLocale);
  } else if (path === "/whatsapp/dashboard") {
    title.textContent = t(currentLocale, "wa_dashboard.title");
    await renderWaDashboardView(content, currentLocale);
  } else if (path === "/whatsapp/sessions") {
    title.textContent = t(currentLocale, "wa_sessions.title");
    await renderWaSessionsView(content, currentLocale);
  } else if (path === "/whatsapp/chats") {
    title.textContent = t(currentLocale, "wa_chats.title");
    await renderWaChatsView(content, currentLocale);
  } else if (path === "/whatsapp/number-checker") {
    title.textContent = t(currentLocale, "wa_number_checker.title");
    await renderWaNumberCheckerView(content, currentLocale);
  } else if (path === "/whatsapp/webhooks") {
    title.textContent = t(currentLocale, "wa_webhooks.title");
    await renderWaWebhooksView(content, currentLocale);
  } else if (path === "/whatsapp/templates") {
    title.textContent = t(currentLocale, "wa_templates.title");
    await renderWaTemplatesView(content, currentLocale);
  } else if (path === "/whatsapp/api-keys") {
    title.textContent = t(currentLocale, "wa_api_keys.title");
    await renderWaApiKeysView(content, currentLocale);
  } else if (path === "/whatsapp/message-test") {
    title.textContent = t(currentLocale, "wa_message_test.title");
    await renderWaMessageTestView(content, currentLocale);
  } else if (path === "/whatsapp/infrastructure") {
    title.textContent = t(currentLocale, "wa_infrastructure.title");
    await renderWaInfrastructureView(content, currentLocale);
  } else if (path === "/whatsapp/add-ons") {
    title.textContent = t(currentLocale, "wa_add_ons.title");
    await renderWaAddOnsView(content, currentLocale);
  } else if (path === "/whatsapp/audit-logs") {
    title.textContent = t(currentLocale, "wa_audit_logs.title");
    await renderWaAuditLogsView(content, currentLocale);
  } else if (path.startsWith("/memory/")) {
    title.textContent = t(currentLocale, "nav.memory_knowledge");
    renderUpcomingModule(content, currentLocale, path);
  } else {
    title.textContent = t(currentLocale, "inbox.title");
    await renderInboxView(content, currentLocale);
  }
}

/**
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 * @param {string} path
 */
function renderUpcomingModule(container, locale, path) {
  container.innerHTML = `
    <div class="glass-panel" style="text-align: center; padding: 4rem 2rem;">
      <div style="font-size: 3rem; margin-bottom: 1rem;">🚀</div>
      <h3 style="font-size: 1.35rem; margin-bottom: 0.5rem;">${t(locale, "common.upcoming_module")}</h3>
      <p style="color: var(--text-muted); font-size: 0.95rem;">${t(locale, "common.upcoming_notice")} (${path})</p>
    </div>
  `;
}

init();
