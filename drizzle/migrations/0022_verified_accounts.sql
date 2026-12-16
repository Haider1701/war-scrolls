-- New accounts must verify their email before they can use the app.
--
-- Lovable's built-in "confirm email" setting has been confirming every new
-- account straight away, so the app keeps its own list of verified accounts:
--
-- 1) verified_accounts: one row per account that has proved its email.
--    Every account that exists when this runs is added, so nobody already
--    playing is locked out. New accounts get a row only when they enter the
--    6-digit code from our email (or open a sign-in link from their inbox).
-- 2) is_verified_account(): true for the signed-in account if it has a row.
-- 3) A RESTRICTIVE policy on every table in public (and on storage files):
--    signed-in accounts without a row can't read or write anything. Restrictive
--    policies are ANDed with the existing ones, so nothing else changes for
--    verified accounts. The server (service role) is not affected.
--
-- A NEW TABLE added later needs the same policy: call
--   SELECT public.require_verified_account('public.my_table');
-- after enabling RLS on it.

CREATE TABLE IF NOT EXISTS public.verified_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  how text NOT NULL DEFAULT 'code' CHECK (how IN ('existing', 'code', 'link')),
  verified_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE public.verified_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "Users read own verification" ON public.verified_accounts;
--> statement-breakpoint
CREATE POLICY "Users read own verification" ON public.verified_accounts
  FOR SELECT TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint
REVOKE ALL ON public.verified_accounts FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.verified_accounts TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.verified_accounts TO service_role;
--> statement-breakpoint
-- Everyone who already has an account keeps using the app as before.
INSERT INTO public.verified_accounts (user_id, how, verified_at)
SELECT u.id, 'existing', now() FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.is_verified_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.verified_accounts v WHERE v.user_id = auth.uid())
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.is_verified_account() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.is_verified_account() TO anon, authenticated, service_role;
--> statement-breakpoint
-- Marks an account verified. Only the app's server calls this, after a code
-- or a sign-in link has proved the email.
CREATE OR REPLACE FUNCTION public.mark_account_verified(_user_id uuid, _how text)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.verified_accounts (user_id, how)
  VALUES (_user_id, CASE WHEN _how IN ('code', 'link') THEN _how ELSE 'code' END)
  ON CONFLICT (user_id) DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.mark_account_verified(uuid, text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.mark_account_verified(uuid, text) TO service_role;
--> statement-breakpoint
-- Adds the "verified accounts only" policy to one table. Safe to run twice.
CREATE OR REPLACE FUNCTION public.require_verified_account(_table regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  EXECUTE format('DROP POLICY IF EXISTS "Verified accounts only" ON %s', _table);
  EXECUTE format(
    'CREATE POLICY "Verified accounts only" ON %s AS RESTRICTIVE FOR ALL TO authenticated '
    'USING ((SELECT public.is_verified_account())) WITH CHECK ((SELECT public.is_verified_account()))',
    _table);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.require_verified_account(regclass) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Every table in public with row security, except the two auth-code tables
-- (players can't touch auth_email_codes at all, and verified_accounts must stay readable).
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.oid::regclass AS rel
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
      AND c.relname NOT IN ('verified_accounts', 'auth_email_codes')
  LOOP
    PERFORM public.require_verified_account(t.rel);
  END LOOP;
END $$;
--> statement-breakpoint
-- Uploaded files (portraits, maps, handouts) follow the same rule.
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    PERFORM public.require_verified_account('storage.objects'::regclass);
  END IF;
END $$;
--> statement-breakpoint
-- Joining a campaign runs as the database owner, so it checks by itself.
CREATE OR REPLACE FUNCTION public.join_campaign(_code text, _character_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  camp public.campaigns;
  mid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'You need to be signed in to join a campaign.'; END IF;
  IF NOT public.is_verified_account() THEN RAISE EXCEPTION 'Verify your email before joining a campaign.'; END IF;

  SELECT * INTO camp FROM public.campaigns WHERE join_code = upper(trim(_code));
  IF NOT FOUND THEN RAISE EXCEPTION 'No campaign with that code.'; END IF;
  IF camp.dm_user_id = uid THEN RAISE EXCEPTION 'That''s your own campaign.'; END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_members WHERE campaign_id = camp.id AND player_user_id = uid) THEN
    RAISE EXCEPTION 'You already joined this campaign.';
  END IF;
  IF _character_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.characters WHERE id = _character_id AND user_id = uid
  ) THEN
    RAISE EXCEPTION 'That character isn''t yours.';
  END IF;

  INSERT INTO public.campaign_members (campaign_id, player_user_id, character_id, share_sheet_with_dm)
  VALUES (camp.id, uid, _character_id, false)
  RETURNING id INTO mid;
  RETURN mid;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.join_campaign(text, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.join_campaign(text, uuid) TO authenticated;
--> statement-breakpoint
-- The code server treats an account as confirmed only once it is verified here.
CREATE OR REPLACE FUNCTION public.auth_user_for_email(p_email text)
RETURNS TABLE (user_id uuid, confirmed boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.id, EXISTS (SELECT 1 FROM public.verified_accounts v WHERE v.user_id = u.id)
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
