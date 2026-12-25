---
name: ms-crm-dev-workflow
description: Architecture invariants, Git branch/PR sync workflow, REA/Graphify/SpecKit toolchain, live browser verification, and verified Linux/cloud development commands for MS - CRM.
---
# MS - CRM Development Workflow

## Architectural & Data Invariants (Non-Negotiable)

- **Runtime & Language:** Single Node.js 22+ process (`src/main.js`, ~80 MB RSS target; verified ~44.7 MB startup RSS), Pure JavaScript ES Modules (`.js`) with strict JSDoc (`checkJs: true`, zero build step).
- **Clean Architecture Dependency Rule:** `Domain → Application/Ports → Infrastructure/Adapters → Web UI` (inward only). Never import frameworks or infrastructure into `src/domain` or `src/application/ports`.
- **Approved Stack:** Hono (`hono`, `@hono/node-server`), `postgres` (`postgres.js`) with declarative SQL, pure HTML5/CSS3/Vanilla JS + GSAP, `@whiskeysockets/baileys` (lazy dynamic import only), `@lancedb/lancedb` (Windows local vector fallback), `qrcode`, `zod`. No React, Next.js, Redis, TypeORM, Prisma, Sequelize, or NestJS.
- **Baileys Isolation:** Never statically import `@whiskeysockets/baileys`. Only dynamic `import()` inside `src/infrastructure/channels/baileys-engine.js` is permitted.
- **Database Baseline:** PostgreSQL 18.6 (`server_version_num = 180006`) on `ms_crm_db` (dev) and `ms_crm_test` (test, loopback only). Exactly **37 base tables** across `crm` (20), `wa_engine` (9), and `memory` (8) across migrations `000`–`015` (16 migrations).
- **Migration Ledger:** Stored solely in `COMMENT ON SCHEMA crm` (SHA-256 checksums, advisory lock). Never mutate already-applied migrations (`000`–`015`); add new numbered migrations instead.
- **Isolation & Localization:** Keep `_references/` gitignored and read-only, and keep any external `cognee` instance completely unlinked. UI defaults to Arabic (`ar`, RTL) with English (`en`, LTR) parity.
- **Guardrails:** Every AI/automation reply must pass the Deterministic Final Guard before dispatch.

## Pre-Build Analysis & Verification Workflow

- **REA CLI (`rea`, v7.2.0+):** Before designing or cloning features from `_references/`, run `rea analyze-javascript-application <target> --artifact-format directory --detail summary --evidence_output <scratch-path> --json` (keep Evidence JSON files in scratch, never commit them) and cite `Evidence ID` + `Root SHA-256` in each Spec's `research.md`.
- **Graphify (`graphify`, with `tree-sitter-sql`):** Run `graphify update .` after major milestones/gates and record node/edge/community counts in `PROJECT_MAP.md`.
- **SpecKit (`specify` CLI + `.agents/skills/speckit-*`):** Follow `speckit-specify → speckit-clarify → speckit-plan → speckit-tasks → speckit-analyze → speckit-implement → speckit-converge`.
- **Live Browser Verification:** Start the local server with `MS_CRM_ENV=test MS_CRM_ORIGIN=http://localhost:3000 PORT=3000 HOST=127.0.0.1 node src/main.js` (daemon mode) against seeded `ms_crm_test` (`acme-corp` / `alice@acme.com` / `Password123!`) and visually inspect UI changes with the built-in `browser` subagent.

## Git Branch & Local Sync Workflow

- Never commit or push directly to `main`.
- Always create a task branch off `main` (e.g., `agent/<task-name>`), verify all 81 checks/tests + benchmarks, update `PROJECT_MAP.md` & Graphify, push the branch, and open a PR into `main`.
- Never commit `.env`, `_references/`, `graphify-out/`, or real credentials.
- After PR merge, the owner syncs locally on Windows via `scripts/sync-git.ps1 -Mode pull`.

## Verified Linux / Cloud Commands

Run inside `/home/antigravity/Theeng-expo-Mostafa/ms-crm`:

- **Idempotent Environment Setup:** `bash scripts/setup-dev-linux.sh` (or `bash /home/antigravity/env-setup.sh`)
- **Typecheck (JSDoc):** `npm run check`
- **Full 81-Test Suite:** `npm run test:unit && npm run test:db && npm run test:wa-db && npm run test:http && npm run test:wa-http`
- **DDIA Index Benchmarks:** `npm run verify:ddia && npm run verify:wa-ddia`
- **Quickstart Server & RSS Benchmark:** `npm run verify:quickstart`
- **Two-Tenant Test Seed:** `MS_CRM_ENV=test npm run seed:test`
- **Dev & Test Migrations:** `npm run db:migrate && MS_CRM_ENV=test node scripts/migrate.js`
- **Knowledge Graph Rebuild:** `graphify update .`
- **Database Container Status:** `docker ps --filter name=ms_crm_dev_pg`
