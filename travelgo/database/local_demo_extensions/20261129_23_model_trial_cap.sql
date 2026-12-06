-- TASK21.42 local demo extension. Apply only after exact DB/sentinel/role preflight.
-- Never apply to protected databases. This file is outside migrations 01-22.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2142_local_demo' OR
  (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2142-local-demo-v1' OR
  current_user<>'local_demo_migrator' THEN RAISE EXCEPTION 'LOCAL_DEMO_TRIAL_TARGET_REJECTED'; END IF;
END $$;
CREATE TABLE agent_reliability.local_model_trial (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 max_calls integer NOT NULL DEFAULT 24 CHECK(max_calls=24),
 used integer NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND 24)
);
INSERT INTO agent_reliability.local_model_trial DEFAULT VALUES;
CREATE TABLE agent_reliability.local_model_claims (
 token uuid PRIMARY KEY,
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION agent_reliability.claim_local_model_trial(p_key bytea,p_token uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_token IS NULL OR NOT EXISTS(SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint=p_key AND key_fingerprint IS NOT NULL) THEN
  RAISE EXCEPTION 'LOCAL_DEMO_TRIAL_CONFIGURATION_REJECTED';
 END IF;
 PERFORM pg_advisory_xact_lock(2141021,24);
 IF EXISTS(SELECT 1 FROM agent_reliability.local_model_claims WHERE token=p_token) THEN RETURN 'REPLAY'; END IF;
 UPDATE agent_reliability.local_model_trial SET used=used+1 WHERE singleton AND used<max_calls RETURNING used INTO n;
 IF n IS NULL THEN RETURN 'LIMIT'; END IF;
 INSERT INTO agent_reliability.local_model_claims(token) VALUES(p_token);
 RETURN 'ACCEPTED';
END $$;
REVOKE ALL ON agent_reliability.local_model_trial,agent_reliability.local_model_claims FROM PUBLIC;
REVOKE ALL ON FUNCTION agent_reliability.claim_local_model_trial(bytea,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agent_reliability.claim_local_model_trial(bytea,uuid) TO agent_state_runtime;
COMMIT;
