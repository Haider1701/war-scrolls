-- Live table (Dec 2026): a running game session with a timer everyone sees, and
-- a token on every battle map for each player's character, made automatically.
--
-- Privacy and safety:
-- * Only the DM starts, pauses, resumes or ends a session (live_session_action()).
--   Players can read their own campaign's sessions, nothing else.
-- * Party tokens are made by the database from campaign_members, so a player's
--   token always belongs to that player and their character. Players still only
--   see tokens through player_battle_view() (fog and hidden rules unchanged).
-- Safe to run twice.

-- 1. Live sessions ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_live_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  started_by uuid NOT NULL,
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 80),
  started_at timestamptz NOT NULL DEFAULT now(),
  -- While paused, paused_at is set. paused_ms adds up earlier breaks.
  paused_at timestamptz,
  paused_ms bigint NOT NULL DEFAULT 0 CHECK (paused_ms >= 0),
  ended_at timestamptz,
  CONSTRAINT live_session_times_ok CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS idx_live_sessions_campaign ON public.campaign_live_sessions(campaign_id, started_at DESC);
-- One running session per campaign.
CREATE UNIQUE INDEX IF NOT EXISTS live_sessions_one_running ON public.campaign_live_sessions(campaign_id) WHERE ended_at IS NULL;

REVOKE ALL ON public.campaign_live_sessions FROM anon, authenticated;
GRANT SELECT ON public.campaign_live_sessions TO authenticated;
GRANT ALL ON public.campaign_live_sessions TO service_role;
ALTER TABLE public.campaign_live_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Party reads live sessions" ON public.campaign_live_sessions;
CREATE POLICY "Party reads live sessions" ON public.campaign_live_sessions FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));

-- Start, pause, resume or end the campaign's session. Returns the session row.
CREATE OR REPLACE FUNCTION public.live_session_action(_campaign_id uuid, _action text, _title text DEFAULT NULL)
RETURNS public.campaign_live_sessions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.campaign_live_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT public.is_campaign_dm(_campaign_id) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can run the live session';
  END IF;
  SELECT * INTO s FROM public.campaign_live_sessions
   WHERE campaign_id = _campaign_id AND ended_at IS NULL FOR UPDATE;

  IF _action = 'start' THEN
    IF FOUND THEN RETURN s; END IF;
    BEGIN
      INSERT INTO public.campaign_live_sessions (campaign_id, started_by, title)
        VALUES (_campaign_id, auth.uid(), left(btrim(coalesce(_title, '')), 80))
        RETURNING * INTO s;
    EXCEPTION WHEN unique_violation THEN
      -- Started a moment ago from another screen.
      SELECT * INTO s FROM public.campaign_live_sessions WHERE campaign_id = _campaign_id AND ended_at IS NULL;
    END;
    RETURN s;
  END IF;

  IF NOT FOUND THEN RAISE EXCEPTION 'No session is running'; END IF;

  IF _action = 'pause' THEN
    IF s.paused_at IS NULL THEN
      UPDATE public.campaign_live_sessions SET paused_at = now() WHERE id = s.id RETURNING * INTO s;
    END IF;
  ELSIF _action = 'resume' THEN
    IF s.paused_at IS NOT NULL THEN
      UPDATE public.campaign_live_sessions
         SET paused_ms = paused_ms + greatest(0, floor(extract(epoch FROM (now() - paused_at)) * 1000))::bigint,
             paused_at = NULL
       WHERE id = s.id RETURNING * INTO s;
    END IF;
  ELSIF _action = 'end' THEN
    UPDATE public.campaign_live_sessions
       SET paused_ms = paused_ms + CASE WHEN paused_at IS NULL THEN 0
             ELSE greatest(0, floor(extract(epoch FROM (now() - paused_at)) * 1000))::bigint END,
           paused_at = NULL,
           ended_at = now()
     WHERE id = s.id RETURNING * INTO s;
  ELSIF _action = 'rename' THEN
    UPDATE public.campaign_live_sessions SET title = left(btrim(coalesce(_title, '')), 80)
     WHERE id = s.id RETURNING * INTO s;
  ELSE
    RAISE EXCEPTION 'Unknown action';
  END IF;
  RETURN s;
END $$;
REVOKE EXECUTE ON FUNCTION public.live_session_action(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_session_action(uuid, text, text) TO authenticated;

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_live_sessions; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

-- 2. A token for every player's character ------------------------------------------
-- The first free square from the top left (no token centre in it).
CREATE OR REPLACE FUNCTION public.battle_free_spot(_map_id uuid)
RETURNS TABLE (x real, y real)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (g.c + 0.5)::real, (g.r + 0.5)::real
    FROM public.battle_maps m
    CROSS JOIN LATERAL (
      SELECT r, c FROM generate_series(0, m.rows - 1) r CROSS JOIN generate_series(0, m.cols - 1) c
    ) g
   WHERE m.id = _map_id
     AND NOT EXISTS (
       SELECT 1 FROM public.battle_tokens t
        WHERE t.map_id = m.id AND floor(t.x) = g.c AND floor(t.y) = g.r)
   ORDER BY g.r, g.c
   LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.battle_free_spot(uuid) FROM PUBLIC, anon, authenticated;

-- Make sure this player's character has a token on this map (or rename and relink it).
CREATE OR REPLACE FUNCTION public.place_party_token(_map_id uuid, _user uuid, _character uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m public.battle_maps%ROWTYPE;
  tok public.battle_tokens%ROWTYPE;
  nm text;
  sx real;
  sy real;
  palette text[] := ARRAY['#c43030','#2f7fd1','#2e9e5b','#b05cd6','#d4a017','#e06a1b','#5a6a7a','#e8e0d0'];
  pick int;
BEGIN
  IF _character IS NULL OR _user IS NULL THEN RETURN; END IF;
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND THEN RETURN; END IF;
  -- The DM's own characters don't get a player token.
  IF EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = m.campaign_id AND c.dm_user_id = _user) THEN RETURN; END IF;
  SELECT left(coalesce(nullif(btrim(ch.name), ''), 'Adventurer'), 60) INTO nm
    FROM public.characters ch WHERE ch.id = _character;
  IF nm IS NULL THEN RETURN; END IF;

  SELECT * INTO tok FROM public.battle_tokens
   WHERE map_id = _map_id AND owner_user_id = _user AND kind = 'pc'
   ORDER BY (character_id = _character) DESC NULLS LAST, created_at
   LIMIT 1;
  IF FOUND THEN
    IF tok.character_id IS DISTINCT FROM _character OR tok.name IS DISTINCT FROM nm THEN
      UPDATE public.battle_tokens SET character_id = _character, name = nm WHERE id = tok.id;
    END IF;
    RETURN;
  END IF;

  SELECT f.x, f.y INTO sx, sy FROM public.battle_free_spot(_map_id) f;
  IF sx IS NULL THEN
    -- Every square has a token: stack on the first one.
    sx := 0.5; sy := 0.5;
  END IF;
  -- A steady colour per player.
  pick := 1 + (abs(hashtext(_user::text)) % array_length(palette, 1));
  INSERT INTO public.battle_tokens (map_id, campaign_id, name, kind, x, y, size, color, icon, character_id, owner_user_id)
    VALUES (_map_id, m.campaign_id, nm, 'pc', sx, sy, 1, palette[pick], '', _character, _user);
END $$;
REVOKE EXECUTE ON FUNCTION public.place_party_token(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Tokens for the whole party on one map.
CREATE OR REPLACE FUNCTION public.sync_party_tokens(_map_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE; r record; before_n int; after_n int;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  -- Called by a person (not a trigger): only the DM may.
  IF auth.uid() IS NOT NULL AND pg_trigger_depth() = 0 AND NOT public.is_campaign_dm(m.campaign_id) THEN
    RAISE EXCEPTION 'Only the DM can add the party to a map';
  END IF;
  SELECT count(*) INTO before_n FROM public.battle_tokens WHERE map_id = _map_id;
  FOR r IN
    SELECT DISTINCT ON (cm.player_user_id) cm.player_user_id, cm.character_id
      FROM public.campaign_members cm
     WHERE cm.campaign_id = m.campaign_id AND cm.character_id IS NOT NULL
     ORDER BY cm.player_user_id, cm.joined_at
  LOOP
    PERFORM public.place_party_token(_map_id, r.player_user_id, r.character_id);
  END LOOP;
  SELECT count(*) INTO after_n FROM public.battle_tokens WHERE map_id = _map_id;
  RETURN after_n - before_n;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_party_tokens(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_party_tokens(uuid) TO authenticated;

-- New map: the party is already standing on it.
CREATE OR REPLACE FUNCTION public.battle_map_party_tokens()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_party_tokens(NEW.id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.battle_map_party_tokens() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_battle_map_party_tokens ON public.battle_maps;
CREATE TRIGGER trg_battle_map_party_tokens AFTER INSERT ON public.battle_maps
  FOR EACH ROW EXECUTE FUNCTION public.battle_map_party_tokens();

-- A player joins, or picks another character: their token appears (or changes) on every map.
-- A player leaves: their party tokens go.
CREATE OR REPLACE FUNCTION public.member_party_tokens()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mp record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.battle_tokens
     WHERE campaign_id = OLD.campaign_id AND owner_user_id = OLD.player_user_id AND kind = 'pc';
    RETURN NULL;
  END IF;
  IF NEW.character_id IS NULL THEN RETURN NULL; END IF;
  FOR mp IN SELECT id FROM public.battle_maps WHERE campaign_id = NEW.campaign_id LOOP
    PERFORM public.place_party_token(mp.id, NEW.player_user_id, NEW.character_id);
  END LOOP;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.member_party_tokens() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_member_party_tokens ON public.campaign_members;
CREATE TRIGGER trg_member_party_tokens AFTER INSERT OR DELETE OR UPDATE OF character_id ON public.campaign_members
  FOR EACH ROW EXECUTE FUNCTION public.member_party_tokens();

-- A character is renamed: its party tokens follow.
CREATE OR REPLACE FUNCTION public.character_token_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.battle_tokens
       SET name = left(coalesce(nullif(btrim(NEW.name), ''), 'Adventurer'), 60)
     WHERE character_id = NEW.id AND kind = 'pc';
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.character_token_name() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_character_token_name ON public.characters;
CREATE TRIGGER trg_character_token_name AFTER UPDATE OF name ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.character_token_name();

-- Maps made before this change get their missing party tokens now.
DO $$ DECLARE mp record; BEGIN
  FOR mp IN SELECT id FROM public.battle_maps LOOP
    PERFORM public.sync_party_tokens(mp.id);
  END LOOP;
END $$;
