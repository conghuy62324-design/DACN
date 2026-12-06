-- REVIEW CANDIDATE ONLY. Rollback requires exact target/owner and zero v2 claims; never refund used quota.
SET ROLE stage_2144_migrator;
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR current_user<>'stage_2144_migrator' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2144-gpu-stage-v1' OR
    EXISTS(SELECT 1 FROM agent_reliability.stage_model_claims WHERE request_fingerprint IS NOT NULL)
 THEN RAISE EXCEPTION 'GPU_STAGE_MODEL_ORDINAL_ROLLBACK_REJECTED'; END IF;
END $$;
DROP FUNCTION IF EXISTS agent_reliability.claim_stage_model_trial_v2(bytea,uuid,bytea,smallint);
DROP INDEX IF EXISTS agent_reliability.stage_model_claim_one_ordinal;
ALTER TABLE agent_reliability.stage_model_claims DROP CONSTRAINT IF EXISTS stage_model_claim_ordinal_pair,
 DROP COLUMN IF EXISTS request_fingerprint,DROP COLUMN IF EXISTS call_ordinal;
COMMIT;
RESET ROLE;
