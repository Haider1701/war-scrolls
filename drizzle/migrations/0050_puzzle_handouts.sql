-- Puzzle handouts: a riddle or lock on a handout that players solve by typing the answer.
-- The right answers live in a table only the DM can read. Players send guesses through
-- solve_handout(), which checks the guess on the server and, when it is right, reveals the
-- next handout the DM chose.

CREATE OR REPLACE FUNCTION public.puzzle_norm(_t text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(_t, '')), '[^[:alnum:][:space:]]', '', 'g'), '\s+', ' ', 'g'));
$$;
GRANT EXECUTE ON FUNCTION public.puzzle_norm(text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.handout_locks (
  handout_id uuid PRIMARY KEY REFERENCES public.handouts(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'answer' CHECK (kind IN ('answer', 'code')),
  answers text[] NOT NULL CHECK (cardinality(answers) BETWEEN 1 AND 10),
  hint text CHECK (hint IS NULL OR char_length(hint) <= 500),
  unlocks_handout_id uuid REFERENCES public.handouts(id) ON DELETE SET NULL,
  solved_at timestamptz,
  solved_by uuid,
  solved_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (unlocks_handout_id IS NULL OR unlocks_handout_id <> handout_id)
);
CREATE INDEX IF NOT EXISTS idx_handout_locks_campaign ON public.handout_locks(campaign_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.handout_locks TO authenticated;
GRANT ALL ON public.handout_locks TO service_role;
REVOKE ALL ON public.handout_locks FROM anon;
ALTER TABLE public.handout_locks ENABLE ROW LEVEL SECURITY;

-- The lock, its handout and the handout it opens must all be in the same campaign.
CREATE OR REPLACE FUNCTION public.handout_lock_fits(_campaign_id uuid, _handout_id uuid, _unlocks uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.handouts h WHERE h.id = _handout_id AND h.campaign_id = _campaign_id)
     AND (_unlocks IS NULL OR EXISTS (SELECT 1 FROM public.handouts h WHERE h.id = _unlocks AND h.campaign_id = _campaign_id));
$$;
REVOKE EXECUTE ON FUNCTION public.handout_lock_fits(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handout_lock_fits(uuid, uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "DM manages handout locks" ON public.handout_locks;
CREATE POLICY "DM manages handout locks" ON public.handout_locks FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id) AND public.handout_lock_fits(campaign_id, handout_id, unlocks_handout_id));

-- Keep answers tidy so the server compares like with like.
CREATE OR REPLACE FUNCTION public.handout_locks_tidy()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.answers := ARRAY(SELECT DISTINCT public.puzzle_norm(a) FROM unnest(NEW.answers) a WHERE public.puzzle_norm(a) <> '' AND char_length(a) <= 200);
  IF cardinality(NEW.answers) = 0 THEN RAISE EXCEPTION 'A puzzle needs at least one answer' USING ERRCODE = '23514'; END IF;
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND NEW.answers IS DISTINCT FROM OLD.answers THEN
    NEW.solved_at := NULL; NEW.solved_by := NULL; NEW.solved_by_name := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_handout_locks_tidy ON public.handout_locks;
CREATE TRIGGER trg_handout_locks_tidy BEFORE INSERT OR UPDATE ON public.handout_locks
  FOR EACH ROW EXECUTE FUNCTION public.handout_locks_tidy();

CREATE TABLE IF NOT EXISTS public.handout_guesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handout_id uuid NOT NULL REFERENCES public.handouts(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  player_name text NOT NULL,
  guess text NOT NULL CHECK (char_length(guess) <= 200),
  correct boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_handout_guesses_handout ON public.handout_guesses(handout_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_handout_guesses_user ON public.handout_guesses(user_id, created_at DESC);
GRANT SELECT, DELETE ON public.handout_guesses TO authenticated;
GRANT ALL ON public.handout_guesses TO service_role;
REVOKE ALL ON public.handout_guesses FROM anon;
ALTER TABLE public.handout_guesses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM reads puzzle guesses" ON public.handout_guesses;
CREATE POLICY "DM reads puzzle guesses" ON public.handout_guesses FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM clears puzzle guesses" ON public.handout_guesses;
CREATE POLICY "DM clears puzzle guesses" ON public.handout_guesses FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- Can this person read this handout right now? (Same rule as the handouts table.)
CREATE OR REPLACE FUNCTION public.can_see_handout(_handout_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.handouts h
    WHERE h.id = _handout_id
      AND (public.is_campaign_dm(h.campaign_id)
           OR (h.is_revealed AND public.is_campaign_member(h.campaign_id)
               AND (h.recipient_ids IS NULL OR auth.uid() = ANY(h.recipient_ids))))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_see_handout(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_handout(uuid) TO authenticated;

-- What a player may know about the puzzles on handouts they can see: never the answers.
CREATE OR REPLACE FUNCTION public.handout_puzzles(_campaign_ids uuid[])
RETURNS TABLE (handout_id uuid, kind text, hint text, solved boolean, solved_by_name text, my_tries integer, answer_length integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.handout_id, l.kind, l.hint, l.solved_at IS NOT NULL, l.solved_by_name,
         (SELECT count(*)::int FROM public.handout_guesses g WHERE g.handout_id = l.handout_id AND g.user_id = auth.uid()),
         CASE WHEN l.kind = 'code' THEN char_length(l.answers[1]) END
  FROM public.handout_locks l
  WHERE l.campaign_id = ANY(_campaign_ids) AND public.can_see_handout(l.handout_id)
  LIMIT 500;
$$;
REVOKE EXECUTE ON FUNCTION public.handout_puzzles(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handout_puzzles(uuid[]) TO authenticated;

-- Try an answer. Right: the puzzle is marked solved and the next handout is revealed.
CREATE OR REPLACE FUNCTION public.solve_handout(_handout_id uuid, _guess text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  lk public.handout_locks%ROWTYPE;
  g text := public.puzzle_norm(left(coalesce(_guess, ''), 200));
  who text;
  ok boolean;
  recent int;
  next_title text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF NOT public.can_see_handout(_handout_id) THEN RAISE EXCEPTION 'That handout is not yours to solve' USING ERRCODE = '42501'; END IF;
  SELECT * INTO lk FROM public.handout_locks WHERE handout_id = _handout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That handout has no puzzle' USING ERRCODE = 'P0002'; END IF;
  IF lk.solved_at IS NOT NULL THEN
    RETURN jsonb_build_object('correct', true, 'already', true, 'solved_by', lk.solved_by_name);
  END IF;
  IF g = '' THEN RAISE EXCEPTION 'Type an answer first' USING ERRCODE = '22023'; END IF;
  SELECT count(*) INTO recent FROM public.handout_guesses
    WHERE handout_id = _handout_id AND user_id = me AND created_at > now() - interval '10 minutes';
  IF recent >= 15 THEN RAISE EXCEPTION 'Too many guesses. Wait a few minutes and try again.' USING ERRCODE = '54000'; END IF;

  SELECT coalesce(nullif(btrim(c.name), ''), nullif(btrim(p.display_name), '')) INTO who
    FROM public.campaign_members m
    LEFT JOIN public.characters c ON c.id = m.character_id
    LEFT JOIN public.user_profiles p ON p.user_id = m.player_user_id
    WHERE m.campaign_id = lk.campaign_id AND m.player_user_id = me LIMIT 1;
  who := coalesce(who, CASE WHEN public.is_campaign_dm(lk.campaign_id) THEN 'The DM' ELSE 'A player' END);
  ok := g = ANY(lk.answers);
  INSERT INTO public.handout_guesses (handout_id, campaign_id, user_id, player_name, guess, correct)
    VALUES (_handout_id, lk.campaign_id, me, left(who, 120), left(coalesce(_guess, ''), 200), ok);
  IF NOT ok THEN RETURN jsonb_build_object('correct', false); END IF;

  UPDATE public.handout_locks SET solved_at = now(), solved_by = me, solved_by_name = left(who, 120) WHERE handout_id = _handout_id;
  IF lk.unlocks_handout_id IS NOT NULL THEN
    UPDATE public.handouts SET is_revealed = true, revealed_at = coalesce(revealed_at, now())
      WHERE id = lk.unlocks_handout_id AND campaign_id = lk.campaign_id
      RETURNING title INTO next_title;
  END IF;
  RETURN jsonb_build_object('correct', true, 'unlocked', next_title);
END $$;
REVOKE EXECUTE ON FUNCTION public.solve_handout(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solve_handout(uuid, text) TO authenticated;
