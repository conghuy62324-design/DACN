-- REVIEW CANDIDATE ONLY. Exact GPU stage, empty table only; never delete imported geography.
SET ROLE stage_2144_migrator;
BEGIN;
SET LOCAL search_path=public,pg_catalog;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR current_user<>'stage_2144_migrator' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2144-gpu-stage-v1' OR
    to_regclass('public.geographic_anchors') IS NULL OR
    EXISTS(SELECT 1 FROM public.geographic_anchors) THEN
   RAISE EXCEPTION 'GPU_STAGE_GEOGRAPHIC_ROLLBACK_REJECTED'; END IF;
END $$;
DROP TABLE public.geographic_anchors;
DROP FUNCTION public.geographic_anchor_revision();
COMMIT;
RESET ROLE;
