-- REVIEW CANDIDATE ONLY (TASK21.56-GEMINI). Run as approved cluster operator on an isolated PostgreSQL/PostGIS instance.
-- Set passwords through private operator tooling after creating LOGIN roles; never inline credentials here.
-- Aborts if target database or any target role already exists. Never modifies or drops existing databases.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'hugo_2156_local_gemini') OR
     EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN (
       'local_gemini_migrator', 'local_gemini_runtime', 'local_gemini_auth',
       'local_gemini_team', 'local_gemini_ai_readonly', 'local_gemini_agent_state'
     )) THEN
    RAISE EXCEPTION 'LOCAL_GEMINI_TARGET_ALREADY_EXISTS';
  END IF;
END $$;

CREATE ROLE local_gemini_migrator LOGIN NOINHERIT CREATEROLE NOSUPERUSER NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE local_gemini_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE local_gemini_auth NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE local_gemini_team NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE local_gemini_ai_readonly LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE local_gemini_agent_state LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

CREATE DATABASE hugo_2156_local_gemini OWNER local_gemini_migrator;
COMMENT ON DATABASE hugo_2156_local_gemini IS 'hugotravel-2156-local-gemini-v1';
REVOKE ALL ON DATABASE hugo_2156_local_gemini FROM PUBLIC;
GRANT CONNECT ON DATABASE hugo_2156_local_gemini TO local_gemini_migrator, local_gemini_runtime, local_gemini_ai_readonly, local_gemini_agent_state;
ALTER ROLE local_gemini_ai_readonly IN DATABASE hugo_2156_local_gemini SET default_transaction_read_only = on;
-- Operator next steps:
-- 1. Connect to hugo_2156_local_gemini as cluster superuser and run:
--    ALTER SCHEMA public OWNER TO local_gemini_migrator;
--    CREATE EXTENSION IF NOT EXISTS postgis;
--    (Do NOT pre-install pgcrypto in public; migration 22 installs pgcrypto inside schema hotel_lock.)
-- 2. Apply exact pinned migrations 01-25 via migrate.js --local-gemini-2156 --include-hotel-lock-pilot --apply (zero edits to migrations 01-25).
-- 3. Apply database/gemini_budget/20261208_26_gemini_budget.candidate.sql (in schema agent_reliability; public.schema_migrations stays at 25).
-- 4. Apply 01_post_migration_acl.candidate.sql to revoke migrator CREATEROLE and bind least-privilege runtime, AI catalog read-only, and durable Gemini quota roles.
