-- DM sheet review (Dec 2026).
-- A DM can look over a player's sheet (only when the player shares it), fix a
-- few key fields, and mark it "approved" or "changes asked", with a short note.
-- The player sees the result on their sheet, and both sides see when the sheet
-- has changed since it was approved.
--
-- Players keep full control of their own sheet: the DM never gets general
-- write access to it. The only DM writes go through dm_fix_sheet(), which is
-- limited to a fixed list of fields and logs every change.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS public.character_sheet_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('approved', 'changes')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  reviewed_by uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  -- The key parts of the sheet when it was reviewed, to spot later changes.
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- What the DM changed with dm_fix_sheet(), newest last.
  fixes jsonb NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (campaign_id, character_id)
);

ALTER TABLE public.character_sheet_reviews ENABLE ROW LEVEL SECURITY;

-- Read: the campaign's DM and the character's owner. No direct writes; the
-- functions below are the only way in.
DROP POLICY IF EXISTS "DM and owner read sheet reviews" ON public.character_sheet_reviews;
CREATE POLICY "DM and owner read sheet reviews" ON public.character_sheet_reviews
  FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_character_owner(character_id));

REVOKE ALL ON public.character_sheet_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.character_sheet_reviews TO authenticated;

-- ---------------------------------------------------------------------------
-- The parts of a sheet a review is about. Gear, money and current HP change
-- during play all the time, so they are left out.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sheet_review_snapshot(_character_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'class_level', coalesce(c.class_level, ''),
    'class_level_2', coalesce(c.class_level_2, ''),
    'race', coalesce(c.race, ''),
    'background', coalesce(c.background, ''),
    'hp_max', coalesce(c.hp_max, 0),
    'armor_class', coalesce(c.armor_class, 0),
    'speed', coalesce(c.speed, 0),
    'scores', (
      SELECT jsonb_build_object(
        'strength', a.strength, 'dexterity', a.dexterity, 'constitution', a.constitution,
        'intelligence', a.intelligence, 'wisdom', a.wisdom, 'charisma', a.charisma)
      FROM public.ability_scores a WHERE a.character_id = c.id LIMIT 1
    ),
    'proficient', coalesce((
      SELECT jsonb_agg(s.kind || ':' || s.name ORDER BY s.kind, s.name)
      FROM (SELECT DISTINCT kind, name FROM public.skills
            WHERE character_id = c.id AND proficient) s
    ), '[]'::jsonb)
  )
  FROM public.characters c
  WHERE c.id = _character_id;
$function$;
-- Internal helper only.
REVOKE ALL ON FUNCTION public.sheet_review_snapshot(uuid) FROM PUBLIC, anon, authenticated;

-- The caller must be the DM of the campaign, and the character must be in it
-- with its sheet shared with the DM.
CREATE OR REPLACE FUNCTION public.assert_dm_can_review(_campaign_id uuid, _character_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can review sheets';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.campaign_members m
    WHERE m.campaign_id = _campaign_id AND m.character_id = _character_id AND m.share_sheet_with_dm
  ) THEN
    RAISE EXCEPTION 'This player has not shared their sheet with you';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.assert_dm_can_review(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- DM: approve a sheet, or ask for changes, with an optional note.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dm_review_sheet(_campaign_id uuid, _character_id uuid, _status text, _note text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.assert_dm_can_review(_campaign_id, _character_id);
  IF _status NOT IN ('approved', 'changes') THEN RAISE EXCEPTION 'Unknown review status'; END IF;
  INSERT INTO public.character_sheet_reviews (campaign_id, character_id, status, note, reviewed_by, reviewed_at, snapshot)
  VALUES (_campaign_id, _character_id, _status, left(coalesce(_note, ''), 1000), auth.uid(), now(),
          public.sheet_review_snapshot(_character_id))
  ON CONFLICT (campaign_id, character_id) DO UPDATE
    SET status = EXCLUDED.status, note = EXCLUDED.note, reviewed_by = EXCLUDED.reviewed_by,
        reviewed_at = EXCLUDED.reviewed_at, snapshot = EXCLUDED.snapshot;
END;
$function$;
REVOKE ALL ON FUNCTION public.dm_review_sheet(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_review_sheet(uuid, uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- DM: fix a few key fields on a shared sheet. Anything not on this list is
-- ignored. Every change is logged on the review, and an approval stays valid
-- after the DM's own fix.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dm_fix_sheet(_campaign_id uuid, _character_id uuid, _patch jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  k text;
  changed text[] := '{}';
  text_fields text[] := ARRAY['class_level', 'class_level_2', 'race', 'background', 'alignment',
                              'languages', 'armor_prof', 'weapons_prof', 'tools_prof'];
  int_fields text[] := ARRAY['hp_max', 'armor_class', 'speed'];
  score_fields text[] := ARRAY['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
  v_text text;
  v_int integer;
BEGIN
  PERFORM public.assert_dm_can_review(_campaign_id, _character_id);
  IF _patch IS NULL OR jsonb_typeof(_patch) <> 'object' THEN RAISE EXCEPTION 'Nothing to change'; END IF;

  FOR k IN SELECT jsonb_object_keys(_patch) LOOP
    IF k = ANY (text_fields) THEN
      v_text := left(coalesce(_patch ->> k, ''), 200);
      EXECUTE format('UPDATE public.characters SET %I = $1 WHERE id = $2', k)
        USING (CASE WHEN k = 'class_level_2' AND v_text = '' THEN NULL ELSE v_text END), _character_id;
      changed := changed || k;
    ELSIF k = ANY (int_fields) THEN
      BEGIN
        v_int := (_patch ->> k)::integer;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION '% must be a whole number', k;
      END;
      v_int := greatest(0, least(v_int, 999));
      EXECUTE format('UPDATE public.characters SET %I = $1 WHERE id = $2', k) USING v_int, _character_id;
      IF k = 'hp_max' THEN
        UPDATE public.characters SET hp_current = least(hp_current, v_int) WHERE id = _character_id;
      END IF;
      changed := changed || k;
    ELSIF k = ANY (score_fields) THEN
      BEGIN
        v_int := (_patch ->> k)::integer;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION '% must be a whole number', k;
      END;
      v_int := greatest(1, least(v_int, 30));
      INSERT INTO public.ability_scores (character_id) VALUES (_character_id) ON CONFLICT (character_id) DO NOTHING;
      EXECUTE format('UPDATE public.ability_scores SET %I = $1 WHERE character_id = $2', k) USING v_int, _character_id;
      changed := changed || k;
    END IF;
  END LOOP;

  IF array_length(changed, 1) IS NULL THEN RETURN; END IF;

  UPDATE public.character_sheet_reviews r
     -- Keep the newest 50 fixes.
     SET fixes = (CASE WHEN jsonb_array_length(r.fixes) >= 50 THEN r.fixes - 0 ELSE r.fixes END)
                 || jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'fields', to_jsonb(changed))),
         snapshot = CASE WHEN r.status = 'approved' THEN public.sheet_review_snapshot(_character_id) ELSE r.snapshot END
   WHERE r.campaign_id = _campaign_id AND r.character_id = _character_id;
  IF NOT FOUND THEN
    -- No review yet: start one in "changes" so the fix is still logged.
    INSERT INTO public.character_sheet_reviews (campaign_id, character_id, status, note, reviewed_by, snapshot, fixes)
    VALUES (_campaign_id, _character_id, 'changes', '', auth.uid(), public.sheet_review_snapshot(_character_id),
            jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'fields', to_jsonb(changed))));
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.dm_fix_sheet(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_fix_sheet(uuid, uuid, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- Reading reviews, with "changed since the review" worked out on the server.
-- ---------------------------------------------------------------------------
-- DM: every review in one of their campaigns.
CREATE OR REPLACE FUNCTION public.campaign_sheet_reviews(_campaign_id uuid)
RETURNS TABLE (character_id uuid, status text, note text, reviewed_at timestamptz, changed boolean, fix_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.character_id, r.status, r.note, r.reviewed_at,
         r.snapshot IS DISTINCT FROM public.sheet_review_snapshot(r.character_id),
         jsonb_array_length(r.fixes)
  FROM public.character_sheet_reviews r
  JOIN public.campaigns c ON c.id = r.campaign_id
  JOIN public.campaign_members m ON m.campaign_id = r.campaign_id AND m.character_id = r.character_id
  WHERE r.campaign_id = _campaign_id AND c.dm_user_id = auth.uid();
$function$;
REVOKE ALL ON FUNCTION public.campaign_sheet_reviews(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_sheet_reviews(uuid) TO authenticated;

-- Player: the reviews of one of their own characters, in campaigns it's still in.
CREATE OR REPLACE FUNCTION public.my_sheet_reviews(_character_id uuid)
RETURNS TABLE (campaign_id uuid, campaign_name text, status text, note text, reviewed_at timestamptz, changed boolean, fix_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.campaign_id, c.name, r.status, r.note, r.reviewed_at,
         r.snapshot IS DISTINCT FROM public.sheet_review_snapshot(r.character_id),
         jsonb_array_length(r.fixes)
  FROM public.character_sheet_reviews r
  JOIN public.campaigns c ON c.id = r.campaign_id
  JOIN public.characters ch ON ch.id = r.character_id
  JOIN public.campaign_members m ON m.campaign_id = r.campaign_id AND m.character_id = r.character_id
  WHERE r.character_id = _character_id AND ch.user_id = auth.uid()
  ORDER BY r.reviewed_at DESC;
$function$;
REVOKE ALL ON FUNCTION public.my_sheet_reviews(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_sheet_reviews(uuid) TO authenticated;
