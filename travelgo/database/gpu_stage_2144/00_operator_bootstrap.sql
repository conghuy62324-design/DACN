-- TASK21.45 PREPARED ONLY. Never run without a separate host/database authorization.
-- Run with psql -X -v ON_ERROR_STOP=1 connected to maintenance database postgres
-- as the approved one-time cluster bootstrap operator. Do not use app credentials.
DO $$ BEGIN
  IF current_database() <> 'postgres' OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR
     EXISTS (SELECT 1 FROM pg_database WHERE datname='hugo_2144_gpu_stage') OR
     EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN
       ('stage_2144_migrator','stage_2144_runtime','stage_2144_agent_state','stage_2144_review_worker')) THEN
    RAISE EXCEPTION 'GPU_STAGE_BOOTSTRAP_TARGET_REJECTED';
  END IF;
END $$;

-- LOGIN passwords remain NULL until a private, separately approved provisioning step.
-- CREATEROLE on the migrator is temporary for unchanged migration 22; revoke afterward.
CREATE ROLE stage_2144_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB CREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
CREATE ROLE stage_2144_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
CREATE ROLE stage_2144_agent_state LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
CREATE ROLE stage_2144_review_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
CREATE DATABASE hugo_2144_gpu_stage OWNER stage_2144_migrator TEMPLATE template0;
COMMENT ON DATABASE hugo_2144_gpu_stage IS 'hugotravel-2144-gpu-stage-v1';
REVOKE ALL ON DATABASE hugo_2144_gpu_stage FROM PUBLIC;
GRANT CONNECT ON DATABASE hugo_2144_gpu_stage TO stage_2144_runtime,stage_2144_agent_state,stage_2144_review_worker;

-- Stop this file here. The approved operator installs PostGIS in the new database
-- with 01_operator_extension.sql before the migrator is allowed to run 01-22.
