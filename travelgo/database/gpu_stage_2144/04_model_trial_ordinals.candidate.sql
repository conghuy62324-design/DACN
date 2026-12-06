-- REVIEW CANDIDATE ONLY. Never apply in TASK21.48-AI-B.
-- Requires approved 03_model_trial_cap.sql and exact isolated GPU-stage identity.
SET ROLE stage_2144_migrator;
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR current_user<>'stage_2144_migrator' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2144-gpu-stage-v1' OR
    (SELECT count(*) FROM public.schema_migrations)<>24 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_23_auth_email_otp.sql')
      <>'93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_24_admin_team.sql')
      <>'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
    to_regclass('agent_reliability.stage_model_claims') IS NULL OR
    to_regprocedure('agent_reliability.claim_stage_model_trial_v2(bytea,uuid,bytea,smallint)') IS NOT NULL THEN
   RAISE EXCEPTION 'GPU_STAGE_MODEL_ORDINAL_TARGET_REJECTED'; END IF;
END $$;
ALTER TABLE agent_reliability.stage_model_claims
 ADD COLUMN request_fingerprint bytea,
 ADD COLUMN call_ordinal smallint,
 ADD CONSTRAINT stage_model_claim_ordinal_pair CHECK ((request_fingerprint IS NULL AND call_ordinal IS NULL) OR
   (octet_length(request_fingerprint)=32 AND call_ordinal IN (1,2)));
CREATE UNIQUE INDEX stage_model_claim_one_ordinal ON agent_reliability.stage_model_claims(request_fingerprint,call_ordinal)
 WHERE request_fingerprint IS NOT NULL;
CREATE FUNCTION agent_reliability.claim_stage_model_trial_v2(p_key bytea,p_token uuid,p_request bytea,p_ordinal smallint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_token IS NULL OR p_request IS NULL OR octet_length(p_request)<>32 OR p_ordinal IS NULL OR p_ordinal NOT IN (1,2) OR
    NOT EXISTS(SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint=p_key AND key_fingerprint IS NOT NULL) OR
    NOT EXISTS(SELECT 1 FROM agent_reliability.provider_leases WHERE lease_token=p_token AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'GPU_STAGE_MODEL_ORDINAL_REJECTED'; END IF;
 PERFORM 1 FROM agent_reliability.stage_model_trial WHERE singleton FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_reliability.stage_model_claims WHERE token=p_token OR
   (request_fingerprint=p_request AND call_ordinal=p_ordinal)) THEN RETURN 'REPLAY'; END IF;
 IF p_ordinal=2 AND NOT EXISTS(SELECT 1 FROM agent_reliability.stage_model_claims WHERE request_fingerprint=p_request AND call_ordinal=1)
 THEN RAISE EXCEPTION 'GPU_STAGE_MODEL_FIRST_CALL_REQUIRED'; END IF;
 UPDATE agent_reliability.stage_model_trial SET used=used+1 WHERE singleton AND used<max_calls RETURNING used INTO n;
 IF n IS NULL THEN RETURN 'LIMIT'; END IF;
 INSERT INTO agent_reliability.stage_model_claims(token,request_fingerprint,call_ordinal) VALUES(p_token,p_request,p_ordinal);
 RETURN 'ACCEPTED';
END $$;
REVOKE ALL ON FUNCTION agent_reliability.claim_stage_model_trial_v2(bytea,uuid,bytea,smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agent_reliability.claim_stage_model_trial_v2(bytea,uuid,bytea,smallint) TO stage_2144_agent_state;
COMMIT;
RESET ROLE;
