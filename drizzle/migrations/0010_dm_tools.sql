-- Roadmap: low-effort DM tools.
--  * Whispers: private messages between the DM and one player in a campaign.
--  * Session prep checklist and custom random tables: DM-only.
--  * In-world calendar: the campaign's current date, which players can read.

-- Whispers ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_whispers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid(),
  recipient_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_whispers_campaign ON public.campaign_whispers(campaign_id, created_at);
CREATE INDEX IF NOT EXISTS idx_whispers_recipient ON public.campaign_whispers(recipient_id) WHERE read_at IS NULL;

GRANT SELECT, INSERT, DELETE ON public.campaign_whispers TO authenticated;
GRANT ALL ON public.campaign_whispers TO service_role;
REVOKE ALL ON public.campaign_whispers FROM anon;
ALTER TABLE public.campaign_whispers ENABLE ROW LEVEL SECURITY;

-- Only the two people in a whisper can read it. Not even other players or other DMs.
DROP POLICY IF EXISTS "Whisper sender and recipient read" ON public.campaign_whispers;
CREATE POLICY "Whisper sender and recipient read" ON public.campaign_whispers FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

-- The DM can whisper to a player in the campaign; a player can whisper only to their DM.
DROP POLICY IF EXISTS "Whisper between DM and player" ON public.campaign_whispers;
CREATE POLICY "Whisper between DM and player" ON public.campaign_whispers FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid() AND read_at IS NULL AND (
      (public.is_campaign_dm(campaign_id) AND EXISTS (
        SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = campaign_whispers.campaign_id AND m.player_user_id = recipient_id))
      OR
      (public.is_campaign_member(campaign_id) AND EXISTS (
        SELECT 1 FROM public.campaigns c WHERE c.id = campaign_whispers.campaign_id AND c.dm_user_id = recipient_id))
    )
  );

DROP POLICY IF EXISTS "Whisper sender deletes" ON public.campaign_whispers;
CREATE POLICY "Whisper sender deletes" ON public.campaign_whispers FOR DELETE TO authenticated
  USING (sender_id = auth.uid());

-- Recipients mark whispers read through this function, so nobody can edit a message's text.
-- _from limits it to one sender (the DM reading one player's thread); NULL marks all.
CREATE OR REPLACE FUNCTION public.mark_whispers_read(_campaign_id uuid, _from uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  UPDATE public.campaign_whispers SET read_at = now()
   WHERE campaign_id = _campaign_id AND recipient_id = auth.uid() AND read_at IS NULL
     AND (_from IS NULL OR sender_id = _from);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.mark_whispers_read(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_whispers_read(uuid, uuid) TO authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_whispers;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

-- Session prep checklist (DM only) --------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_prep_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 300),
  done boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prep_campaign ON public.campaign_prep_items(campaign_id, position);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_prep_items TO authenticated;
GRANT ALL ON public.campaign_prep_items TO service_role;
REVOKE ALL ON public.campaign_prep_items FROM anon;
ALTER TABLE public.campaign_prep_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages prep" ON public.campaign_prep_items;
CREATE POLICY "DM manages prep" ON public.campaign_prep_items FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));

-- Custom random tables (DM only) ----------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_random_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  entries text[] NOT NULL DEFAULT '{}' CHECK (cardinality(entries) <= 100 AND octet_length(array_to_string(entries, '')) <= 20000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_random_tables_campaign ON public.campaign_random_tables(campaign_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_random_tables TO authenticated;
GRANT ALL ON public.campaign_random_tables TO service_role;
REVOKE ALL ON public.campaign_random_tables FROM anon;
ALTER TABLE public.campaign_random_tables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages random tables" ON public.campaign_random_tables;
CREATE POLICY "DM manages random tables" ON public.campaign_random_tables FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));

-- In-world calendar -------------------------------------------------------------
-- {"year": 1, "month": 1, "day": 1, "era": "", "months": ["...12 names..."]}
-- campaigns already lets members read and only the DM update.
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS world_calendar jsonb;
DO $$ BEGIN
  ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_world_calendar_shape
    CHECK (world_calendar IS NULL OR (jsonb_typeof(world_calendar) = 'object' AND octet_length(world_calendar::text) <= 2000));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
