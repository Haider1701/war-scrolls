-- Shared progress for the whole table:
--  * XP and milestones: characters.experience_points, a reward log, and dm_award().
--    When XP passes the next level (5e table) or the DM gives a milestone, the
--    character's level up is marked ready, the same way "Grant Level Up" does.
--  * Session timeline: big moments of the campaign, by the DM or the players.
--  * Downtime: a player proposes what their character does between adventures,
--    the DM approves it and writes the outcome.
--  * Achievements: badges the DM gives to one character or to the whole party.
--  * World calendar events: festivals, deadlines and moons on the in-world calendar.

-- 1. XP and milestones ---------------------------------------------------------
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS experience_points integer NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_experience_points_range
    CHECK (experience_points BETWEEN 0 AND 10000000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The 5e level for an XP total.
CREATE OR REPLACE FUNCTION public.level_for_xp(_xp integer)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT 1 + count(*)::integer FROM unnest(ARRAY[300,900,2700,6500,14000,23000,34000,48000,64000,85000,
    100000,120000,140000,165000,195000,225000,265000,305000,355000]) t WHERE coalesce(_xp, 0) >= t
$$;
GRANT EXECUTE ON FUNCTION public.level_for_xp(integer) TO authenticated;

CREATE TABLE IF NOT EXISTS public.campaign_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('xp', 'milestone')),
  amount integer NOT NULL DEFAULT 0 CHECK (amount BETWEEN 0 AND 1000000),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  character_names text[] NOT NULL DEFAULT '{}',
  leveled text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_rewards_campaign_idx ON public.campaign_rewards(campaign_id, created_at DESC);
REVOKE ALL ON public.campaign_rewards FROM PUBLIC, anon;
GRANT SELECT ON public.campaign_rewards TO authenticated;
GRANT ALL ON public.campaign_rewards TO service_role;
ALTER TABLE public.campaign_rewards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Campaign reads rewards" ON public.campaign_rewards;
CREATE POLICY "Campaign reads rewards" ON public.campaign_rewards FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM deletes rewards" ON public.campaign_rewards;
CREATE POLICY "DM deletes rewards" ON public.campaign_rewards FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));
GRANT DELETE ON public.campaign_rewards TO authenticated;

-- Give XP (each named character gets _amount) or a milestone. Returns the names of
-- characters whose level up is now ready.
CREATE OR REPLACE FUNCTION public.dm_award(_campaign_id uuid, _kind text, _amount integer, _reason text, _character_ids uuid[])
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ch record;
  names text[] := '{}';
  ready text[] := '{}';
  amt integer := greatest(0, least(coalesce(_amount, 0), 1000000));
  new_xp integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_campaign_dm(_campaign_id) THEN
    RAISE EXCEPTION 'Only the DM can give rewards';
  END IF;
  IF _kind NOT IN ('xp', 'milestone') THEN RAISE EXCEPTION 'Unknown reward'; END IF;
  IF _kind = 'xp' AND amt = 0 THEN RAISE EXCEPTION 'Give at least 1 XP'; END IF;
  IF coalesce(array_length(_character_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one character'; END IF;
  IF array_length(_character_ids, 1) > 20 THEN RAISE EXCEPTION 'Too many characters'; END IF;
  FOR ch IN
    SELECT c.id, c.name, c.experience_points FROM public.characters c
     WHERE c.id = ANY(_character_ids) AND public.campaign_has_character(_campaign_id, c.id)
  LOOP
    names := names || left(coalesce(nullif(btrim(ch.name), ''), 'Unnamed hero'), 80);
    IF _kind = 'xp' THEN
      new_xp := least(ch.experience_points + amt, 10000000);
      UPDATE public.characters SET experience_points = new_xp WHERE id = ch.id;
      IF public.level_for_xp(new_xp) > public.level_for_xp(ch.experience_points) THEN
        UPDATE public.characters SET pending_level_up = true, level_up_approved_by_dm = true WHERE id = ch.id;
        ready := ready || left(coalesce(nullif(btrim(ch.name), ''), 'Unnamed hero'), 80);
      END IF;
    ELSE
      UPDATE public.characters SET pending_level_up = true, level_up_approved_by_dm = true WHERE id = ch.id;
      ready := ready || left(coalesce(nullif(btrim(ch.name), ''), 'Unnamed hero'), 80);
    END IF;
  END LOOP;
  IF coalesce(array_length(names, 1), 0) = 0 THEN RAISE EXCEPTION 'None of those characters are in this campaign'; END IF;
  INSERT INTO public.campaign_rewards (campaign_id, kind, amount, reason, character_names, leveled)
    VALUES (_campaign_id, _kind, CASE WHEN _kind = 'xp' THEN amt ELSE 0 END, left(btrim(coalesce(_reason, '')), 300), names, ready);
  RETURN ready;
END $$;
REVOKE ALL ON FUNCTION public.dm_award(uuid, text, integer, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_award(uuid, text, integer, text, uuid[]) TO authenticated;

-- Everyone in the campaign can see each character's XP and whether a level up is ready.
CREATE OR REPLACE FUNCTION public.campaign_party_progress(_campaign_id uuid)
RETURNS TABLE (character_id uuid, character_name text, player_user_id uuid, experience_points integer, pending_level_up boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can see its party';
  END IF;
  RETURN QUERY
    SELECT ch.id, coalesce(nullif(btrim(ch.name), ''), 'Unnamed hero'), m.player_user_id,
           ch.experience_points, coalesce(ch.pending_level_up, false)
      FROM public.campaign_members m
      JOIN public.characters ch ON ch.id = m.character_id
     WHERE m.campaign_id = _campaign_id
     ORDER BY 2;
END $$;
REVOKE ALL ON FUNCTION public.campaign_party_progress(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_party_progress(uuid) TO authenticated;

-- 2. Session timeline -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_timeline_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'story' CHECK (kind IN ('session', 'battle', 'discovery', 'story', 'travel', 'loss', 'victory')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  world_date text NOT NULL DEFAULT '' CHECK (char_length(world_date) <= 80),
  happened_on date,
  visible_to_players boolean NOT NULL DEFAULT true,
  author_id uuid,
  author_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_timeline_events_idx ON public.campaign_timeline_events(campaign_id, happened_on DESC NULLS LAST, created_at DESC);
REVOKE ALL ON public.campaign_timeline_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_timeline_events TO authenticated;
GRANT ALL ON public.campaign_timeline_events TO service_role;
ALTER TABLE public.campaign_timeline_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.timeline_event_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  NEW.title := btrim(NEW.title);
  IF TG_OP = 'INSERT' THEN
    IF (SELECT count(*) FROM public.campaign_timeline_events e WHERE e.campaign_id = NEW.campaign_id) >= 500 THEN
      RAISE EXCEPTION 'This timeline has 500 moments. Delete an old one first';
    END IF;
    NEW.author_id := auth.uid();
    NEW.author_name := public.campaign_person_name(NEW.campaign_id, auth.uid());
    NEW.created_at := now();
  ELSE
    NEW.campaign_id := OLD.campaign_id;
    NEW.author_id := OLD.author_id;
    NEW.author_name := OLD.author_name;
    NEW.created_at := OLD.created_at;
  END IF;
  -- Only the DM can hide a moment from the players.
  IF NOT public.is_campaign_dm(NEW.campaign_id) THEN NEW.visible_to_players := true; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.timeline_event_stamp() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_timeline_event_stamp ON public.campaign_timeline_events;
CREATE TRIGGER trg_timeline_event_stamp BEFORE INSERT OR UPDATE ON public.campaign_timeline_events
  FOR EACH ROW EXECUTE FUNCTION public.timeline_event_stamp();

DROP POLICY IF EXISTS "Read timeline" ON public.campaign_timeline_events;
CREATE POLICY "Read timeline" ON public.campaign_timeline_events FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR (visible_to_players AND public.is_campaign_member(campaign_id)));
DROP POLICY IF EXISTS "Add to timeline" ON public.campaign_timeline_events;
CREATE POLICY "Add to timeline" ON public.campaign_timeline_events FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Author or DM edits timeline" ON public.campaign_timeline_events;
CREATE POLICY "Author or DM edits timeline" ON public.campaign_timeline_events FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR (author_id = auth.uid() AND public.is_campaign_member(campaign_id)))
  WITH CHECK (public.is_campaign_dm(campaign_id) OR (author_id = auth.uid() AND public.is_campaign_member(campaign_id)));
DROP POLICY IF EXISTS "Author or DM deletes timeline" ON public.campaign_timeline_events;
CREATE POLICY "Author or DM deletes timeline" ON public.campaign_timeline_events FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR author_id = auth.uid());

-- 3. Downtime ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.downtime_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  activity text NOT NULL CHECK (activity IN ('crafting', 'training', 'research', 'work', 'carousing', 'recuperating', 'religious', 'crime', 'other')),
  days integer NOT NULL DEFAULT 1 CHECK (days BETWEEN 1 AND 365),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'declined', 'done')),
  dm_note text NOT NULL DEFAULT '' CHECK (char_length(dm_note) <= 1000),
  outcome text NOT NULL DEFAULT '' CHECK (char_length(outcome) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS downtime_activities_campaign_idx ON public.downtime_activities(campaign_id, created_at DESC);
REVOKE ALL ON public.downtime_activities FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.downtime_activities TO authenticated;
GRANT ALL ON public.downtime_activities TO service_role;
ALTER TABLE public.downtime_activities ENABLE ROW LEVEL SECURITY;

-- Players change only their plan, and only while it waits for the DM.
-- The DM changes only the decision, note and outcome.
CREATE OR REPLACE FUNCTION public.downtime_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE dm boolean := public.is_campaign_dm(OLD.campaign_id);
BEGIN
  NEW.campaign_id := OLD.campaign_id;
  NEW.character_id := OLD.character_id;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  IF dm THEN
    NEW.activity := OLD.activity; NEW.days := OLD.days; NEW.details := OLD.details;
  ELSE
    IF OLD.status <> 'proposed' THEN RAISE EXCEPTION 'Your DM already answered this plan'; END IF;
    NEW.status := OLD.status; NEW.dm_note := OLD.dm_note; NEW.outcome := OLD.outcome;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.downtime_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_downtime_guard ON public.downtime_activities;
CREATE TRIGGER trg_downtime_guard BEFORE UPDATE ON public.downtime_activities
  FOR EACH ROW EXECUTE FUNCTION public.downtime_guard();

CREATE OR REPLACE FUNCTION public.downtime_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.status := 'proposed'; NEW.dm_note := ''; NEW.outcome := '';
  NEW.created_at := now(); NEW.updated_at := now();
  IF (SELECT count(*) FROM public.downtime_activities d WHERE d.character_id = NEW.character_id AND d.status = 'proposed') >= 5 THEN
    RAISE EXCEPTION 'You already have 5 plans waiting for your DM';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.downtime_insert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_downtime_insert ON public.downtime_activities;
CREATE TRIGGER trg_downtime_insert BEFORE INSERT ON public.downtime_activities
  FOR EACH ROW EXECUTE FUNCTION public.downtime_insert();

DROP POLICY IF EXISTS "Owner or DM reads downtime" ON public.downtime_activities;
CREATE POLICY "Owner or DM reads downtime" ON public.downtime_activities FOR SELECT TO authenticated
  USING (public.is_character_owner(character_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Owner proposes downtime" ON public.downtime_activities;
CREATE POLICY "Owner proposes downtime" ON public.downtime_activities FOR INSERT TO authenticated
  WITH CHECK (public.is_character_owner(character_id) AND public.campaign_has_character(campaign_id, character_id));
DROP POLICY IF EXISTS "Owner or DM updates downtime" ON public.downtime_activities;
CREATE POLICY "Owner or DM updates downtime" ON public.downtime_activities FOR UPDATE TO authenticated
  USING (public.is_character_owner(character_id) OR public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_character_owner(character_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Owner or DM deletes downtime" ON public.downtime_activities;
CREATE POLICY "Owner or DM deletes downtime" ON public.downtime_activities FOR DELETE TO authenticated
  USING ((public.is_character_owner(character_id) AND status = 'proposed') OR public.is_campaign_dm(campaign_id));

-- 4. Achievements -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  icon text NOT NULL DEFAULT '🏆' CHECK (char_length(icon) <= 8),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_achievements_campaign_idx ON public.campaign_achievements(campaign_id, created_at DESC);
REVOKE ALL ON public.campaign_achievements FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_achievements TO authenticated;
GRANT ALL ON public.campaign_achievements TO service_role;
ALTER TABLE public.campaign_achievements ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.achievement_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.campaign_achievements a WHERE a.campaign_id = NEW.campaign_id) >= 300 THEN
    RAISE EXCEPTION 'This campaign has 300 achievements. Delete an old one first';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.achievement_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_achievement_cap ON public.campaign_achievements;
CREATE TRIGGER trg_achievement_cap BEFORE INSERT ON public.campaign_achievements
  FOR EACH ROW EXECUTE FUNCTION public.achievement_cap();

DROP POLICY IF EXISTS "Campaign reads achievements" ON public.campaign_achievements;
CREATE POLICY "Campaign reads achievements" ON public.campaign_achievements FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM manages achievements" ON public.campaign_achievements;
CREATE POLICY "DM manages achievements" ON public.campaign_achievements FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id)
    AND (character_id IS NULL OR public.campaign_has_character(campaign_id, character_id)));

-- 5. World calendar events -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  year integer CHECK (year BETWEEN -99999 AND 99999),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  day integer NOT NULL CHECK (day BETWEEN 1 AND 30),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  visible_to_players boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.campaign_calendar_events.year IS 'NULL means it happens every year (a festival).';
CREATE INDEX IF NOT EXISTS campaign_calendar_events_idx ON public.campaign_calendar_events(campaign_id, month, day);
REVOKE ALL ON public.campaign_calendar_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_calendar_events TO authenticated;
GRANT ALL ON public.campaign_calendar_events TO service_role;
ALTER TABLE public.campaign_calendar_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.calendar_event_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.campaign_calendar_events e WHERE e.campaign_id = NEW.campaign_id) >= 300 THEN
    RAISE EXCEPTION 'This calendar has 300 events. Delete an old one first';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.calendar_event_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_calendar_event_cap ON public.campaign_calendar_events;
CREATE TRIGGER trg_calendar_event_cap BEFORE INSERT ON public.campaign_calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.calendar_event_cap();

DROP POLICY IF EXISTS "Read calendar events" ON public.campaign_calendar_events;
CREATE POLICY "Read calendar events" ON public.campaign_calendar_events FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR (visible_to_players AND public.is_campaign_member(campaign_id)));
DROP POLICY IF EXISTS "DM manages calendar events" ON public.campaign_calendar_events;
CREATE POLICY "DM manages calendar events" ON public.campaign_calendar_events FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));

-- 6. Players can read the campaign's world date ----------------------------------------
-- (campaigns rows are already readable by members; nothing to add.)

-- 7. Live updates ------------------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_rewards; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_timeline_events; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.downtime_activities; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_achievements; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
