-- TASK21.48-AUTH-B: operator-reviewed candidate, not applied to GPU staging.
-- Apply after migrations 01-24 and 02_post_migration_acl.sql, as the cluster operator.
-- The app login role remains NOINHERIT/default-read-only; only transaction-local
-- SET ROLE stage_2144_auth may write the narrow Auth tables/columns.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      <>'hugotravel-2144-gpu-stage-v1' OR
    NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR
    (SELECT count(*) FROM public.schema_migrations)<>24 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261128_22_hotelstay_lock_pilot.sql')
      <>'915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_23_auth_email_otp.sql')
      <>'93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_24_admin_team.sql')
      <>'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
    EXISTS (SELECT 1 FROM pg_roles WHERE rolname='stage_2144_auth') OR
    (SELECT rolinherit FROM pg_roles WHERE rolname='stage_2144_runtime') IS DISTINCT FROM false THEN
   RAISE EXCEPTION 'GPU_STAGE_AUTH_ACL_TARGET_REJECTED';
 END IF;
END $$;
CREATE ROLE stage_2144_auth NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT stage_2144_auth TO stage_2144_runtime;
GRANT USAGE ON SCHEMA public TO stage_2144_auth;
GRANT SELECT ON public.users,public.user_roles,public.web_account_security TO stage_2144_auth;
GRANT INSERT(id,full_name,email,password_hash,phone,role,created_at,updated_at) ON public.users TO stage_2144_auth;
GRANT UPDATE(email_verified_at,password_hash,updated_at) ON public.users TO stage_2144_auth;
GRANT INSERT(id,user_id,role,created_at) ON public.user_roles TO stage_2144_auth;
GRANT INSERT(user_id,status,version,token_version) ON public.web_account_security TO stage_2144_auth;
GRANT UPDATE(token_version,updated_at) ON public.web_account_security TO stage_2144_auth;
GRANT SELECT,INSERT,UPDATE ON public.auth_otp_challenges,public.auth_otp_rate_limits,
  public.auth_password_reset_grants TO stage_2144_auth;

-- Both roles can read existing accounts. Only the Auth role can register a base
-- customer, and it cannot update legacy role or add PARTNER/SUPER_ADMIN rows.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY stage_auth_users_read ON public.users FOR SELECT
  TO stage_2144_runtime,stage_2144_auth USING(true);
CREATE POLICY stage_auth_users_insert ON public.users FOR INSERT
  TO stage_2144_auth WITH CHECK(role='user' AND email_verified_at IS NULL);
CREATE POLICY stage_auth_users_update ON public.users FOR UPDATE
  TO stage_2144_auth USING(true) WITH CHECK(true);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY stage_auth_roles_read ON public.user_roles FOR SELECT
  TO stage_2144_runtime,stage_2144_auth USING(true);
CREATE POLICY stage_auth_roles_insert ON public.user_roles FOR INSERT
  TO stage_2144_auth WITH CHECK(role='CUSTOMER' AND granted_by IS NULL);

-- Deliberately no Hotel/Booking/Trip write, no schema CREATE, no superuser.
COMMIT;
