-- TASK21.45 PREPARED ONLY. Run as approved cluster operator after exact ledger 22/22.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      <>'hugotravel-2144-gpu-stage-v1' OR
    NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR
    (SELECT count(*) FROM public.schema_migrations)<>22 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261128_22_hotelstay_lock_pilot.sql')
      <>'915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f' THEN
   RAISE EXCEPTION 'GPU_STAGE_ACL_TARGET_OR_LEDGER_REJECTED';
 END IF;
END $$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO stage_2144_runtime,stage_2144_agent_state,stage_2144_review_worker;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO stage_2144_runtime;
GRANT SELECT ON public.schema_migrations TO stage_2144_agent_state;
ALTER ROLE stage_2144_runtime IN DATABASE hugo_2144_gpu_stage SET default_transaction_read_only=on;

REVOKE ALL ON SCHEMA agent_reliability FROM PUBLIC,stage_2144_runtime,stage_2144_review_worker;
REVOKE ALL ON ALL TABLES IN SCHEMA agent_reliability FROM PUBLIC,stage_2144_runtime,stage_2144_agent_state,stage_2144_review_worker;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA agent_reliability FROM PUBLIC,stage_2144_runtime,stage_2144_review_worker;
GRANT USAGE ON SCHEMA agent_reliability TO stage_2144_agent_state;
GRANT EXECUTE ON FUNCTION agent_reliability.consume(bytea,bytea,bytea),
  agent_reliability.claim_provider(bytea,uuid,uuid),
  agent_reliability.finish_provider(bytea,smallint,uuid,uuid) TO stage_2144_agent_state;

-- Review Worker: only published/sanitized input and bounded queue/insight state.
GRANT SELECT ON public.review_ai_inputs,public.review_ai_targets TO stage_2144_review_worker;
GRANT SELECT,UPDATE ON public.review_insight_jobs,public.review_processing_events TO stage_2144_review_worker;
GRANT SELECT,INSERT,UPDATE ON public.review_insights,public.review_worker_state TO stage_2144_review_worker;
GRANT EXECUTE ON FUNCTION public.queue_place_review_insights(text) TO stage_2144_review_worker;
REVOKE ALL ON public.users,public.reviews,public.bookings FROM stage_2144_review_worker;
REVOKE ALL ON SCHEMA hotel_lock FROM PUBLIC,stage_2144_runtime,stage_2144_agent_state,stage_2144_review_worker;

-- Migration 22 needed temporary CREATEROLE. No app/Agent/Worker role may inherit it.
ALTER ROLE stage_2144_migrator NOCREATEROLE NOLOGIN;
COMMIT;
