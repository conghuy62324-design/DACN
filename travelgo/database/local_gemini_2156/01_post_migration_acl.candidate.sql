-- REVIEW CANDIDATE ONLY (TASK21.56-GEMINI). Apply as cluster superuser on hugo_2156_local_gemini
-- after exact migrations 01-25 and database/gemini_budget/20261208_26_gemini_budget.candidate.sql.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'hugo_2156_local_gemini' OR
     (SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database())
       <> 'hugotravel-2156-local-gemini-v1' OR
     NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) OR
     (SELECT count(*) FROM public.schema_migrations) <> 25 OR
     (SELECT checksum FROM public.schema_migrations WHERE filename = '20261128_22_hotelstay_lock_pilot.sql')
       <> '915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f' OR
     (SELECT checksum FROM public.schema_migrations WHERE filename = '20261202_23_auth_email_otp.sql')
       <> '93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
     (SELECT checksum FROM public.schema_migrations WHERE filename = '20261202_24_admin_team.sql')
       <> 'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
     (SELECT checksum FROM public.schema_migrations WHERE filename = '20261204_25_auth_recovery_jobs.sql')
       <> '7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9' OR
     to_regprocedure('agent_reliability.reserve_gemini_call(bytea,bytea,bytea,integer)') IS NULL OR
     to_regprocedure('agent_reliability.record_gemini_usage(bytea,bytea,bytea,integer,integer)') IS NULL OR
     (SELECT rolinherit FROM pg_roles WHERE rolname = 'local_gemini_runtime') IS DISTINCT FROM false OR
     (SELECT rolinherit FROM pg_roles WHERE rolname = 'local_gemini_ai_readonly') IS DISTINCT FROM false OR
     (SELECT rolinherit FROM pg_roles WHERE rolname = 'local_gemini_agent_state') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'LOCAL_GEMINI_ACL_TARGET_REJECTED';
  END IF;
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA agent_reliability FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA agent_reliability FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA agent_reliability FROM PUBLIC;

-- 1. Website runtime, Auth, and Admin Team roles (no agent_reliability or hotel_lock access)
GRANT USAGE ON SCHEMA public TO local_gemini_runtime, local_gemini_auth, local_gemini_team;
GRANT local_gemini_auth, local_gemini_team TO local_gemini_runtime;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO local_gemini_runtime;
REVOKE SELECT ON public.auth_otp_challenges, public.auth_otp_rate_limits,
  public.auth_password_reset_grants, public.admin_invitations,
  public.auth_recovery_jobs, public.auth_recovery_worker_state FROM local_gemini_runtime;
GRANT SELECT(user_id, purpose, consumed_at, revoked_at, expires_at, id)
  ON public.auth_otp_challenges TO local_gemini_runtime;
GRANT SELECT(id, email, permissions, invited_by, expires_at, created_at, accepted_at, accepted_by, revoked_at)
  ON public.admin_invitations TO local_gemini_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.businesses, public.business_members, public.partner_applications,
  public.places, public.tours, public.tour_places, public.tickets, public.blog_posts,
  public.hotel_profiles, public.hotel_addresses, public.hotel_media,
  public.hotel_room_types, public.hotel_rate_plans, public.hotel_rate_calendar,
  public.hotel_room_inventory, public.hotel_room_allocations, public.hotel_promotions,
  public.bookings, public.booking_status_history, public.hotel_booking_stays, public.hotel_booking_items,
  public.reviews, public.review_reports, public.hotel_review_stays, public.partner_review_replies,
  public.trip_sessions, public.cms_documents, public.cms_revisions, public.cms_featured_hotels,
  public.web_media, public.web_notifications, public.audit_logs, public.user_favorites,
  public.user_telemetry_consents, public.user_events,
  public.customer_memory_settings, public.customer_travel_preferences,
  public.verified_travel_knowledge,
  public.language_learning_settings, public.personal_language_mappings,
  public.shared_language_lexicon, public.language_contributions,
  public.language_feedback_events, public.language_lexicon_versions,
  public.recommendation_requests, public.recommendation_candidates,
  public.recommendation_impressions, public.recommendation_visible_impressions
  TO local_gemini_runtime;
GRANT INSERT(id, user_id, role, granted_by, created_at), DELETE ON public.user_roles TO local_gemini_runtime;
GRANT INSERT(id, full_name, email, password_hash, phone, role, created_at, updated_at) ON public.users TO local_gemini_runtime;
GRANT UPDATE(full_name, phone, avatar_url, bio, password_hash, role, updated_at) ON public.users TO local_gemini_runtime;
GRANT INSERT(user_id, status, version, token_version) ON public.web_account_security TO local_gemini_runtime;
GRANT UPDATE(status, status_reason, version, token_version, updated_at) ON public.web_account_security TO local_gemini_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO local_gemini_runtime;

GRANT SELECT ON public.users, public.user_roles, public.web_account_security TO local_gemini_auth;
GRANT INSERT(id, full_name, email, password_hash, phone, role, created_at, updated_at) ON public.users TO local_gemini_auth;
GRANT UPDATE(email_verified_at, password_hash, updated_at) ON public.users TO local_gemini_auth;
GRANT INSERT(id, user_id, role, created_at) ON public.user_roles TO local_gemini_auth;
GRANT INSERT(user_id, status, version, token_version) ON public.web_account_security TO local_gemini_auth;
GRANT UPDATE(token_version, updated_at) ON public.web_account_security TO local_gemini_auth;
GRANT SELECT, INSERT, UPDATE ON public.auth_otp_challenges, public.auth_otp_rate_limits,
  public.auth_password_reset_grants TO local_gemini_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_recovery_jobs TO local_gemini_auth;
GRANT SELECT, INSERT, UPDATE ON public.auth_recovery_worker_state TO local_gemini_auth;

ALTER TABLE public.auth_recovery_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY local_gemini_auth_recovery_jobs ON public.auth_recovery_jobs FOR ALL TO local_gemini_auth
  USING (true) WITH CHECK (true);
ALTER TABLE public.auth_recovery_worker_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY local_gemini_auth_recovery_worker ON public.auth_recovery_worker_state FOR ALL TO local_gemini_auth
  USING (true) WITH CHECK (true);

GRANT SELECT ON public.users, public.user_roles, public.web_account_security, public.platform_owner,
  public.admin_permissions, public.admin_invitations, public.auth_otp_challenges TO local_gemini_team;
GRANT UPDATE(updated_at) ON public.users TO local_gemini_team;
GRANT INSERT, UPDATE ON public.admin_invitations TO local_gemini_team;
GRANT SELECT, INSERT, DELETE ON public.admin_permissions TO local_gemini_team;
GRANT INSERT(id, user_id, role, granted_by, created_at), DELETE ON public.user_roles TO local_gemini_team;
GRANT INSERT(user_id, token_version) ON public.web_account_security TO local_gemini_team;
GRANT UPDATE(token_version, updated_at) ON public.web_account_security TO local_gemini_team;
GRANT UPDATE(revoked_at) ON public.auth_otp_challenges TO local_gemini_team;
GRANT INSERT ON public.audit_logs TO local_gemini_team;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY local_gemini_roles_read ON public.user_roles FOR SELECT
  TO local_gemini_runtime, local_gemini_auth, local_gemini_team USING (true);
CREATE POLICY local_gemini_roles_runtime_insert ON public.user_roles FOR INSERT
  TO local_gemini_runtime WITH CHECK (role IN ('CUSTOMER', 'PARTNER'));
CREATE POLICY local_gemini_roles_runtime_delete ON public.user_roles FOR DELETE
  TO local_gemini_runtime USING (role IN ('CUSTOMER', 'PARTNER'));
CREATE POLICY local_gemini_roles_auth_insert ON public.user_roles FOR INSERT
  TO local_gemini_auth WITH CHECK (role = 'CUSTOMER' AND granted_by IS NULL);
CREATE POLICY local_gemini_roles_team_insert ON public.user_roles FOR INSERT
  TO local_gemini_team WITH CHECK (role = 'ADMIN');
CREATE POLICY local_gemini_roles_team_delete ON public.user_roles FOR DELETE
  TO local_gemini_team USING (role = 'ADMIN');

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY local_gemini_users_read ON public.users FOR SELECT
  TO local_gemini_runtime, local_gemini_auth, local_gemini_team USING (true);
CREATE POLICY local_gemini_users_auth_insert ON public.users FOR INSERT
  TO local_gemini_auth WITH CHECK (role = 'user' AND email_verified_at IS NULL);
CREATE POLICY local_gemini_users_runtime_insert ON public.users FOR INSERT
  TO local_gemini_runtime WITH CHECK (role = 'user');
CREATE POLICY local_gemini_users_auth_update ON public.users FOR UPDATE
  TO local_gemini_auth USING (true) WITH CHECK (role IN ('user', 'partner'));
CREATE POLICY local_gemini_users_runtime_update ON public.users FOR UPDATE
  TO local_gemini_runtime USING (true) WITH CHECK (role IN ('user', 'partner'));
CREATE POLICY local_gemini_users_team_lock ON public.users FOR UPDATE
  TO local_gemini_team USING (role IN ('user', 'partner')) WITH CHECK (role IN ('user', 'partner'));

-- 2. Dedicated AI Catalog Read-Only Role: zero writes, zero PII/auth/booking/raw-review comment access
GRANT USAGE ON SCHEMA public TO local_gemini_ai_readonly;
GRANT SELECT ON public.places, public.tours, public.tour_places,
  public.hotel_profiles, public.hotel_addresses, public.hotel_media,
  public.hotel_room_types, public.hotel_rate_plans, public.hotel_rate_calendar,
  public.hotel_room_inventory, public.hotel_promotions,
  public.verified_travel_knowledge, public.travel_web_sources, public.travel_web_candidates,
  public.review_ai_targets, public.review_ai_inputs, public.review_insight_jobs, public.review_insights,
  public.spatial_ref_sys, public.schema_migrations
  TO local_gemini_ai_readonly;
GRANT SELECT(id, name, type, status) ON public.businesses TO local_gemini_ai_readonly;
GRANT SELECT(target_id, target_type, moderation_status, rating) ON public.reviews TO local_gemini_ai_readonly;
ALTER ROLE local_gemini_ai_readonly IN DATABASE hugo_2156_local_gemini SET default_transaction_read_only = on;

-- 3. Dedicated Durable PostgreSQL Quota & Gemini Budget Role: SECURITY DEFINER RPCs + ledger verification only
GRANT USAGE ON SCHEMA public TO local_gemini_agent_state;
GRANT SELECT ON public.schema_migrations TO local_gemini_agent_state;
GRANT USAGE ON SCHEMA agent_reliability TO local_gemini_agent_state;
GRANT EXECUTE ON FUNCTION
  agent_reliability.consume(bytea, bytea, bytea),
  agent_reliability.claim_provider(bytea, uuid, uuid),
  agent_reliability.finish_provider(bytea, smallint, uuid, uuid),
  agent_reliability.reserve_gemini_call(bytea, bytea, bytea, integer),
  agent_reliability.record_gemini_usage(bytea, bytea, bytea, integer, integer)
  TO local_gemini_agent_state;

ALTER ROLE local_gemini_migrator NOCREATEROLE;
COMMIT;
