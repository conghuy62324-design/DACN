-- TASK21.42 local demo only. Apply after resource approval and exact identity preflight.
-- The role has no password until a private credential is provisioned separately.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2142_local_demo' OR
  (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2142-local-demo-v1' OR
  current_user<>'local_demo_migrator' THEN RAISE EXCEPTION 'LOCAL_DEMO_WORKER_TARGET_REJECTED'; END IF;
END $$;
CREATE ROLE local_demo_review_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT CONNECT ON DATABASE hugo_2142_local_demo TO local_demo_review_worker;
GRANT USAGE ON SCHEMA public TO local_demo_review_worker;
GRANT SELECT ON public.review_ai_inputs,public.review_ai_targets TO local_demo_review_worker;
GRANT SELECT,UPDATE ON public.review_insight_jobs,public.review_processing_events TO local_demo_review_worker;
GRANT SELECT,INSERT,UPDATE ON public.review_insights,public.review_worker_state TO local_demo_review_worker;
GRANT EXECUTE ON FUNCTION public.queue_place_review_insights(text) TO local_demo_review_worker;
REVOKE ALL ON public.users,public.reviews,public.bookings FROM local_demo_review_worker;
COMMIT;
