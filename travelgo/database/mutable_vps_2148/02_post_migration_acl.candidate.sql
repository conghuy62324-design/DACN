-- REVIEW CANDIDATE ONLY. Apply as cluster operator after exact migrations01-24.
-- Table-scoped commercial grants; Auth and team privilege writes use separate NOLOGIN roles.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hugo_2148_mutable_vps_demo' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      <>'hugotravel-2148-mutable-vps-demo-v1' OR
    NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR
    (SELECT count(*) FROM public.schema_migrations)<>25 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_23_auth_email_otp.sql')
      <>'93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_24_admin_team.sql')
      <>'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261204_25_auth_recovery_jobs.sql')
      <>'7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9' OR
    (SELECT rolinherit FROM pg_roles WHERE rolname='vps_demo_runtime') IS DISTINCT FROM false THEN
   RAISE EXCEPTION 'MUTABLE_VPS_ACL_TARGET_REJECTED'; END IF;
END $$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO vps_demo_runtime,vps_demo_auth,vps_demo_team;
GRANT vps_demo_auth,vps_demo_team TO vps_demo_runtime;
GRANT vps_demo_auth TO vps_demo_auth_worker;

-- Runtime reads approved business state but cannot read OTP HMACs or invitation digests.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO vps_demo_runtime;
REVOKE SELECT ON public.auth_otp_challenges,public.auth_otp_rate_limits,
  public.auth_password_reset_grants,public.admin_invitations,
  public.auth_recovery_jobs,public.auth_recovery_worker_state FROM vps_demo_runtime;
GRANT SELECT(user_id,purpose,consumed_at,revoked_at,expires_at,id)
  ON public.auth_otp_challenges TO vps_demo_runtime;
GRANT SELECT(id,email,permissions,invited_by,expires_at,created_at,accepted_at,accepted_by,revoked_at)
  ON public.admin_invitations TO vps_demo_runtime;

-- Explicit business write surfaces used by existing Hotel, Partner, Booking, Trip and CMS services.
GRANT SELECT,INSERT,UPDATE,DELETE ON public.businesses,public.business_members,public.partner_applications,
  public.places,public.tours,public.tour_places,public.tickets,public.blog_posts,
  public.hotel_profiles,public.hotel_addresses,public.hotel_media,
  public.hotel_room_types,public.hotel_rate_plans,public.hotel_rate_calendar,
  public.hotel_room_inventory,public.hotel_room_allocations,public.hotel_promotions,
  public.bookings,public.booking_status_history,public.hotel_booking_stays,public.hotel_booking_items,
  public.reviews,public.review_reports,public.hotel_review_stays,public.partner_review_replies,
  public.trip_sessions,public.cms_documents,public.cms_revisions,public.cms_featured_hotels,
  public.web_media,public.web_notifications,public.audit_logs,public.user_favorites,
  public.user_telemetry_consents,public.user_events,
  public.customer_memory_settings,public.customer_travel_preferences,
  public.recommendation_requests,public.recommendation_candidates,
  public.recommendation_impressions,public.recommendation_visible_impressions
  TO vps_demo_runtime;
GRANT INSERT(id,user_id,role,granted_by,created_at),DELETE ON public.user_roles TO vps_demo_runtime;
GRANT UPDATE(full_name,phone,avatar_url,bio,password_hash,role,updated_at) ON public.users TO vps_demo_runtime;
GRANT INSERT(user_id,status,version,token_version) ON public.web_account_security TO vps_demo_runtime;
GRANT UPDATE(status,status_reason,version,token_version,updated_at) ON public.web_account_security TO vps_demo_runtime;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO vps_demo_runtime;

-- Registration, OTP and password reset are confined to the Auth role.
GRANT SELECT ON public.users,public.user_roles,public.web_account_security TO vps_demo_auth;
GRANT INSERT(id,full_name,email,password_hash,phone,role,created_at,updated_at) ON public.users TO vps_demo_auth;
GRANT UPDATE(email_verified_at,password_hash,updated_at) ON public.users TO vps_demo_auth;
GRANT INSERT(id,user_id,role,created_at) ON public.user_roles TO vps_demo_auth;
GRANT INSERT(user_id,status,version,token_version) ON public.web_account_security TO vps_demo_auth;
GRANT UPDATE(token_version,updated_at) ON public.web_account_security TO vps_demo_auth;
GRANT SELECT,INSERT,UPDATE ON public.auth_otp_challenges,public.auth_otp_rate_limits,
  public.auth_password_reset_grants TO vps_demo_auth;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.auth_recovery_jobs TO vps_demo_auth;
GRANT SELECT,INSERT,UPDATE ON public.auth_recovery_worker_state TO vps_demo_auth;

ALTER TABLE public.auth_recovery_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY vps_auth_recovery_jobs ON public.auth_recovery_jobs FOR ALL TO vps_demo_auth
  USING (true) WITH CHECK (true);
ALTER TABLE public.auth_recovery_worker_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY vps_auth_recovery_worker ON public.auth_recovery_worker_state FOR ALL TO vps_demo_auth
  USING (true) WITH CHECK (true);

-- Admin membership is only written after the application switches to the team role.
GRANT SELECT ON public.users,public.user_roles,public.web_account_security,public.platform_owner,
  public.admin_permissions,public.admin_invitations,public.auth_otp_challenges TO vps_demo_team;
-- PostgreSQL SELECT FOR UPDATE requires an UPDATE privilege and an UPDATE RLS policy.
-- Invitation acceptance locks the verified user; grant only the non-security timestamp column.
GRANT UPDATE(updated_at) ON public.users TO vps_demo_team;
GRANT INSERT,UPDATE ON public.admin_invitations TO vps_demo_team;
GRANT SELECT,INSERT,DELETE ON public.admin_permissions TO vps_demo_team;
GRANT INSERT(id,user_id,role,granted_by,created_at),DELETE ON public.user_roles TO vps_demo_team;
GRANT INSERT(user_id,token_version) ON public.web_account_security TO vps_demo_team;
GRANT UPDATE(token_version,updated_at) ON public.web_account_security TO vps_demo_team;
GRANT UPDATE(revoked_at) ON public.auth_otp_challenges TO vps_demo_team;
GRANT INSERT ON public.audit_logs TO vps_demo_team;

-- Prevent direct runtime/team SQL from granting SUPER_ADMIN through user_roles.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY vps_roles_read ON public.user_roles FOR SELECT
  TO vps_demo_runtime,vps_demo_auth,vps_demo_team USING(true);
CREATE POLICY vps_roles_runtime_insert ON public.user_roles FOR INSERT
  TO vps_demo_runtime WITH CHECK(role IN ('CUSTOMER','PARTNER'));
CREATE POLICY vps_roles_runtime_delete ON public.user_roles FOR DELETE
  TO vps_demo_runtime USING(role IN ('CUSTOMER','PARTNER'));
CREATE POLICY vps_roles_auth_insert ON public.user_roles FOR INSERT
  TO vps_demo_auth WITH CHECK(role='CUSTOMER' AND granted_by IS NULL);
CREATE POLICY vps_roles_team_insert ON public.user_roles FOR INSERT
  TO vps_demo_team WITH CHECK(role='ADMIN');
CREATE POLICY vps_roles_team_delete ON public.user_roles FOR DELETE
  TO vps_demo_team USING(role='ADMIN');

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY vps_users_read ON public.users FOR SELECT
  TO vps_demo_runtime,vps_demo_auth,vps_demo_team USING(true);
CREATE POLICY vps_users_auth_insert ON public.users FOR INSERT
  TO vps_demo_auth WITH CHECK(role='user' AND email_verified_at IS NULL);
CREATE POLICY vps_users_auth_update ON public.users FOR UPDATE
  TO vps_demo_auth USING(true) WITH CHECK(role IN ('user','partner'));
CREATE POLICY vps_users_runtime_update ON public.users FOR UPDATE
  TO vps_demo_runtime USING(true) WITH CHECK(role IN ('user','partner'));
CREATE POLICY vps_users_team_lock ON public.users FOR UPDATE
  TO vps_demo_team USING(role IN ('user','partner')) WITH CHECK(role IN ('user','partner'));

-- Privileged role setup is temporary. Operator revokes CREATEROLE after migration22.
ALTER ROLE vps_demo_migrator NOCREATEROLE;
COMMIT;
