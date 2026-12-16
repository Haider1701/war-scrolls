-- Character legacy: retire a hero or mark them fallen, keep them in a hall of fame,
-- and let a new character carry on their legacy with one heirloom.

ALTER TABLE public.characters
  ADD COLUMN IF NOT EXISTS fate text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS fate_at timestamptz,
  ADD COLUMN IF NOT EXISTS epitaph text,
  ADD COLUMN IF NOT EXISTS legacy_from uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS legacy_gift text;

DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_fate_check CHECK (fate IN ('active', 'retired', 'fallen'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_legacy_text_check CHECK (char_length(coalesce(epitaph, '')) <= 500 AND char_length(coalesce(legacy_gift, '')) <= 200);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- legacy_from / legacy_gift only change through claim_legacy(), so nobody can point at someone else's hero.
CREATE OR REPLACE FUNCTION public.characters_guard_legacy()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('ember.legacy_ok', true), '') = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.legacy_from IS NOT NULL OR NEW.legacy_gift IS NOT NULL THEN
      NEW.legacy_from := NULL; NEW.legacy_gift := NULL;
    END IF;
  ELSIF NEW.legacy_from IS DISTINCT FROM OLD.legacy_from OR NEW.legacy_gift IS DISTINCT FROM OLD.legacy_gift THEN
    -- ON DELETE SET NULL from the old hero is fine.
    IF NOT (NEW.legacy_from IS NULL AND NEW.legacy_gift IS NOT DISTINCT FROM OLD.legacy_gift) THEN
      RAISE EXCEPTION 'Use "Carry on a legacy" to change that';
    END IF;
  END IF;
  IF NEW.fate IS DISTINCT FROM 'active' AND (TG_OP = 'INSERT' OR OLD.fate IS DISTINCT FROM NEW.fate) THEN
    NEW.fate_at := now();
  ELSIF NEW.fate = 'active' THEN
    NEW.fate_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS characters_guard_legacy ON public.characters;
CREATE TRIGGER characters_guard_legacy BEFORE INSERT OR UPDATE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.characters_guard_legacy();

-- A campaign's wall of heroes. Written by set_character_fate() for player heroes; the DM may add NPCs.
CREATE TABLE IF NOT EXISTS public.campaign_memorials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  title text CHECK (char_length(coalesce(title, '')) <= 160),
  image_url text CHECK (char_length(coalesce(image_url, '')) <= 1000),
  fate text NOT NULL CHECK (fate IN ('retired', 'fallen')),
  epitaph text CHECK (char_length(coalesce(epitaph, '')) <= 500),
  player_name text CHECK (char_length(coalesce(player_name, '')) <= 80),
  inscribed_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS campaign_memorials_one_per_hero ON public.campaign_memorials (campaign_id, character_id) WHERE character_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS campaign_memorials_campaign ON public.campaign_memorials (campaign_id, created_at DESC);
ALTER TABLE public.campaign_memorials ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_memorials TO authenticated;
GRANT ALL ON public.campaign_memorials TO service_role;

DROP POLICY IF EXISTS "members read memorials" ON public.campaign_memorials;
CREATE POLICY "members read memorials" ON public.campaign_memorials FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "dm adds npc memorials" ON public.campaign_memorials;
CREATE POLICY "dm adds npc memorials" ON public.campaign_memorials FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id) AND character_id IS NULL);
DROP POLICY IF EXISTS "dm edits memorials" ON public.campaign_memorials;
CREATE POLICY "dm edits memorials" ON public.campaign_memorials FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "dm removes memorials" ON public.campaign_memorials;
CREATE POLICY "dm removes memorials" ON public.campaign_memorials FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- A DM may not move a memorial to another campaign or attach it to a hero.
CREATE OR REPLACE FUNCTION public.campaign_memorials_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('ember.legacy_ok', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.campaign_id IS DISTINCT FROM OLD.campaign_id OR NEW.character_id IS DISTINCT FROM OLD.character_id THEN
    IF NOT (NEW.character_id IS NULL AND NEW.campaign_id = OLD.campaign_id) THEN
      RAISE EXCEPTION 'A memorial stays with its campaign and hero';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS campaign_memorials_guard ON public.campaign_memorials;
CREATE TRIGGER campaign_memorials_guard BEFORE UPDATE ON public.campaign_memorials
  FOR EACH ROW EXECUTE FUNCTION public.campaign_memorials_guard();

-- Retire, mark fallen, or bring back one of your own heroes. Updates the hall of fame in every campaign they're in.
CREATE OR REPLACE FUNCTION public.set_character_fate(_character_id uuid, _fate text, _epitaph text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.characters%ROWTYPE;
  who text;
  n integer := 0;
BEGIN
  IF _fate NOT IN ('active', 'retired', 'fallen') THEN RAISE EXCEPTION 'Pick retired, fallen or active'; END IF;
  SELECT * INTO c FROM public.characters WHERE id = _character_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'That isn''t one of your characters' USING ERRCODE = '42501'; END IF;
  UPDATE public.characters SET fate = _fate, epitaph = nullif(left(trim(coalesce(_epitaph, '')), 500), '')
    WHERE id = _character_id;
  IF _fate = 'active' THEN
    DELETE FROM public.campaign_memorials WHERE character_id = _character_id;
    RETURN 0;
  END IF;
  SELECT nullif(trim(display_name), '') INTO who FROM public.user_profiles WHERE user_id = auth.uid();
  INSERT INTO public.campaign_memorials (campaign_id, character_id, name, title, image_url, fate, epitaph, player_name, inscribed_by)
  SELECT m.campaign_id, c.id, left(coalesce(nullif(trim(c.name), ''), 'Unnamed hero'), 80),
         left(trim(both ' ·' from concat_ws(' · ', nullif(c.race, ''), nullif(c.class_level, ''))), 160),
         left(nullif(c.image_url, ''), 1000), _fate, nullif(left(trim(coalesce(_epitaph, '')), 500), ''), left(who, 80), auth.uid()
    FROM public.campaign_members m WHERE m.character_id = c.id
  ON CONFLICT (campaign_id, character_id) WHERE character_id IS NOT NULL
  DO UPDATE SET fate = EXCLUDED.fate, epitaph = EXCLUDED.epitaph, name = EXCLUDED.name, title = EXCLUDED.title,
                image_url = EXCLUDED.image_url, created_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_character_fate(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_character_fate(uuid, text, text) TO authenticated, service_role;

-- A new hero carries on an old one's legacy, once, optionally taking one item as an heirloom.
CREATE OR REPLACE FUNCTION public.claim_legacy(_new uuid, _old uuid, _item uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n public.characters%ROWTYPE;
  o public.characters%ROWTYPE;
  item_name text;
  gift text;
BEGIN
  SELECT * INTO n FROM public.characters WHERE id = _new AND user_id = auth.uid() FOR UPDATE;
  SELECT * INTO o FROM public.characters WHERE id = _old AND user_id = auth.uid();
  IF n.id IS NULL OR o.id IS NULL THEN RAISE EXCEPTION 'Both heroes must be yours' USING ERRCODE = '42501'; END IF;
  IF n.id = o.id THEN RAISE EXCEPTION 'A hero can''t carry on their own legacy'; END IF;
  IF o.fate = 'active' THEN RAISE EXCEPTION 'Retire that hero or mark them fallen first'; END IF;
  IF n.fate <> 'active' THEN RAISE EXCEPTION 'Only an active hero can carry on a legacy'; END IF;
  IF n.legacy_from IS NOT NULL OR n.legacy_gift IS NOT NULL THEN RAISE EXCEPTION 'This hero already carries a legacy'; END IF;
  IF o.legacy_from = n.id THEN RAISE EXCEPTION 'That would make a loop'; END IF;
  IF _item IS NOT NULL THEN
    SELECT name INTO item_name FROM public.equipment WHERE id = _item AND character_id = o.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That item isn''t in their gear'; END IF;
    UPDATE public.equipment SET character_id = n.id, attuned = false WHERE id = _item;
  END IF;
  gift := left(CASE WHEN item_name IS NOT NULL
    THEN format('Heirloom: %s, from %s', coalesce(nullif(trim(item_name), ''), 'an item'), coalesce(nullif(trim(o.name), ''), 'an old hero'))
    ELSE format('Carries on the legacy of %s', coalesce(nullif(trim(o.name), ''), 'an old hero')) END, 200);
  PERFORM set_config('ember.legacy_ok', 'on', true);
  UPDATE public.characters SET legacy_from = o.id, legacy_gift = gift WHERE id = n.id;
  PERFORM set_config('ember.legacy_ok', '', true);
  RETURN gift;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_legacy(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_legacy(uuid, uuid, uuid) TO authenticated, service_role;
