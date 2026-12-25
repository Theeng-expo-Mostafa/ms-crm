#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "[setup] Working directory: $REPO_ROOT"

# 1. Install Node.js dependencies deterministically
npm ci

# 2. Create local .env from safe template if missing (never overwrite existing .env)
if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "[setup] Created .env from .env.example"
fi

# 3. Ensure local PostgreSQL 18.6 (180006) container is running when Docker is available
CONTAINER_NAME="ms_crm_dev_pg"
PG_IMAGE="postgres:18.6-bookworm"

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  if docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
    if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
      echo "[setup] Starting existing container $CONTAINER_NAME..."
      docker start "$CONTAINER_NAME" >/dev/null
    else
      echo "[setup] Container $CONTAINER_NAME is already running."
    fi
  elif ! bash -c 'echo >/dev/tcp/127.0.0.1/5432' >/dev/null 2>&1; then
    echo "[setup] Launching $CONTAINER_NAME ($PG_IMAGE) on 127.0.0.1:5432..."
    docker run -d --name "$CONTAINER_NAME" --restart unless-stopped \
      -e POSTGRES_USER=postgres \
      -e POSTGRES_PASSWORD=postgres \
      -e POSTGRES_HOST_AUTH_METHOD=trust \
      -e POSTGRES_DB=ms_crm_db \
      -p 127.0.0.1:5432:5432 \
      "$PG_IMAGE" >/dev/null
  else
    echo "[setup] Port 127.0.0.1:5432 is already accepting connections; skipping Docker container launch."
  fi

  if docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
    for i in $(seq 1 30); do
      if docker exec "$CONTAINER_NAME" pg_isready -U postgres >/dev/null 2>&1; then
        echo "[setup] PostgreSQL ready on attempt $i."
        break
      fi
      if [ "$i" -eq 30 ]; then
        echo "[setup] ERROR: PostgreSQL container $CONTAINER_NAME did not become ready in 30s." >&2
        exit 1
      fi
      sleep 1
    done

    for db in ms_crm_db ms_crm_test; do
      if ! docker exec "$CONTAINER_NAME" psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${db}';" | grep -qx 1; then
        echo "[setup] Creating database ${db}..."
        docker exec "$CONTAINER_NAME" createdb -U postgres "$db"
      fi
    done

    pg_ver="$(docker exec "$CONTAINER_NAME" psql -U postgres -tAc "SELECT current_setting('server_version_num')::int;")"
    echo "[setup] PostgreSQL server_version_num: $pg_ver"
  fi
else
  echo "[setup] Docker is not available; expecting PostgreSQL 18.6 to be running on 127.0.0.1:5432."
fi

# 4. Run idempotent transactional migrations on both dev and test databases
npm run db:migrate
MS_CRM_ENV=test node scripts/migrate.js

echo "[setup] MS - CRM Linux/cloud development environment is ready."
