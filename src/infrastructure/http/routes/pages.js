// src/infrastructure/http/routes/pages.js
// Page routing: serving login and authenticated application shell

import { Hono } from "hono";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveLocale, resolveDirection } from "../locale.js";

/**
 * Creates HTML pages and static asset router.
 *
 * @param {Object} [params]
 * @param {string} [params.webDir]
 * @returns {Hono}
 */
export function createPagesRoutes({ webDir = path.resolve(process.cwd(), "src/web") } = {}) {
  const router = new Hono();

  // Serve static assets (/static/*)
  router.get("/static/*", async (c) => {
    const relativePath = c.req.path.replace("/static/", "");
    const safePath = path.normalize(relativePath).replace(/^(\.\.[\/\\])+/, "");
    const fullPath = path.join(webDir, safePath);

    try {
      const content = await fs.readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      let contentType = "application/octet-stream";
      if (ext === ".css") contentType = "text/css; charset=utf-8";
      if (ext === ".js") contentType = "application/javascript; charset=utf-8";
      if (ext === ".html") contentType = "text/html; charset=utf-8";
      if (ext === ".json") contentType = "application/json; charset=utf-8";
      if (ext === ".svg") contentType = "image/svg+xml";

      return c.body(content, 200, {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600"
      });
    } catch {
      return c.text("Asset Not Found", 404);
    }
  });

  // Login page
  router.get("/login", async (c) => {
    const locale = resolveLocale(c);
    const dir = resolveDirection(locale);

    try {
      const htmlPath = path.join(webDir, "login.html");
      let html = await fs.readFile(htmlPath, "utf8");
      html = html.replace(/__LANG__/g, locale).replace(/__DIR__/g, dir);
      return c.html(html);
    } catch {
      return c.text("Login Page Not Found", 404);
    }
  });

  // Root redirect
  router.get("/", (c) => c.redirect("/inbox"));

  // Application shell routes: /inbox, /pipeline, /contacts, /bookings, /results, /whatsapp/:sec, /memory/:sec
  const appRoutes = [
    "/inbox",
    "/pipeline",
    "/contacts",
    "/bookings",
    "/results",
    "/whatsapp/:section",
    "/memory/:section"
  ];

  for (const route of appRoutes) {
    router.get(route, async (c) => {
      const locale = resolveLocale(c);
      const dir = resolveDirection(locale);

      try {
        const htmlPath = path.join(webDir, "index.html");
        let html = await fs.readFile(htmlPath, "utf8");
        html = html.replace(/__LANG__/g, locale).replace(/__DIR__/g, dir);
        return c.html(html);
      } catch {
        return c.text("App Shell Not Found", 404);
      }
    });
  }

  return router;
}
