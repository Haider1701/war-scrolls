-- Email codes for sign-up verification and password reset.
-- Only the server (service role) touches this table: no policies, no grants to players.
CREATE TABLE IF NOT EXISTS public.auth_email_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (char_length(email) <= 255),
  purpose text NOT NULL CHECK (purpose IN ('signup', 'recovery')),
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ip text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_email_codes_email_idx ON public.auth_email_codes (email, purpose, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_email_codes_ip_idx ON public.auth_email_codes (ip, created_at DESC);
--> statement-breakpoint
ALTER TABLE public.auth_email_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.auth_email_codes FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_email_codes TO service_role;
--> statement-breakpoint
-- Looks up an account by email for the code server. Not callable by players.
CREATE OR REPLACE FUNCTION public.auth_user_for_email(p_email text)
RETURNS TABLE (user_id uuid, confirmed boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.id, u.email_confirmed_at IS NOT NULL
  FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
    AND u.deleted_at IS NULL
  ORDER BY u.created_at
  LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_user_for_email(text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_user_for_email(text) TO service_role;
