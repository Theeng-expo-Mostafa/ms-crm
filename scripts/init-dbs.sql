-- scripts/init-dbs.sql
-- إنشاء قواعد البيانات الثلاث لنظام MS - CRM

SELECT 'CREATE DATABASE vocero_db' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vocero_db')\gexec
SELECT 'CREATE DATABASE openwa_db' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'openwa_db')\gexec
SELECT 'CREATE DATABASE cognee_db' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cognee_db')\gexec

\c cognee_db
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension not compiled in embedded Windows binary; using LanceDB vector store locally.';
END $$;
