# UI Contracts — Spec 004 (`004-memory-graphrag`)

**Owner**: `@hydrogen-ui-qa` (`src/web/*`)  
**Languages**: Arabic `ar` (`RTL` default) / English `en` (`LTR`) — strict 1:1 key parity  
**Stack**: Pure HTML5 + CSS3 (Dark Glassmorphism tokens) + Vanilla JS ESM + Pure HTML5 Canvas 2D  
**Zero external runtime deps**: No React, no Mantine, no WebGL, no imports from `_references/`.

## Routes (Replacing `renderUpcomingModule` in `src/web/shell.js`)
1. **`/memory/overview`** (`src/web/modules/memory-overview.js`): 4 live PostgreSQL widgets — live mini-graph preview canvas, estimated token/cost savings (explicitly labeled as estimated), memory coverage (indexed vs total chunks), recent `cognify`/`memify` pipeline runs. No cloud upsells.
2. **`/memory/datasets`** (`src/web/modules/memory-datasets.js`): Master-Detail split-pane — search, status filter pills (`All`/`Ready`/`Processing`/`Attention`), `+ New dataset` modal, document list, add text document form (up to 128 KiB), and delete actions.
3. **`/memory/graph`** (`src/web/modules/memory-canvas.js` + `src/web/modules/memory-graph.js`): Pure HTML5 Canvas 2D Mindmap — deep navy backdrop with ambient starfield, organic cluster hulls, curved filaments with drifting dots, node shapes (`circle`, `rectangle`, `square`, `diamond`), status rings, pan/zoom + `ResizeObserver`, `sources | types` tabs + dataset selector, top-center search/ask bar, bottom-left `color by (type|source)` + `? legend` popover, bottom-center mode bar (`Business | Players | Connections | Records` + `● LIVE`), bottom-right cyan-bordered `Minimap`, and floating top-right `Inspector` drawer with `Shift+Click` shortest path trace (`/api/memory/graph/path`) and impact analysis (`/api/memory/graph/impact/:nodeId`).
4. **`/memory/search`** (`src/web/modules/memory-search.js`): Split-pane hybrid recall playground — suggested prompts, `Text / Hybrid / Graph` modes, dataset selector, cited results with scores and related graph nodes.
5. **`/memory/sessions`** (`src/web/modules/memory-sessions.js`): `24h / 7d / 30d / all` filter pills, success rate & estimated cost summary, Master-Detail session list + turn trace inspector.
6. **`/memory/skills`** (`src/web/modules/memory-skills.js`): Dataset-grouped procedural playbooks, search by name/maintainer/tag, expandable `declaredTools` + `body` viewer, `+ Add skill` modal.
7. **`/memory/integrations`** (`src/web/modules/memory-integrations.js`): Connection Details card (`API Base URL`, `Tenant ID`, header snippet + copy buttons) + Memory API Keys table with `+ Create key` (one-time secret reveal modal) and `Revoke`.

## Real-Time SSE Subscriptions
Listen for `memory.dataset_updated`, `memory.graph_grew`, and `memory.pipeline_run` on the existing `/api/events/stream` bus to softly refresh active `/memory/*` views.
