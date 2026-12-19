-- REVIEW CANDIDATE ONLY. Run as approved cluster operator on a new VPS cluster.
-- Set passwords through private operator tooling after creating LOGIN roles; never inline credentials here.
-- Abort if any target role/database already exists. No DROP or overwrite.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_database WHERE datname='hugo_2148_mutable_vps_demo') OR
    EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN
      ('vps_demo_migrator','vps_demo_runtime','vps_demo_auth','vps_demo_team','vps_demo_auth_worker')) THEN
   RAISE EXCEPTION 'MUTABLE_VPS_TARGET_ALREADY_EXISTS'; END IF;
END $$;
CREATE ROLE vps_demo_migrator LOGIN NOINHERIT CREATEROLE NOSUPERUSER NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE vps_demo_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE vps_demo_auth NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE vps_demo_team NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE vps_demo_auth_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE hugo_2148_mutable_vps_demo OWNER vps_demo_migrator;
COMMENT ON DATABASE hugo_2148_mutable_vps_demo IS 'hugotravel-2148-mutable-vps-demo-v1';
REVOKE ALL ON DATABASE hugo_2148_mutable_vps_demo FROM PUBLIC;
GRANT CONNECT ON DATABASE hugo_2148_mutable_vps_demo TO vps_demo_migrator,vps_demo_runtime,vps_demo_auth_worker;
-- Operator then installs PostGIS, applies migration01-24 using exact private approval,
-- revokes CREATEROLE from migrator, and applies the reviewed ACL candidate.
