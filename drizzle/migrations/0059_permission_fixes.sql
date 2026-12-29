-- Permission fixes from code-checker's 27 Dec review (medium items 9, 10, 11, 12, 29, 30, 35).
-- Safe to run more than once.
--
--  9) Players could set the DM's flags on their own rows: spells.gm_approved / gm_denied,
--     characters.level_up_approved_by_dm, pending_level_up and experience_points.
--     A guard trigger now keeps those as they were unless the change comes from the DM
--     team of a campaign the character is in, or from the server's own functions
--     (dm_award, dm_set_level_up, review_homebrew run as the database owner).
-- 10) Join codes could be guessed with no limit. Wrong codes are now counted per
--     account: after 20 wrong codes in an hour, code lookups stop for that hour.
--     Codes must look like codes (letters and digits, 6 to 12 long) from now on.
-- 11) A DM could send a notification to any user id. The insert rule now needs the
--     receiver to be a player in that campaign (and the membership and character to match).
-- 12) Handout, campaign map and portrait pictures are only ever opened through signed
--     links, so their buckets are made private: a picture's plain address stops working.
-- 29) is_campaign_person() and campaign_has_character() told any signed-in account
--     who is in a campaign. They now answer only to people in that campaign (or the
--     character's owner), and is_campaign_person() counts co-DMs, so whispers and voice
--     to a co-DM work.
-- 30) Storage rules cast the first folder of every file path to uuid, which errors on a
--     path that isn't a uuid. They now compare safely.
-- 35) Missing indexes for common lookups.
-- 22) Players' combat screens reload when the fight changes, but they only hear about
--     combat_sessions. Any change to a fight's combatants now touches its session row,
--     so HP, conditions and new monsters show up for players straight away.
-- 26) refund_backstory_generation(): lets the server give a backstory back when the
--     AI call fails, so the server can count a generation before calling the AI.

-- ---------------------------------------------------------------------------
-- 9) DM-only flags
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dm_team_of_character(_character_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_members m
                  WHERE m.character_id = _character_id AND public.is_campaign_dm(m.campaign_id))
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.dm_team_of_character(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.dm_team_of_character(uuid) TO authenticated, service_role;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.trg_character_dm_flags()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- Only direct writes from the app are checked. The server's own functions
  -- (SECURITY DEFINER, running as the owner) and the server key pass.
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.pending_level_up := false;
    NEW.level_up_approved_by_dm := false;
    RETURN NEW;
  END IF;
  IF (NEW.experience_points IS DISTINCT FROM OLD.experience_points
      OR (NEW.pending_level_up AND NOT OLD.pending_level_up)
      OR (NEW.level_up_approved_by_dm AND NOT OLD.level_up_approved_by_dm))
     AND NOT public.dm_team_of_character(OLD.id) THEN
    NEW.experience_points := OLD.experience_points;
    -- A player may still clear the flags (that's how a level-up is used up).
    IF NEW.pending_level_up AND NOT OLD.pending_level_up THEN NEW.pending_level_up := false; END IF;
    IF NEW.level_up_approved_by_dm AND NOT OLD.level_up_approved_by_dm THEN NEW.level_up_approved_by_dm := false; END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_character_dm_flags() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS character_dm_flags ON public.characters;
--> statement-breakpoint
CREATE TRIGGER character_dm_flags BEFORE INSERT OR UPDATE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.trg_character_dm_flags();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.trg_spell_dm_flags()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF public.dm_team_of_character(NEW.character_id) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    -- A homebrew spell starts unreviewed, unless it is one the DM shared with the
    -- campaign (players add those from the campaign's homebrew list).
    IF coalesce(NEW.is_homebrew, false) AND (NEW.gm_approved OR NEW.gm_denied)
       AND NOT EXISTS (
         SELECT 1 FROM public.campaign_homebrew h
           JOIN public.campaign_members m ON m.campaign_id = h.campaign_id
          WHERE m.character_id = NEW.character_id AND h.kind = 'spell'
            AND lower(btrim(h.name)) = lower(btrim(coalesce(NEW.name, ''))))
    THEN
      NEW.gm_approved := false;
      NEW.gm_denied := false;
    END IF;
    RETURN NEW;
  END IF;
  -- Updates: the review result stays the DM's.
  IF coalesce(NEW.is_homebrew, false) AND NOT coalesce(OLD.is_homebrew, false) THEN
    NEW.gm_approved := false;
    NEW.gm_denied := false;
  ELSE
    NEW.gm_approved := OLD.gm_approved;
    NEW.gm_denied := OLD.gm_denied;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_spell_dm_flags() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS spell_dm_flags ON public.spells;
--> statement-breakpoint
CREATE TRIGGER spell_dm_flags BEFORE INSERT OR UPDATE ON public.spells
  FOR EACH ROW EXECUTE FUNCTION public.trg_spell_dm_flags();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 10) Join codes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.join_code_misses (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  missed_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS join_code_misses_user_time ON public.join_code_misses (user_id, missed_at);
--> statement-breakpoint
REVOKE ALL ON public.join_code_misses FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT ALL ON public.join_code_misses TO service_role;
--> statement-breakpoint
ALTER TABLE public.join_code_misses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$ BEGIN
  IF to_regprocedure('public.require_verified_account(regclass)') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.join_code_misses'::regclass
                      AND polname = 'Verified accounts only') THEN
    PERFORM public.require_verified_account('public.join_code_misses');
  END IF;
END $$;
--> statement-breakpoint

-- Raises when this account has typed too many wrong codes in the last hour.
CREATE OR REPLACE FUNCTION public.join_code_gate()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM public.join_code_misses WHERE user_id = auth.uid() AND missed_at < now() - interval '1 hour';
  IF (SELECT count(*) FROM public.join_code_misses WHERE user_id = auth.uid()) >= 20 THEN
    RAISE EXCEPTION 'Too many wrong codes. Try again in an hour.' USING ERRCODE = '42501';
  END IF;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.join_code_gate() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.join_code_missed()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.join_code_misses (user_id) SELECT auth.uid() WHERE auth.uid() IS NOT NULL
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.join_code_missed() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

-- Same as 0055, now counting wrong codes. (VOLATILE: it writes the count.)
CREATE OR REPLACE FUNCTION public.preview_campaign(_code text)
RETURNS TABLE (name text, description text, dm_display_name text, is_own boolean, already_member boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_verified_account() THEN RETURN; END IF;
  PERFORM public.join_code_gate();
  RETURN QUERY
  SELECT c.name,
         c.description,
         coalesce(p.display_name, 'Unknown DM'),
         c.dm_user_id = auth.uid(),
         EXISTS (SELECT 1 FROM public.campaign_members m
                 WHERE m.campaign_id = c.id AND m.player_user_id = auth.uid())
  FROM public.campaigns c
  LEFT JOIN public.user_profiles p ON p.user_id = c.dm_user_id
  WHERE c.join_code = upper(trim(_code))
  LIMIT 1;
  IF NOT FOUND THEN PERFORM public.join_code_missed(); END IF;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.preview_campaign(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.preview_campaign(text) TO authenticated;
--> statement-breakpoint

-- Same as 0022, now counting wrong codes. A wrong code returns no id instead of an
-- error, because an error would undo the count; the app shows "No campaign with that code."
CREATE OR REPLACE FUNCTION public.join_campaign(_code text, _character_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid uuid := auth.uid();
  camp public.campaigns;
  mid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'You need to be signed in to join a campaign.'; END IF;
  IF NOT public.is_verified_account() THEN RAISE EXCEPTION 'Verify your email before joining a campaign.'; END IF;
  PERFORM public.join_code_gate();

  SELECT * INTO camp FROM public.campaigns WHERE join_code = upper(trim(_code));
  IF NOT FOUND THEN
    PERFORM public.join_code_missed();
    RETURN NULL;
  END IF;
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

-- Same as 0054 (with 0055's verified check), now counting wrong codes. A wrong code
-- returns no row instead of an error; the app already shows "No campaign has that code."
CREATE OR REPLACE FUNCTION public.use_campaign_code(_code text)
RETURNS TABLE (campaign_id uuid, campaign_name text, joined_as text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  me uuid := auth.uid();
  k public.campaign_access_codes%ROWTYPE;
  c public.campaigns%ROWTYPE;
  clean text := upper(regexp_replace(coalesce(_code, ''), '[^A-Za-z0-9]', '', 'g'));
  role text;
BEGIN
  IF NOT public.is_verified_account() THEN
    RAISE EXCEPTION 'Please verify your email first.' USING ERRCODE = '42501';
  END IF;
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF char_length(clean) <> 8 THEN RAISE EXCEPTION 'That code doesn''t look right. It has 8 letters and numbers.'; END IF;
  PERFORM public.join_code_gate();
  SELECT * INTO k FROM public.campaign_access_codes a WHERE a.co_dm_code = clean OR a.spectate_code = clean;
  IF NOT FOUND THEN
    PERFORM public.join_code_missed();
    RETURN;
  END IF;
  SELECT * INTO c FROM public.campaigns WHERE id = k.campaign_id;
  IF c.dm_user_id = me THEN RAISE EXCEPTION 'That''s your own campaign.'; END IF;
  IF k.co_dm_code = clean THEN
    IF k.co_dm_code_until IS NOT NULL AND k.co_dm_code_until < now() THEN RAISE EXCEPTION 'That co-DM code has run out. Ask the DM for a new one.'; END IF;
    IF EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = c.id AND m.player_user_id = me) THEN
      RAISE EXCEPTION 'You play in this campaign. Leave it as a player first, then join as co-DM.';
    END IF;
    IF (SELECT count(*) FROM public.campaign_co_dms d WHERE d.campaign_id = c.id) >= 3 THEN RAISE EXCEPTION 'This campaign already has 3 co-DMs.'; END IF;
    INSERT INTO public.campaign_co_dms (campaign_id, user_id) VALUES (c.id, me) ON CONFLICT DO NOTHING;
    DELETE FROM public.campaign_spectators s WHERE s.campaign_id = c.id AND s.user_id = me;
    -- One use: the owner makes a new code for the next co-DM.
    UPDATE public.campaign_access_codes SET co_dm_code = NULL, co_dm_code_until = NULL, updated_at = now() WHERE campaign_access_codes.campaign_id = c.id;
    role := 'co_dm';
  ELSE
    IF EXISTS (SELECT 1 FROM public.campaign_co_dms d WHERE d.campaign_id = c.id AND d.user_id = me) THEN RAISE EXCEPTION 'You''re already a co-DM there.'; END IF;
    IF (SELECT count(*) FROM public.campaign_spectators s WHERE s.campaign_id = c.id) >= 50 THEN RAISE EXCEPTION 'This campaign has 50 spectators already.'; END IF;
    INSERT INTO public.campaign_spectators (campaign_id, user_id) VALUES (c.id, me) ON CONFLICT DO NOTHING;
    role := 'spectator';
  END IF;
  RETURN QUERY SELECT c.id, c.name, role;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.use_campaign_code(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.use_campaign_code(text) TO authenticated;
--> statement-breakpoint

-- New and changed join codes must look like codes. Existing codes are left as they are.
DO $$ BEGIN
  ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_join_code_format
    CHECK (join_code IS NULL OR join_code ~ '^[A-Z0-9]{6,12}$') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 11) Notifications only to players of that campaign
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "dm sends notifications for own campaign" ON public.player_notifications;
--> statement-breakpoint
CREATE POLICY "dm sends notifications for own campaign" ON public.player_notifications FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = from_user_id AND campaign_id IS NOT NULL AND public.is_campaign_dm(campaign_id)
    AND char_length(message) <= 500
    AND EXISTS (
      SELECT 1 FROM public.campaign_members m
       WHERE m.campaign_id = player_notifications.campaign_id
         AND m.player_user_id = player_notifications.player_user_id
         AND (player_notifications.membership_id IS NULL OR m.id = player_notifications.membership_id)
         AND (player_notifications.character_id IS NULL OR m.character_id = player_notifications.character_id)
    )
  );
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 12) Picture buckets private (the app only uses signed links for these)
-- ---------------------------------------------------------------------------
UPDATE storage.buckets SET public = false
 WHERE id IN ('handouts', 'campaign-maps', 'character-portraits') AND public;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 29) Membership checks answer only to people in the campaign
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_campaign_person(_campaign_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH person(uid) AS (
    SELECT c.dm_user_id FROM public.campaigns c WHERE c.id = _campaign_id
    UNION ALL SELECT m.player_user_id FROM public.campaign_members m WHERE m.campaign_id = _campaign_id
    UNION ALL SELECT d.user_id FROM public.campaign_co_dms d WHERE d.campaign_id = _campaign_id
  )
  -- The server (no signed-in user) may ask about anyone; a signed-in user only about
  -- a campaign they are in themselves.
  SELECT (auth.uid() IS NULL OR EXISTS (SELECT 1 FROM person WHERE uid = auth.uid()))
     AND EXISTS (SELECT 1 FROM person WHERE uid = _user_id)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.campaign_has_character(_campaign_id uuid, _character_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT (auth.uid() IS NULL
          OR public.is_campaign_dm(_campaign_id)
          OR EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.player_user_id = auth.uid())
          OR EXISTS (SELECT 1 FROM public.characters ch WHERE ch.id = _character_id AND ch.user_id = auth.uid()))
     AND EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.character_id = _character_id)
$$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 30) Storage rules: read the first folder as a uuid without erroring
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.try_uuid(_s text)
RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
BEGIN
  RETURN _s::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.try_uuid(text) TO authenticated, service_role;
--> statement-breakpoint
DROP POLICY IF EXISTS "Co-DMs manage battle map pictures" ON storage.objects;
--> statement-breakpoint
CREATE POLICY "Co-DMs manage battle map pictures" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'battle-maps' AND public.is_campaign_co_dm(public.try_uuid((storage.foldername(objects.name))[1])))
  WITH CHECK (bucket_id = 'battle-maps' AND public.is_campaign_co_dm(public.try_uuid((storage.foldername(objects.name))[1])));
--> statement-breakpoint
DROP POLICY IF EXISTS "Co-DMs manage handout pictures" ON storage.objects;
--> statement-breakpoint
CREATE POLICY "Co-DMs manage handout pictures" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'handouts' AND public.is_campaign_co_dm(public.try_uuid((storage.foldername(objects.name))[1])))
  WITH CHECK (bucket_id = 'handouts' AND public.is_campaign_co_dm(public.try_uuid((storage.foldername(objects.name))[1])));
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 35) Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_campaign_members_character ON public.campaign_members (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_skills_character ON public.skills (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_spells_character ON public.spells (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_attacks_character ON public.attacks (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_equipment_character ON public.equipment (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_sessions_character ON public.sessions (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_npcs_character ON public.npcs (character_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_party_status_campaign ON public.party_status (campaign_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_chat_sender_time ON public.campaign_chat_messages (sender_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_whispers_sender_time ON public.campaign_whispers (sender_id, created_at);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 26) Backstory refund (server only), like refund_portrait_generation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_backstory_generation(_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE public.ai_backstory_usage SET used = greatest(0, used - 1), updated_at = now() WHERE user_id = _user_id;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.refund_backstory_generation(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.refund_backstory_generation(uuid) TO service_role;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 22) Combatant changes touch their fight, so players' screens reload
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_combatants_touch_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.combat_sessions s SET updated_at = now()
     WHERE s.id IN (SELECT DISTINCT combat_session_id FROM old_rows);
  ELSE
    UPDATE public.combat_sessions s SET updated_at = now()
     WHERE s.id IN (SELECT DISTINCT combat_session_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_combatants_touch_session() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS combatants_touch_session_ins ON public.combat_combatants;
--> statement-breakpoint
CREATE TRIGGER combatants_touch_session_ins AFTER INSERT ON public.combat_combatants
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.trg_combatants_touch_session();
--> statement-breakpoint
DROP TRIGGER IF EXISTS combatants_touch_session_upd ON public.combat_combatants;
--> statement-breakpoint
CREATE TRIGGER combatants_touch_session_upd AFTER UPDATE ON public.combat_combatants
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.trg_combatants_touch_session();
--> statement-breakpoint
DROP TRIGGER IF EXISTS combatants_touch_session_del ON public.combat_combatants;
--> statement-breakpoint
CREATE TRIGGER combatants_touch_session_del AFTER DELETE ON public.combat_combatants
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.trg_combatants_touch_session();
