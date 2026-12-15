-- AI backstory limit (bug 6 in the Ember Chronicle bug review).
-- The free-generation count lived on user_profiles, and players can edit
-- their own profile row, so anyone could set their count back to 0.
-- The count now lives in its own table that players can read but not change.
-- Only consume_backstory_generation() can add to it, and it stops at the
-- free limit of 5. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.ai_backstory_usage (
  user_id uuid PRIMARY KEY,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_backstory_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own backstory usage" ON public.ai_backstory_usage;
CREATE POLICY "Users read own backstory usage" ON public.ai_backstory_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON public.ai_backstory_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_backstory_usage TO authenticated;
GRANT ALL ON public.ai_backstory_usage TO service_role;

-- Adds one generation for the signed-in user and returns the new count,
-- or NULL when they have already used all 5.
CREATE OR REPLACE FUNCTION public.consume_backstory_generation()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_user_id uuid := auth.uid();
  next_used integer;
BEGIN
  IF current_user_id IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  INSERT INTO public.ai_backstory_usage AS u (user_id, used) VALUES (current_user_id, 1)
  ON CONFLICT (user_id) DO UPDATE SET used = u.used + 1, updated_at = now()
  WHERE u.used < 5
  RETURNING used INTO next_used;
  RETURN next_used;
END $$;
REVOKE ALL ON FUNCTION public.consume_backstory_generation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_backstory_generation() TO authenticated;

-- Move existing counts across, then remove the editable column.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'ai_backstory_count') THEN
    INSERT INTO public.ai_backstory_usage AS u (user_id, used)
      SELECT user_id, ai_backstory_count FROM public.user_profiles WHERE ai_backstory_count > 0
      ON CONFLICT (user_id) DO UPDATE SET used = greatest(u.used, EXCLUDED.used);
    ALTER TABLE public.user_profiles DROP COLUMN ai_backstory_count;
  END IF;
END $$;
