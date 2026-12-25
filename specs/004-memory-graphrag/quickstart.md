# Quickstart Verification — Spec 004 (`004-memory-graphrag`)

## Prerequisites
- PostgreSQL `18.6` (`server_version_num = 180006`) running on `127.0.0.1:5432`
- Node.js `>= 22.0.0`
- Databases `ms_crm_db` and `ms_crm_test` available

## 1. Apply Forward-Only Migrations (`016`–`017`)
```bash
npm run db:migrate
MS_CRM_ENV=test npm run db:migrate
```
Expected: **18 migrations applied (`000`–`017`)** and **40 base tables** (`crm`: 20, `wa_engine`: 9, `memory`: 11).

## 2. Seed Bilingual Test Data (Idempotent)
```bash
MS_CRM_ENV=test npm run seed:test
```
Seeds `acme-corp` (`alice@acme.com` / `Password123!`) and `wayne-enterprises` (`bruce@wayne.com` / `Password123!`) with realistic Arabic & English memory datasets, documents, chunks, graph nodes/edges (including multi-hop paths), pipeline runs, vector outbox rows, session turns with traces, and skills.

## 3. Run Full Verification Suite
```bash
npm run check
npm run test:unit
npm run test:db
npm run test:wa-db
npm run test:http
npm run test:wa-http
npm run test:memory-db
npm run test:memory-http
npm run verify:quickstart
```

Expected:
- `npm run check`: 0 TypeScript/JSDoc errors
- All test suites: 100% passing
- `npm run verify:quickstart`: 40 tables verified, startup RSS `< 80 MB`, zero eager `@lancedb/lancedb` imports, clean SIGTERM shutdown.

## 4. Launch Server for Manual / Browser QA
```bash
MS_CRM_ORIGIN=http://127.0.0.1:3000 PORT=3000 node src/main.js
```
Open `http://127.0.0.1:3000`, sign in with `acme-corp` / `alice@acme.com` / `Password123!`, and visit `/memory/overview`, `/memory/datasets`, `/memory/graph`, `/memory/search`, `/memory/sessions`, `/memory/skills`, and `/memory/integrations`.
