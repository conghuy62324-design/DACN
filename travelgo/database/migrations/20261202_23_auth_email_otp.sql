-- TASK21.48-AUTH-B. Apply only under an exact reviewed deployment identity.
-- Existing protected databases and the 22-migration local demo remain outside this rollout.
-- Stage identity, role ACL, backup/restore and operator approval are separate requirements.
BEGIN;
ALTER TABLE public.users ADD COLUMN email_verified_at timestamptz;

CREATE TABLE public.auth_otp_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('registration','login','password_reset')),
  session_version integer NOT NULL DEFAULT 0,
  code_hmac bytea NOT NULL CHECK (octet_length(code_hmac)=32),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX auth_otp_user_purpose ON public.auth_otp_challenges(user_id,purpose,created_at DESC);
CREATE INDEX auth_otp_expiry ON public.auth_otp_challenges(expires_at);

CREATE TABLE public.auth_otp_rate_limits (
  key_hmac bytea PRIMARY KEY CHECK (octet_length(key_hmac)=32),
  window_start timestamptz NOT NULL,
  event_count integer NOT NULL CHECK (event_count BETWEEN 0 AND 100000)
);

CREATE TABLE public.auth_password_reset_grants (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_version integer NOT NULL,
  grant_hmac bytea NOT NULL CHECK (octet_length(grant_hmac)=32),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);
CREATE INDEX auth_reset_grants_user ON public.auth_password_reset_grants(user_id,created_at DESC);

-- No legacy user is marked verified without mailbox evidence. No PUBLIC grants.
REVOKE ALL ON public.auth_otp_challenges,public.auth_otp_rate_limits,public.auth_password_reset_grants FROM PUBLIC;
COMMIT;
