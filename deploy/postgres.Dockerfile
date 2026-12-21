# deploy/postgres.Dockerfile
# Pinned official PostgreSQL 18.6 Bookworm + pgvector v0.8.7
# Adheres to DDIA and Spec 001 constraints

FROM postgres:18.6-bookworm

ENV PGVECTOR_VERSION=v0.8.7

RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential \
      git \
      postgresql-server-dev-18 \
      ca-certificates \
    && git clone --depth 1 --branch ${PGVECTOR_VERSION} https://github.com/pgvector/pgvector.git /tmp/pgvector \
    && make -C /tmp/pgvector \
    && make -C /tmp/pgvector install \
    && rm -rf /tmp/pgvector \
    && apt-get purge -y --auto-remove build-essential git postgresql-server-dev-18 \
    && rm -rf /var/lib/apt/lists/*

# Initialization script to enable vector extension by default
RUN echo "CREATE EXTENSION IF NOT EXISTS vector;" > /docker-entrypoint-initdb.d/01_vector.sql
