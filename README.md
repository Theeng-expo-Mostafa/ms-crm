# MS - CRM

Unified AI Agent & WhatsApp CRM architecture built with **Pure Node.js 22 ESM**, **Hono**, and **PostgreSQL 18.6 + pgvector**.

- **Architecture:** Clean Architecture / Ports & Adapters (`src/domain`, `src/application`, `src/infrastructure`, `src/web`)
- **Database:** PostgreSQL 18.6 with transactional schema migrations (`src/infrastructure/db/migrations/`) and `pgvector v0.8.7`
- **Specs:** Spec-driven foundation (`specs/001-foundation-db-shell`, `specs/002-wa-engine-gateway`)
- **Runtime:** Single Node.js PID (`~80MB` target RSS), zero Redis / ORM / React runtime overhead

## Local Setup

1. Copy the safe environment template and replace placeholder values with your local/production settings (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
   On Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Run migrations, typechecks, unit tests, and start:
   ```bash
   npm run db:migrate
   npm run check
   npm run test:unit
   npm start
   ```

## Docker Quickstart

### Build the App Image Directly
```bash
docker build -t ms-crm:local .
```

### Run the Full Stack (PostgreSQL 18.6 + pgvector + MS - CRM)
Set real production secrets in your environment or `.env` first:
- `MS_CRM_DB_PASSWORD`
- `MS_CRM_ORIGIN` (e.g. `https://crm.example.com`)
- `MS_CRM_ACTIVE_KEY_ID` (e.g. `prod-k1`)
- `MS_CRM_ENCRYPTION_KEYS` (JSON map of 32-byte base64/base64url keys, e.g. `{"prod-k1":"<32-byte-base64-key>"}`)

Then start the stack:
```bash
docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --build
```

The container entrypoint (`scripts/docker-entrypoint.js`) automatically runs idempotent transactional migrations on startup (controlled by `MS_CRM_AUTO_MIGRATE=true`) and exposes `GET /health` for Docker health checks.

## Local ↔ Cloud Remote Agent Sync

This repository is configured with LF line-ending normalization (`.gitattributes`, PowerShell scripts kept CRLF) and safe rebase/autostash sync so edits from your local machine and cloud remote agents stay synchronized cleanly.

On Windows PowerShell:
```powershell
# Check status, ahead/behind counts, and any remote cloud-agent branches
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-git.ps1 -Mode status

# Pull latest changes from GitHub (rebase + autostash)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-git.ps1 -Mode pull

# Run checks/tests and push local commits safely
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-git.ps1 -Mode push

# Full bidirectional sync
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-git.ps1 -Mode sync
```

Recommended workflow for cloud remote agents:
1. Run cloud agent tasks on a branch (e.g. `agent/<task-name>`) and open a Pull Request into `main`.
2. GitHub Actions (`.github/workflows/ci.yml`) automatically verifies `npm run check`, `npm run test:unit`, Docker builds (`Dockerfile`, `deploy/Dockerfile`, `deploy/postgres.Dockerfile`), and a live `docker compose` smoke test (`/health`, `/login`, migrations, `pgvector`).
3. Pull merged changes locally with `scripts\sync-git.ps1 -Mode pull`.

## Security Notice

- Real credentials, `.env` files, local databases (`data/`), copyrighted reference books (`docs/books/`), local reference clones (`_references/`), and machine-local knowledge graphs (`graphify-out/`) are excluded via `.gitignore`.
- Generate unique random values for `MS_CRM_DB_PASSWORD` and `MS_CRM_ENCRYPTION_KEYS` before any deployment.
