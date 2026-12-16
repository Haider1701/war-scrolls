-- Player story tools: condition timers and exhaustion, inspiration, long-rest reminders,
-- personal goals, a personal quest log (with tracked campaign quests), bonds with
-- party members, recap votes, and shared party notes.
--
-- Safe to run more than once. Needs migrations 0000-0021.
--
-- Who can see what:
--  * Goals: the owner. The DM of a campaign the character is in can read goals marked
--    "share with DM", but only while the sheet is shared with that DM.
--  * Personal quests: only the owner.
--  * Bonds: the owner. Bonds marked "show the party" can be read by the DM and players
--    of that campaign.
--  * Recap votes: every person in the campaign reads them; each player writes only
--    their own vote, only on approved entries of their own campaign.
--  * Party notes: everyone in the campaign reads and edits; the author or the DM deletes.
--  * Inspiration: the owner can tick or spend it; the DM gives it with dm_give_inspiration.

-- 1. New columns on characters ------------------------------------------------
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS exhaustion_level smallint NOT NULL DEFAULT 0;
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS condition_timers jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS inspiration boolean NOT NULL DEFAULT false;
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS rest_reminders jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_exhaustion_ok CHECK (exhaustion_level BETWEEN 0 AND 6);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_condition_timers_ok
    CHECK (jsonb_typeof(condition_timers) = 'object' AND pg_column_size(condition_timers) <= 4000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_rest_reminders_ok
    CHECK (jsonb_typeof(rest_reminders) = 'array' AND jsonb_array_length(rest_reminders) <= 20 AND pg_column_size(rest_reminders) <= 4000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The DM gives inspiration to a character in their campaign.
CREATE OR REPLACE FUNCTION public.dm_give_inspiration(_campaign_id uuid, _character_id uuid, _value boolean DEFAULT true)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_campaign_dm(_campaign_id) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can give inspiration';
  END IF;
  IF NOT public.campaign_has_character(_campaign_id, _character_id) THEN
    RAISE EXCEPTION 'That character is not in this campaign';
  END IF;
  UPDATE public.characters SET inspiration = coalesce(_value, true) WHERE id = _character_id;
  RETURN coalesce(_value, true);
END $$;
REVOKE ALL ON FUNCTION public.dm_give_inspiration(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_give_inspiration(uuid, uuid, boolean) TO authenticated;

-- Who is in the party, with inspiration, for the DM's rewards screen and for bonds.
-- Players get the characters in their own campaign (name only plus inspiration);
-- the DM gets the same. No sheet details are returned.
CREATE OR REPLACE FUNCTION public.campaign_party_list(_campaign_id uuid)
RETURNS TABLE (character_id uuid, character_name text, player_user_id uuid, player_name text, inspiration boolean, level_text text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can see its party';
  END IF;
  RETURN QUERY
    SELECT ch.id, coalesce(nullif(btrim(ch.name), ''), 'Unnamed hero'), m.player_user_id,
           coalesce(nullif(btrim(p.display_name), ''), 'Adventurer'),
           ch.inspiration, coalesce(ch.class_level, '')
      FROM public.campaign_members m
      JOIN public.characters ch ON ch.id = m.character_id
      LEFT JOIN public.user_profiles p ON p.user_id = m.player_user_id
     WHERE m.campaign_id = _campaign_id
     ORDER BY 2;
END $$;
REVOKE ALL ON FUNCTION public.campaign_party_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_party_list(uuid) TO authenticated;

-- The name a person goes by inside one campaign: "DM" for the DM, else their profile name.
CREATE OR REPLACE FUNCTION public.campaign_person_name(_campaign_id uuid, _user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = _user_id) THEN 'DM'
    ELSE left(coalesce(
      (SELECT nullif(btrim(p.display_name), '') FROM public.user_profiles p WHERE p.user_id = _user_id),
      'Adventurer'), 80)
  END
$$;
REVOKE ALL ON FUNCTION public.campaign_person_name(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Is this character in this campaign? (Players can't read other players' membership rows.)
CREATE OR REPLACE FUNCTION public.campaign_has_character(_campaign_id uuid, _character_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.character_id = _character_id)
$$;
REVOKE ALL ON FUNCTION public.campaign_has_character(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_has_character(uuid, uuid) TO authenticated;

-- 2. Goals -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 300),
  kind text NOT NULL DEFAULT 'short' CHECK (kind IN ('short', 'long', 'secret')),
  progress smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  done boolean NOT NULL DEFAULT false,
  share_with_dm boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS character_goals_char_idx ON public.character_goals(character_id, sort_order, created_at);
REVOKE ALL ON public.character_goals FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.character_goals TO authenticated;
GRANT ALL ON public.character_goals TO service_role;
ALTER TABLE public.character_goals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manages goals" ON public.character_goals;
CREATE POLICY "Owner manages goals" ON public.character_goals FOR ALL TO authenticated
  USING (public.is_character_owner(character_id)) WITH CHECK (public.is_character_owner(character_id));
DROP POLICY IF EXISTS "DM reads shared goals" ON public.character_goals;
CREATE POLICY "DM reads shared goals" ON public.character_goals FOR SELECT TO authenticated
  USING (share_with_dm AND public.is_shared_with_dm(character_id));

-- 3. Personal quest log ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_quests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  campaign_quest_id uuid REFERENCES public.quests(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'dropped')),
  tracked boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS character_quests_one_per_campaign_quest
  ON public.character_quests(character_id, campaign_quest_id) WHERE campaign_quest_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS character_quests_char_idx ON public.character_quests(character_id, status, created_at);
REVOKE ALL ON public.character_quests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.character_quests TO authenticated;
GRANT ALL ON public.character_quests TO service_role;
ALTER TABLE public.character_quests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manages personal quests" ON public.character_quests;
CREATE POLICY "Owner manages personal quests" ON public.character_quests FOR ALL TO authenticated
  USING (public.is_character_owner(character_id))
  WITH CHECK (
    public.is_character_owner(character_id)
    AND (campaign_quest_id IS NULL OR EXISTS (
      SELECT 1 FROM public.quests q
       WHERE q.id = campaign_quest_id AND q.is_visible_to_players
         AND public.campaign_has_character(q.campaign_id, character_quests.character_id)))
  );
DROP TRIGGER IF EXISTS character_quests_updated_at ON public.character_quests;
CREATE TRIGGER character_quests_updated_at BEFORE UPDATE ON public.character_quests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Bonds with party members --------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_bonds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  target_character_id uuid REFERENCES public.characters(id) ON DELETE CASCADE,
  target_name text NOT NULL CHECK (char_length(btrim(target_name)) BETWEEN 1 AND 80),
  kind text NOT NULL DEFAULT 'friend' CHECK (kind IN ('friend', 'ally', 'family', 'mentor', 'student', 'love', 'rival', 'distrust', 'debt', 'other')),
  strength smallint NOT NULL DEFAULT 1 CHECK (strength BETWEEN -3 AND 3),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  show_party boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_character_id IS NULL OR target_character_id <> character_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS character_bonds_one_per_target
  ON public.character_bonds(character_id, target_character_id) WHERE target_character_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS character_bonds_campaign_idx ON public.character_bonds(campaign_id);
REVOKE ALL ON public.character_bonds FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.character_bonds TO authenticated;
GRANT ALL ON public.character_bonds TO service_role;
ALTER TABLE public.character_bonds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manages bonds" ON public.character_bonds;
CREATE POLICY "Owner manages bonds" ON public.character_bonds FOR ALL TO authenticated
  USING (public.is_character_owner(character_id))
  WITH CHECK (
    public.is_character_owner(character_id)
    AND public.campaign_has_character(campaign_id, character_id)
    AND (target_character_id IS NULL OR public.campaign_has_character(campaign_id, target_character_id))
  );
DROP POLICY IF EXISTS "Campaign reads shown bonds" ON public.character_bonds;
CREATE POLICY "Campaign reads shown bonds" ON public.character_bonds FOR SELECT TO authenticated
  USING (show_party AND (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id)));
DROP TRIGGER IF EXISTS character_bonds_updated_at ON public.character_bonds;
CREATE TRIGGER character_bonds_updated_at BEFORE UPDATE ON public.character_bonds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Recap votes -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.journal_recap_votes (
  entry_id uuid NOT NULL REFERENCES public.campaign_journal_entries(id) ON DELETE CASCADE,
  voter_id uuid NOT NULL,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  mvp_user_id uuid,
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, voter_id),
  CHECK (mvp_user_id IS NULL OR mvp_user_id <> voter_id)
);
CREATE INDEX IF NOT EXISTS journal_recap_votes_campaign_idx ON public.journal_recap_votes(campaign_id);
REVOKE ALL ON public.journal_recap_votes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_recap_votes TO authenticated;
GRANT ALL ON public.journal_recap_votes TO service_role;
ALTER TABLE public.journal_recap_votes ENABLE ROW LEVEL SECURITY;

-- The vote's campaign always comes from its entry, and only approved entries can be voted on.
CREATE OR REPLACE FUNCTION public.recap_vote_fits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE camp uuid;
BEGIN
  SELECT e.campaign_id INTO camp FROM public.campaign_journal_entries e WHERE e.id = NEW.entry_id AND e.status = 'approved';
  IF camp IS NULL THEN RAISE EXCEPTION 'That journal entry can''t be voted on'; END IF;
  NEW.campaign_id := camp;
  NEW.comment := btrim(coalesce(NEW.comment, ''));
  IF NEW.mvp_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = camp AND m.player_user_id = NEW.mvp_user_id) THEN
    RAISE EXCEPTION 'The MVP has to be a player in this campaign';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.entry_id := OLD.entry_id; NEW.voter_id := OLD.voter_id; NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.recap_vote_fits() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_recap_vote_fits ON public.journal_recap_votes;
CREATE TRIGGER trg_recap_vote_fits BEFORE INSERT OR UPDATE ON public.journal_recap_votes
  FOR EACH ROW EXECUTE FUNCTION public.recap_vote_fits();

DROP POLICY IF EXISTS "Campaign reads recap votes" ON public.journal_recap_votes;
CREATE POLICY "Campaign reads recap votes" ON public.journal_recap_votes FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Player casts own recap vote" ON public.journal_recap_votes;
CREATE POLICY "Player casts own recap vote" ON public.journal_recap_votes FOR INSERT TO authenticated
  WITH CHECK (voter_id = auth.uid() AND public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Player changes own recap vote" ON public.journal_recap_votes;
CREATE POLICY "Player changes own recap vote" ON public.journal_recap_votes FOR UPDATE TO authenticated
  USING (voter_id = auth.uid()) WITH CHECK (voter_id = auth.uid() AND public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Player removes own recap vote" ON public.journal_recap_votes;
CREATE POLICY "Player removes own recap vote" ON public.journal_recap_votes FOR DELETE TO authenticated
  USING (voter_id = auth.uid());

-- 6. Shared party notes ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_party_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  author_name text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  pinned boolean NOT NULL DEFAULT false,
  updated_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_party_notes_campaign_idx ON public.campaign_party_notes(campaign_id, pinned DESC, updated_at DESC);
REVOKE ALL ON public.campaign_party_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_party_notes TO authenticated;
GRANT ALL ON public.campaign_party_notes TO service_role;
ALTER TABLE public.campaign_party_notes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.party_note_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nm text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  nm := public.campaign_person_name(NEW.campaign_id, auth.uid());
  NEW.title := btrim(NEW.title);
  IF TG_OP = 'INSERT' THEN
    IF (SELECT count(*) FROM public.campaign_party_notes n WHERE n.campaign_id = NEW.campaign_id) >= 200 THEN
      RAISE EXCEPTION 'This campaign has 200 party notes. Delete an old one first';
    END IF;
    NEW.author_id := auth.uid();
    NEW.author_name := nm;
    NEW.created_at := now();
  ELSE
    NEW.campaign_id := OLD.campaign_id;
    NEW.author_id := OLD.author_id;
    NEW.author_name := OLD.author_name;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_by_name := nm;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.party_note_stamp() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_party_note_stamp ON public.campaign_party_notes;
CREATE TRIGGER trg_party_note_stamp BEFORE INSERT OR UPDATE ON public.campaign_party_notes
  FOR EACH ROW EXECUTE FUNCTION public.party_note_stamp();

DROP POLICY IF EXISTS "Campaign reads party notes" ON public.campaign_party_notes;
CREATE POLICY "Campaign reads party notes" ON public.campaign_party_notes FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Campaign writes party notes" ON public.campaign_party_notes;
CREATE POLICY "Campaign writes party notes" ON public.campaign_party_notes FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Campaign edits party notes" ON public.campaign_party_notes;
CREATE POLICY "Campaign edits party notes" ON public.campaign_party_notes FOR UPDATE TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Author or DM deletes party notes" ON public.campaign_party_notes;
CREATE POLICY "Author or DM deletes party notes" ON public.campaign_party_notes FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR public.is_campaign_dm(campaign_id));

-- 7. Live updates --------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_party_notes; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.journal_recap_votes; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
