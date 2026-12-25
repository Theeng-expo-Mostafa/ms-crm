---
name: ms-crm-dev-workflow
description: Architecture invariants (Constitution v1.1.0), DDIA & Clean Architecture governance, Git branch/PR sync workflow, REA/Graphify/SpecKit toolchain, isolated reference capture, and verified Linux/cloud commands for MS - CRM.
---
# MS - CRM Development Workflow

## Governing References (Constitution v1.1.0)

1. **`designing-data-intensive-applications` (DDIA — Primary DB & Reliability Reference):** Every PostgreSQL schema design, migration, queue, hold, index, and cloned data model MUST follow DDIA: access-pattern-driven B-tree/covering/partial/recursive-CTE indexes, MVCC/isolation safety (atomic updates, partial `UNIQUE`, `FOR UPDATE SKIP LOCKED`, monotonic fencing tokens), zero dual writes (Transactional Outbox + append-only triggers blocking `UPDATE`/`DELETE`/`TRUNCATE`), end-to-end client idempotency keys, and forward-only additive migrations (`015+`, never mutating checksums of applied migrations).
2. **`clean-architecture` (Primary Code Structure Reference):** Strict inward Dependency Rule (`Domain → Application/Ports → Infrastructure/Adapters → Web UI`, acyclic DAG), SOLID, Screaming Architecture, Humble Objects, plain DTOs across boundaries, module encapsulation, and `Main` wiring only in `src/main.js`.
3. **Runtime & Stack:** Single Node.js 22+ process (`src/main.js`, ~80 MB idle RSS target; verified ~44.7 MB), Pure JS ESM + strict JSDoc (`checkJs: true`), Hono, `postgres.js`, PostgreSQL 18.6 (`180006`), pure HTML5/CSS3/Vanilla JS + GSAP + HTML5 Canvas. Approved deps: `@whiskeysockets/baileys` (lazy dynamic import only inside `src/infrastructure/channels/baileys-engine.js`), `@lancedb/lancedb`, `qrcode`, `zod`. Banned in production: React, Next.js, Redis, NestJS, TypeORM, Prisma, Sequelize.
4. **Database Baseline & Expansion:** Migrations `000`–`015` (16 applied) maintain 37 base tables across `crm` (20), `wa_engine` (9), `memory` (8) with ledger solely in `COMMENT ON SCHEMA crm`. Expanding beyond 37 tables is permitted only when justified by an approved Spec + DDIA review inside the 3 schemas.
5. **Localization & Guardrails:** Arabic `ar` (RTL) default + English `en` (LTR) parity, Dark Glassmorphism identity (`reference-ui.html/index.html`). Every AI/automation reply MUST pass Deterministic Final Guard before send.

## Temporary Isolated Reference Analysis Mode

- Latest upstream references live inside gitignored `_references/` (`vocero-crm`, `openwa`, `cognee`, plus `_references/ui-screenshots/`).
- Production `MS - CRM` MUST NEVER depend on or couple to `_references/` or any external `cognee` instance.
- Temporary execution of reference apps is authorized **exclusively** on isolated localhost ports (`OpenWA: 2785` SQLite, `vocero-crm: 3100` on separate DB `vocero_ref_db`, `cognee-frontend: 3200`) solely for REA extraction and live built-in browser screenshot capture; stop all temporary daemons immediately afterward.

## Pre-Build Analysis & Verification Workflow

- **REA CLI (`rea`, v7.2.0+):** Run `rea analyze-javascript-application <target> --artifact-format directory --semantic-analysis structure-only --detail summary --evidence_output <scratch-path> --json` from `/home/antigravity` before authoring/cloning features. Record `Parent Evidence ID` + `Root SHA-256` in `specs/<NNN>/research.md` and `PROJECT_MAP.md`. Never commit Evidence JSON files.
- **Graphify (`graphify`, with `tree-sitter-sql`):** Run `graphify update .` at every milestone/gate and update `PROJECT_MAP.md`.
- **SpecKit (`specify` CLI + `.agents/skills/speckit-*`):** `speckit-specify → speckit-clarify → speckit-plan (with DDIA + Clean Arch checklists) → speckit-tasks → speckit-analyze → speckit-implement → speckit-converge`.
- **Live Built-In Browser Verification:** Launch `MS_CRM_ENV=test MS_CRM_ORIGIN=http://localhost:3000 PORT=3000 HOST=127.0.0.1 node src/main.js` (daemon) against seeded `ms_crm_test` (`acme-corp` / `alice@acme.com` / `Password123!`) and inspect UI changes via the `browser` subagent.

## Git Branch & Local Sync Workflow

- Never commit or push directly to `main`. Use `agent/<task-name>` branches and Draft/review PRs into `main`.
- Never commit `.env`, `_references/`, `graphify-out/`, scratch Evidence, or real credentials.
- Owner syncs merged changes locally on Windows via `scripts/sync-git.ps1 -Mode pull`.

## Verified Linux / Cloud Commands

Run inside `/home/antigravity/Theeng-expo-Mostafa/ms-crm`:

- **Idempotent Setup:** `bash scripts/setup-dev-linux.sh` (or `bash /home/antigravity/env-setup.sh`)
- **Typecheck (JSDoc):** `npm run check`
- **Full 81-Test Suite:** `npm run test:unit && npm run test:db && npm run test:wa-db && npm run test:http && npm run test:wa-http`
- **DDIA Benchmarks:** `npm run verify:ddia && npm run verify:wa-ddia`
- **Quickstart RSS Benchmark:** `npm run verify:quickstart`
- **Two-Tenant Seed:** `MS_CRM_ENV=test npm run seed:test`
- **Migrations:** `npm run db:migrate && MS_CRM_ENV=test node scripts/migrate.js`
- **Graphify Update:** `graphify update .`
- **PG 18.6 Container:** `docker ps --filter name=ms_crm_dev_pg`
