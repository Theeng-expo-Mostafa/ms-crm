// src/web/nav.js
// Sidebar navigation renderer with accordion menus and keyboard accessibility

import { t } from "./i18n/index.js";

export const WHATSAPP_SECTIONS = [
  { slug: "dashboard", key: "nav.whatsapp_dashboard" },
  { slug: "sessions", key: "nav.whatsapp_sessions" },
  { slug: "chats", key: "nav.whatsapp_chats" },
  { slug: "number-checker", key: "nav.whatsapp_number_checker" },
  { slug: "webhooks", key: "nav.whatsapp_webhooks" },
  { slug: "templates", key: "nav.whatsapp_templates" },
  { slug: "api-keys", key: "nav.whatsapp_api_keys" },
  { slug: "message-test", key: "nav.whatsapp_message_test" },
  { slug: "infrastructure", key: "nav.whatsapp_infrastructure" },
  { slug: "add-ons", key: "nav.whatsapp_add_ons" },
  { slug: "audit-logs", key: "nav.whatsapp_audit_logs" }
];

export const MEMORY_SECTIONS = [
  { slug: "overview", key: "nav.memory_overview" },
  { slug: "datasets", key: "nav.memory_datasets" },
  { slug: "sessions", key: "nav.memory_sessions" },
  { slug: "skills", key: "nav.memory_skills" },
  { slug: "graph", key: "nav.memory_graph" },
  { slug: "search", key: "nav.memory_search" },
  { slug: "integrations", key: "nav.memory_integrations" }
];

/**
 * Renders the sidebar navigation into a target element.
 *
 * @param {HTMLElement} container
 * @param {'ar' | 'en'} locale
 * @param {string} currentPath
 */
export function renderNavigation(container, locale, currentPath) {
  const isWhatsappActive = currentPath.startsWith("/whatsapp/");
  const isMemoryActive = currentPath.startsWith("/memory/");

  container.innerHTML = `
    <nav class="nav-section" role="navigation" aria-label="Main Navigation">
      <a href="/inbox" class="nav-link ${currentPath === "/inbox" ? "active" : ""}" aria-current="${currentPath === "/inbox" ? "page" : "false"}">
        <span>💬</span>
        <span>${t(locale, "nav.inbox")}</span>
      </a>
      <a href="/pipeline" class="nav-link ${currentPath === "/pipeline" ? "active" : ""}" aria-current="${currentPath === "/pipeline" ? "page" : "false"}">
        <span>📊</span>
        <span>${t(locale, "nav.pipeline")}</span>
      </a>
      <a href="/contacts" class="nav-link ${currentPath === "/contacts" ? "active" : ""}" aria-current="${currentPath === "/contacts" ? "page" : "false"}">
        <span>👥</span>
        <span>${t(locale, "nav.contacts")}</span>
      </a>
      <a href="/bookings" class="nav-link ${currentPath === "/bookings" ? "active" : ""}" aria-current="${currentPath === "/bookings" ? "page" : "false"}">
        <span>📅</span>
        <span>${t(locale, "nav.bookings")}</span>
      </a>
      <a href="/results" class="nav-link ${currentPath === "/results" ? "active" : ""}" aria-current="${currentPath === "/results" ? "page" : "false"}">
        <span>📈</span>
        <span>${t(locale, "nav.results")}</span>
      </a>

      <!-- WhatsApp Gateway Accordion (11 items) -->
      <div class="nav-accordion">
        <button type="button" class="menu-accordion-toggle" id="btn-toggle-whatsapp" aria-expanded="${isWhatsappActive}" aria-controls="menu-whatsapp">
          <span style="display:flex; align-items:center; gap:0.5rem;">
            <span>📱</span>
            <span>${t(locale, "nav.whatsapp_gateway")}</span>
          </span>
          <span class="chevron">${isWhatsappActive ? "▲" : "▼"}</span>
        </button>
        <div id="menu-whatsapp" class="menu-accordion-items ${isWhatsappActive ? "expanded" : ""}" role="region" aria-labelledby="btn-toggle-whatsapp">
          ${WHATSAPP_SECTIONS.map((sec) => `
            <a href="/whatsapp/${sec.slug}" class="submenu-link ${currentPath === `/whatsapp/${sec.slug}` ? "active" : ""}">
              ${t(locale, sec.key)}
            </a>
          `).join("")}
        </div>
      </div>

      <!-- Memory & Knowledge Accordion (7 items) -->
      <div class="nav-accordion">
        <button type="button" class="menu-accordion-toggle" id="btn-toggle-memory" aria-expanded="${isMemoryActive}" aria-controls="menu-memory">
          <span style="display:flex; align-items:center; gap:0.5rem;">
            <span>🧠</span>
            <span>${t(locale, "nav.memory_knowledge")}</span>
          </span>
          <span class="chevron">${isMemoryActive ? "▲" : "▼"}</span>
        </button>
        <div id="menu-memory" class="menu-accordion-items ${isMemoryActive ? "expanded" : ""}" role="region" aria-labelledby="btn-toggle-memory">
          ${MEMORY_SECTIONS.map((sec) => `
            <a href="/memory/${sec.slug}" class="submenu-link ${currentPath === `/memory/${sec.slug}` ? "active" : ""}">
              ${t(locale, sec.key)}
            </a>
          `).join("")}
        </div>
      </div>
    </nav>
  `;

  // Attach accordion handlers with keyboard support
  bindAccordionToggle("btn-toggle-whatsapp", "menu-whatsapp");
  bindAccordionToggle("btn-toggle-memory", "menu-memory");
}

/**
 * @param {string} buttonId
 * @param {string} menuId
 */
function bindAccordionToggle(buttonId, menuId) {
  const btn = document.getElementById(buttonId);
  const menu = document.getElementById(menuId);
  if (!btn || !menu) return;

  const toggle = () => {
    const isExpanded = btn.getAttribute("aria-expanded") === "true";
    btn.setAttribute("aria-expanded", String(!isExpanded));
    menu.classList.toggle("expanded", !isExpanded);
    const chevron = btn.querySelector(".chevron");
    if (chevron) {
      chevron.textContent = !isExpanded ? "▲" : "▼";
    }
  };

  btn.addEventListener("click", toggle);
  btn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    } else if (e.key === "Escape") {
      btn.setAttribute("aria-expanded", "false");
      menu.classList.remove("expanded");
      btn.focus();
    }
  });
}
