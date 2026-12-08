-- TASK21.48-AUTH-C candidate. Approved operator, new DB only, before migrations 01-24.
DO $$ BEGIN
  IF current_database()<>'hugo_2144_gpu_stage' OR
     (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
       <>'hugotravel-2144-gpu-stage-v1' OR
     NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
    RAISE EXCEPTION 'GPU_STAGE_EXTENSION_TARGET_REJECTED';
  END IF;
END $$;
CREATE EXTENSION postgis;
