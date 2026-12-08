-- REVIEW CANDIDATE ONLY. Connect as approved operator to the exact new database.
DO $$ BEGIN
 IF current_database()<>'hugo_2148_mutable_vps_demo' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      <>'hugotravel-2148-mutable-vps-demo-v1' OR
    NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
   RAISE EXCEPTION 'MUTABLE_VPS_EXTENSION_TARGET_REJECTED'; END IF;
END $$;
CREATE EXTENSION IF NOT EXISTS postgis;
GRANT USAGE,CREATE ON SCHEMA public TO vps_demo_migrator;
