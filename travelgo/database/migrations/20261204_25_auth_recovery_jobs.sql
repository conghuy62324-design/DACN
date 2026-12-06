-- Durable password-recovery admission. OTP material is added only by the Auth worker.
-- This migration never applies to the protected exact22 local demo.
CREATE TABLE public.auth_recovery_jobs (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 255),
  email_hmac bytea NOT NULL CHECK (octet_length(email_hmac)=32),
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','LEASED','DONE','FAILED','EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now()+interval '5 minutes'),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  lease_token uuid,
  lease_until timestamptz,
  code_ciphertext bytea,
  code_iv bytea,
  code_tag bytea,
  finished_at timestamptz,
  CHECK ((code_ciphertext IS NULL AND code_iv IS NULL AND code_tag IS NULL) OR
         (code_ciphertext IS NOT NULL AND octet_length(code_ciphertext)>0 AND
          code_iv IS NOT NULL AND octet_length(code_iv)=12 AND
          code_tag IS NOT NULL AND octet_length(code_tag)=16))
);
CREATE INDEX auth_recovery_due ON public.auth_recovery_jobs(state,next_attempt_at,lease_until)
  WHERE state IN ('PENDING','LEASED');
CREATE INDEX auth_recovery_email_recent ON public.auth_recovery_jobs(email_hmac,created_at DESC);
CREATE INDEX auth_recovery_retention ON public.auth_recovery_jobs(finished_at)
  WHERE state IN ('DONE','FAILED','EXPIRED');
CREATE TABLE public.auth_recovery_worker_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  heartbeat_at timestamptz NOT NULL,
  worker_id uuid NOT NULL
);
REVOKE ALL ON public.auth_recovery_jobs,public.auth_recovery_worker_state FROM PUBLIC;
COMMENT ON TABLE public.auth_recovery_jobs IS 'Private Auth-only recovery queue. Email is retained at most 24 hours after terminal state; encrypted OTP material is cleared on terminal state. SMTP is at-least-once, never exactly-once.';
