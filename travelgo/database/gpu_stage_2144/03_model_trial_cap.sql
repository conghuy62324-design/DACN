-- TASK21.45 PREPARED ONLY. Separate later approval and native PostgreSQL tests required.
-- Run once as the approved bootstrap operator after 02_post_migration_acl.sql.
-- The operator temporarily SET ROLE to the NOLOGIN schema owner; no app role gains ownership.
SET ROLE stage_2144_migrator;
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR current_user<>'stage_2144_migrator' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      <>'hugotravel-2144-gpu-stage-v1' OR
    (SELECT count(*) FROM public.schema_migrations)<>24 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_23_auth_email_otp.sql')
      <>'93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_24_admin_team.sql')
      <>'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
    to_regclass('agent_reliability.stage_model_trial') IS NOT NULL THEN
   RAISE EXCEPTION 'GPU_STAGE_MODEL_CAP_TARGET_REJECTED';
 END IF;
END $$;
CREATE TABLE agent_reliability.stage_model_trial (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  max_calls integer NOT NULL DEFAULT 24 CHECK(max_calls=24),
  used integer NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND 24)
);
INSERT INTO agent_reliability.stage_model_trial DEFAULT VALUES;
CREATE TABLE agent_reliability.stage_model_claims (
  token uuid PRIMARY KEY,
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION agent_reliability.claim_stage_model_trial(p_key bytea,p_token uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_token IS NULL OR NOT EXISTS(
   SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint=p_key AND key_fingerprint IS NOT NULL
 ) OR NOT EXISTS(
   SELECT 1 FROM agent_reliability.provider_leases
   WHERE lease_token=p_token AND expires_at>clock_timestamp()
 ) THEN RAISE EXCEPTION 'GPU_STAGE_MODEL_CLAIM_REJECTED'; END IF;
 -- Serialize the durable counter and token check; failures still consume one admission.
 PERFORM 1 FROM agent_reliability.stage_model_trial WHERE singleton FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_reliability.stage_model_claims WHERE token=p_token) THEN RETURN 'REPLAY'; END IF;
 UPDATE agent_reliability.stage_model_trial SET used=used+1
   WHERE singleton AND used<max_calls RETURNING used INTO n;
 IF n IS NULL THEN RETURN 'LIMIT'; END IF;
 INSERT INTO agent_reliability.stage_model_claims(token) VALUES(p_token);
 RETURN 'ACCEPTED';
END $$;
REVOKE ALL ON agent_reliability.stage_model_trial,agent_reliability.stage_model_claims FROM PUBLIC;
REVOKE ALL ON FUNCTION agent_reliability.claim_stage_model_trial(bytea,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agent_reliability.claim_stage_model_trial(bytea,uuid) TO stage_2144_agent_state;
COMMIT;
RESET ROLE;
