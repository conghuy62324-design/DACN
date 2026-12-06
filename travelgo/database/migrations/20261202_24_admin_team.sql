-- TASK21.48-AUTH-C candidate. Unapplied; operator must review exact deployment identity first.
BEGIN;
ALTER TABLE public.user_roles DROP CONSTRAINT user_roles_role_check;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('CUSTOMER','PARTNER','ADMIN','SUPER_ADMIN'));

CREATE TABLE public.platform_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE RESTRICT,
  provisioned_at timestamptz NOT NULL DEFAULT now(),
  approved_reference text NOT NULL CHECK (length(approved_reference) BETWEEN 8 AND 120)
);
CREATE TABLE public.admin_permissions (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN
    ('MANAGE_CUSTOMERS','MANAGE_PARTNERS','MANAGE_HOTELS','APPROVE_HOTELS',
     'MANAGE_BOOKINGS','MANAGE_REVIEWS','MANAGE_TRAVEL_KNOWLEDGE',
     'MANAGE_WEBSITE_CONTENT','VIEW_ANALYTICS','VIEW_AUDIT_LOGS')),
  granted_by uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,permission)
);
CREATE TABLE public.admin_invitations (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 255 AND email = lower(email)),
  permissions text[] NOT NULL CHECK (array_length(permissions,1) BETWEEN 1 AND 10),
  token_hmac bytea NOT NULL UNIQUE CHECK (octet_length(token_hmac)=32),
  invited_by uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  accepted_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  CHECK (NOT (accepted_at IS NOT NULL AND revoked_at IS NOT NULL))
);
CREATE INDEX admin_invitations_email_created ON public.admin_invitations(email,created_at DESC);
CREATE UNIQUE INDEX admin_invitations_one_pending ON public.admin_invitations(email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
REVOKE ALL ON public.platform_owner,public.admin_permissions,public.admin_invitations FROM PUBLIC;
COMMIT;
