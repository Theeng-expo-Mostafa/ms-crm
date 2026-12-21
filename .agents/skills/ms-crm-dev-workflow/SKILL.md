---
name: ms-crm-dev-workflow
description: Architecture invariants, Git branch/PR sync workflow, and verified Linux/cloud development commands for MS - CRM.
---
# MS - CRM Development Workflow

## Architectural & Data Invariants (Non-Negotiable)

- **Runtime & Language:** Single Node.js 22+ process (`src/main.js`, ~80 MB RSS target), Pure JavaScript ES Modules (`.js`) with strict JSDoc (`checkJs: true`, zero build step).
- **Clean Architecture Dependency Rule:** `Domain → Application/Ports → Infrastructure/Adapters → Web UI` (inward only). Never import frameworks or infrastructure into `src/domain` or `src/application/ports`.
- **Approved Stack:** Hono (`hono`, `@hono/node-server`), `postgres` (`postgres.js`) with declarative SQL, pure HTML5/CSS3/Vanilla JS + GSAP. No React, Next.js, Redis, TypeORM, Prisma, Sequelize, or NestJS.
- **Baileys Isolation:** Never statically import `@whiskeysockets/baileys`. Only dynamic `import()` inside `src/infrastructure/channels/baileys-engine.js` is permitted.
- **Database Baseline:** PostgreSQL 18.6 (`server_version_num = 180006`) on database `ms_crm_db` (dev) and `ms_crm_test` (test, loopback only). Exactly **37 base tables** across `crm` (20), `wa_engine` (9), and `memory` (8).
- **Migration Ledger:** Stored solely in `COMMENT ON SCHEMA crm` (SHA-256 checksums, advisory lock). Do not modify already-applied migration files without explicit owner approval and a reconciliation plan.
- **Isolation & Localization:** Keep `_references/` and any external `cognee` instance untouched/unlinked. UI defaults to Arabic (`ar`, RTL) with English (`en`, LTR) parity.
- **Guardrails:** Every AI/automation reply must pass the Deterministic Final Guard before dispatch.

## Git Branch & Local Sync Workflow

- Never commit or push directly to `main`.
- Always create a task branch off `main` (e.g., `agent/<task-name>`), verify checks/tests, push the branch, and open a PR into `main`.
- Never commit `.env` or real credentials (only `.env.example` is tracked).
- After PR merge, the owner syncs locally on Windows via `scripts/sync-git.ps1 -Mode pull` (and pushes local edits via `-Mode push` or `-Mode sync`).

## Verified Linux / Cloud Commands

Run inside `/home/antigravity/Theeng-expo-Mostafa/ms-crm`:

- **Idempotent Environment Setup:** `bash scripts/setup-dev-linux.sh` (runs `npm ci`, ensures `.env` exists from `.env.example`, runs `ms_crm_dev_pg` using `postgres:18.6-bookworm` on `127.0.0.1:5432`, creates `ms_crm_db` & `ms_crm_test`, migrates both).
- **Typecheck (JSDoc):** `npm run check`
- **Unit Tests:** `npm run test:unit`
- **CRM DB Integration Tests:** `npm run test:db`
- **WA Gateway DB Integration Tests:** `npm run test:wa-db`
- **CRM HTTP / Auth / SSE Tests:** `npm run test:http`
- **WA Gateway HTTP / Webhook / SSRF Tests:** `npm run test:wa-http`
- **DDIA Index Benchmarks:** `npm run verify:ddia` and `npm run verify:wa-ddia`
- **Quickstart Server & RSS Benchmark:** `npm run verify:quickstart`
- **Two-Tenant Test Seed:** `MS_CRM_ENV=test npm run seed:test`
- **Dev Migrations:** `npm run db:migrate` (test DB: `MS_CRM_ENV=test node scripts/migrate.js`)
- **Database Container Status:** `docker ps --filter name=ms_crm_dev_pg`

## Known Baseline Notes

- `src/infrastructure/db/migrations/014_wa_delivery_admin.sql` omits `trg_prevent_wa_audit_logs_truncate`, so `npm run test:wa-db` fails 2 subtests on a fresh DB until the owner approves patching `014` or adding `015`.
- `deploy/postgres.Dockerfile` installs `postgresql-server-dev-18` which can pull PG 18.7; Docker entrypoint tolerates patch drift (`MS_CRM_MIGRATION_STRICT_VERSION=false`), whereas `scripts/migrate.js` and `tests/integration/wa-migrations.test.js` strictly require `180006`.
- `scripts/dev.ps1` sets `MS_CRM_ENV=development` before invoking `scripts/seed-test.js`, which requires `MS_CRM_ENV=test`.
