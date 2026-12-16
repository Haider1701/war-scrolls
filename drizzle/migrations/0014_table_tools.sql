-- Table tools: session scheduler, private handouts and maps, party loot and gold,
-- lore NPC pages, and campaign homebrew (items, spells, monsters).
-- Live initiative for players and the DM soundboard need no database change.
-- Safe to run twice.

-- 1. Session scheduler ----------------------------------------------------------
-- The DM proposes up to 12 times; everyone in the campaign (players and DM)
-- answers each one with 0 = can't, 1 = maybe, 2 = can (-1 = not answered yet). The DM then picks a time.
CREATE TABLE IF NOT EXISTS public.campaign_session_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  options timestamptz[] NOT NULL CHECK (cardinality(options) BETWEEN 1 AND 12),
  chosen_at timestamptz,
  closed boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaign_session_polls_chosen_is_option CHECK (chosen_at IS NULL OR chosen_at = ANY(options))
);
CREATE INDEX IF NOT EXISTS idx_session_polls_campaign ON public.campaign_session_polls(campaign_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_session_polls TO authenticated;
GRANT ALL ON public.campaign_session_polls TO service_role;
REVOKE ALL ON public.campaign_session_polls FROM anon;
ALTER TABLE public.campaign_session_polls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages session polls" ON public.campaign_session_polls;
CREATE POLICY "DM manages session polls" ON public.campaign_session_polls FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Members read session polls" ON public.campaign_session_polls;
CREATE POLICY "Members read session polls" ON public.campaign_session_polls FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id));

CREATE TABLE IF NOT EXISTS public.campaign_session_votes (
  poll_id uuid NOT NULL REFERENCES public.campaign_session_polls(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  voter_name text CHECK (voter_name IS NULL OR char_length(voter_name) <= 80),
  answers smallint[] NOT NULL CHECK (answers <@ ARRAY[-1, 0, 1, 2]::smallint[] AND cardinality(answers) BETWEEN 1 AND 12),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_session_votes_campaign ON public.campaign_session_votes(campaign_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_session_votes TO authenticated;
GRANT ALL ON public.campaign_session_votes TO service_role;
REVOKE ALL ON public.campaign_session_votes FROM anon;
ALTER TABLE public.campaign_session_votes ENABLE ROW LEVEL SECURITY;

-- True when the vote matches an open poll of the same campaign, with one answer per time.
CREATE OR REPLACE FUNCTION public.session_vote_fits(_poll_id uuid, _campaign_id uuid, _answers smallint[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.campaign_session_polls p
     WHERE p.id = _poll_id AND p.campaign_id = _campaign_id AND NOT p.closed
       AND cardinality(p.options) = cardinality(_answers)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.session_vote_fits(uuid, uuid, smallint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.session_vote_fits(uuid, uuid, smallint[]) TO authenticated;

DROP POLICY IF EXISTS "Campaign reads session votes" ON public.campaign_session_votes;
CREATE POLICY "Campaign reads session votes" ON public.campaign_session_votes FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "People cast their own vote" ON public.campaign_session_votes;
CREATE POLICY "People cast their own vote" ON public.campaign_session_votes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
    AND public.session_vote_fits(poll_id, campaign_id, answers)
  );
DROP POLICY IF EXISTS "People change their own vote" ON public.campaign_session_votes;
CREATE POLICY "People change their own vote" ON public.campaign_session_votes FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
    AND public.session_vote_fits(poll_id, campaign_id, answers)
  );
DROP POLICY IF EXISTS "People remove their own vote" ON public.campaign_session_votes;
CREATE POLICY "People remove their own vote" ON public.campaign_session_votes FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 2. Handouts and maps sent to chosen players --------------------------------------
-- recipient_ids NULL means everyone in the campaign; otherwise only those players.
ALTER TABLE public.handouts ADD COLUMN IF NOT EXISTS recipient_ids uuid[];
DO $$ BEGIN
  ALTER TABLE public.handouts ADD CONSTRAINT handouts_recipient_ids_size
    CHECK (recipient_ids IS NULL OR cardinality(recipient_ids) BETWEEN 1 AND 50);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.handouts DROP CONSTRAINT IF EXISTS handouts_handout_type_check;
ALTER TABLE public.handouts ADD CONSTRAINT handouts_handout_type_check
  CHECK (handout_type IN ('letter', 'riddle', 'image', 'note', 'map'));

DROP POLICY IF EXISTS "Members read revealed handouts" ON public.handouts;
CREATE POLICY "Members read revealed handouts" ON public.handouts FOR SELECT TO authenticated
  USING (
    is_revealed AND public.is_campaign_member(campaign_id)
    AND (recipient_ids IS NULL OR auth.uid() = ANY(recipient_ids))
  );

DROP POLICY IF EXISTS "Campaign members read revealed handout images" ON storage.objects;
CREATE POLICY "Campaign members read revealed handout images" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'handouts'
    AND EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND (
          c.dm_user_id = auth.uid()
          OR (
            public.is_campaign_member(c.id)
            AND (
              EXISTS (SELECT 1 FROM public.handouts h
                      WHERE h.campaign_id = c.id AND h.image_url = objects.name AND h.is_revealed
                        AND (h.recipient_ids IS NULL OR auth.uid() = ANY(h.recipient_ids)))
              OR EXISTS (SELECT 1 FROM public.lore_pages l
                         WHERE l.campaign_id = c.id AND l.image_url = objects.name AND l.is_visible_to_players)
            )
          )
        )
    )
  );

-- 3. Party loot and gold ------------------------------------------------------------
-- Shared by the whole table: players in the campaign and the DM can add, hand out
-- and remove items and change the purse. Every change is written to a log by the
-- database, so the table can see who took what.
CREATE TABLE IF NOT EXISTS public.campaign_loot (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 0 AND 100000),
  value_gp numeric(12, 2) CHECK (value_gp IS NULL OR value_gp BETWEEN 0 AND 100000000),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  holder_character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  holder_name text CHECK (holder_name IS NULL OR char_length(holder_name) <= 120),
  added_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loot_campaign ON public.campaign_loot(campaign_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_loot TO authenticated;
GRANT ALL ON public.campaign_loot TO service_role;
REVOKE ALL ON public.campaign_loot FROM anon;
ALTER TABLE public.campaign_loot ENABLE ROW LEVEL SECURITY;

-- A holder must be a character that is in this campaign.
CREATE OR REPLACE FUNCTION public.loot_holder_fits(_campaign_id uuid, _character_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _character_id IS NULL OR EXISTS (
    SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.character_id = _character_id
  );
$$;
REVOKE EXECUTE ON FUNCTION public.loot_holder_fits(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.loot_holder_fits(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Table reads party loot" ON public.campaign_loot;
CREATE POLICY "Table reads party loot" ON public.campaign_loot FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Table adds party loot" ON public.campaign_loot;
CREATE POLICY "Table adds party loot" ON public.campaign_loot FOR INSERT TO authenticated
  WITH CHECK ((public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
              AND added_by = auth.uid() AND public.loot_holder_fits(campaign_id, holder_character_id));
DROP POLICY IF EXISTS "Table changes party loot" ON public.campaign_loot;
CREATE POLICY "Table changes party loot" ON public.campaign_loot FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
  WITH CHECK ((public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
              AND public.loot_holder_fits(campaign_id, holder_character_id));
DROP POLICY IF EXISTS "Table removes party loot" ON public.campaign_loot;
CREATE POLICY "Table removes party loot" ON public.campaign_loot FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));

CREATE TABLE IF NOT EXISTS public.campaign_party_purse (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  cp bigint NOT NULL DEFAULT 0 CHECK (cp BETWEEN 0 AND 1000000000),
  sp bigint NOT NULL DEFAULT 0 CHECK (sp BETWEEN 0 AND 1000000000),
  ep bigint NOT NULL DEFAULT 0 CHECK (ep BETWEEN 0 AND 1000000000),
  gp bigint NOT NULL DEFAULT 0 CHECK (gp BETWEEN 0 AND 1000000000),
  pp bigint NOT NULL DEFAULT 0 CHECK (pp BETWEEN 0 AND 1000000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.campaign_party_purse TO authenticated;
GRANT ALL ON public.campaign_party_purse TO service_role;
REVOKE ALL ON public.campaign_party_purse FROM anon;
ALTER TABLE public.campaign_party_purse ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Table reads party purse" ON public.campaign_party_purse;
CREATE POLICY "Table reads party purse" ON public.campaign_party_purse FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Table opens party purse" ON public.campaign_party_purse;
CREATE POLICY "Table opens party purse" ON public.campaign_party_purse FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "Table changes party purse" ON public.campaign_party_purse;
CREATE POLICY "Table changes party purse" ON public.campaign_party_purse FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));

CREATE TABLE IF NOT EXISTS public.campaign_loot_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  actor_id uuid,
  actor_name text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loot_log_campaign ON public.campaign_loot_log(campaign_id, created_at DESC);
GRANT SELECT, DELETE ON public.campaign_loot_log TO authenticated;
GRANT ALL ON public.campaign_loot_log TO service_role;
REVOKE ALL ON public.campaign_loot_log FROM anon;
ALTER TABLE public.campaign_loot_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Table reads loot log" ON public.campaign_loot_log;
CREATE POLICY "Table reads loot log" ON public.campaign_loot_log FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "DM clears loot log" ON public.campaign_loot_log;
CREATE POLICY "DM clears loot log" ON public.campaign_loot_log FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- Who is acting: "DM", or the name of the player's character in this campaign.
CREATE OR REPLACE FUNCTION public.loot_actor_name(_campaign_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'System'
    WHEN EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = auth.uid()) THEN 'DM'
    ELSE coalesce((
      SELECT ch.name FROM public.campaign_members m
        JOIN public.characters ch ON ch.id = m.character_id
       WHERE m.campaign_id = _campaign_id AND m.player_user_id = auth.uid()
       LIMIT 1), 'A player')
  END;
$$;
REVOKE EXECUTE ON FUNCTION public.loot_actor_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_campaign_loot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cid uuid := coalesce(NEW.campaign_id, OLD.campaign_id);
  who text := public.loot_actor_name(cid);
  msg text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    msg := 'added ' || NEW.quantity || '× ' || NEW.name
        || CASE WHEN NEW.holder_name IS NOT NULL THEN ' (given to ' || NEW.holder_name || ')' ELSE ' to the party stash' END;
  ELSIF TG_OP = 'DELETE' THEN
    msg := 'removed ' || OLD.name;
  ELSE
    IF NEW.campaign_id <> OLD.campaign_id THEN RAISE EXCEPTION 'Loot can''t move to another campaign'; END IF;
    NEW.updated_at := now();
    IF NEW.holder_character_id IS DISTINCT FROM OLD.holder_character_id THEN
      msg := CASE WHEN NEW.holder_character_id IS NULL
                  THEN 'put ' || NEW.name || ' back in the party stash'
                  ELSE 'gave ' || NEW.name || ' to ' || coalesce(NEW.holder_name, 'a party member') END;
    ELSIF NEW.quantity <> OLD.quantity THEN
      msg := 'changed ' || NEW.name || ' from ' || OLD.quantity || ' to ' || NEW.quantity;
    ELSIF NEW.name <> OLD.name THEN
      msg := 'renamed ' || OLD.name || ' to ' || NEW.name;
    END IF;
  END IF;
  IF msg IS NOT NULL THEN
    INSERT INTO public.campaign_loot_log (campaign_id, actor_id, actor_name, message)
    VALUES (cid, auth.uid(), who, left(msg, 400));
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_campaign_loot() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_log_campaign_loot_write ON public.campaign_loot;
CREATE TRIGGER trg_log_campaign_loot_write BEFORE UPDATE ON public.campaign_loot
  FOR EACH ROW EXECUTE FUNCTION public.log_campaign_loot();
DROP TRIGGER IF EXISTS trg_log_campaign_loot_change ON public.campaign_loot;
CREATE TRIGGER trg_log_campaign_loot_change AFTER INSERT OR DELETE ON public.campaign_loot
  FOR EACH ROW EXECUTE FUNCTION public.log_campaign_loot();

CREATE OR REPLACE FUNCTION public.log_party_purse()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parts text[] := '{}';
  before_row public.campaign_party_purse;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.campaign_id <> OLD.campaign_id THEN RAISE EXCEPTION 'The purse can''t move to another campaign'; END IF;
    NEW.updated_at := now();
    before_row := OLD;
  ELSE
    before_row := ROW(NEW.campaign_id, 0, 0, 0, 0, 0, now())::public.campaign_party_purse;
  END IF;
  IF NEW.pp <> before_row.pp THEN parts := parts || (CASE WHEN NEW.pp > before_row.pp THEN '+' ELSE '' END || (NEW.pp - before_row.pp) || ' pp'); END IF;
  IF NEW.gp <> before_row.gp THEN parts := parts || (CASE WHEN NEW.gp > before_row.gp THEN '+' ELSE '' END || (NEW.gp - before_row.gp) || ' gp'); END IF;
  IF NEW.ep <> before_row.ep THEN parts := parts || (CASE WHEN NEW.ep > before_row.ep THEN '+' ELSE '' END || (NEW.ep - before_row.ep) || ' ep'); END IF;
  IF NEW.sp <> before_row.sp THEN parts := parts || (CASE WHEN NEW.sp > before_row.sp THEN '+' ELSE '' END || (NEW.sp - before_row.sp) || ' sp'); END IF;
  IF NEW.cp <> before_row.cp THEN parts := parts || (CASE WHEN NEW.cp > before_row.cp THEN '+' ELSE '' END || (NEW.cp - before_row.cp) || ' cp'); END IF;
  IF cardinality(parts) > 0 THEN
    INSERT INTO public.campaign_loot_log (campaign_id, actor_id, actor_name, message)
    VALUES (NEW.campaign_id, auth.uid(), public.loot_actor_name(NEW.campaign_id), 'changed the party purse: ' || array_to_string(parts, ', '));
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_party_purse() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_log_party_purse ON public.campaign_party_purse;
CREATE TRIGGER trg_log_party_purse BEFORE INSERT OR UPDATE ON public.campaign_party_purse
  FOR EACH ROW EXECUTE FUNCTION public.log_party_purse();

-- 4. Lore wiki: pages for people (NPCs) -----------------------------------------------
ALTER TABLE public.lore_pages DROP CONSTRAINT IF EXISTS lore_pages_category_check;
ALTER TABLE public.lore_pages ADD CONSTRAINT lore_pages_category_check
  CHECK (category IN ('location', 'faction', 'npc', 'deity', 'history', 'item', 'other'));

-- 5. Homebrew items, spells and monsters -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_homebrew (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('item', 'spell', 'monster')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 20000),
  visible_to_players boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_homebrew_campaign ON public.campaign_homebrew(campaign_id, kind, name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_homebrew TO authenticated;
GRANT ALL ON public.campaign_homebrew TO service_role;
REVOKE ALL ON public.campaign_homebrew FROM anon;
ALTER TABLE public.campaign_homebrew ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages homebrew" ON public.campaign_homebrew;
CREATE POLICY "DM manages homebrew" ON public.campaign_homebrew FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Members read shared homebrew" ON public.campaign_homebrew;
CREATE POLICY "Members read shared homebrew" ON public.campaign_homebrew FOR SELECT TO authenticated
  USING (visible_to_players AND public.is_campaign_member(campaign_id));
DROP TRIGGER IF EXISTS campaign_homebrew_updated_at ON public.campaign_homebrew;
CREATE TRIGGER campaign_homebrew_updated_at BEFORE UPDATE ON public.campaign_homebrew
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Live updates ---------------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_session_polls; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_session_votes; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_loot; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_party_purse; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_loot_log; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_homebrew; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
