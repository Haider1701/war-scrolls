-- Table sounds for players: the DM's soundboard is mirrored on every player's device
-- during the live table. One row per campaign holds the background sounds that are
-- on (sound id -> volume 0-100) and the last one-shot sound that was played.
-- Only the DM team (DM and co-DMs) can change it; members and spectators can read it.

CREATE TABLE IF NOT EXISTS public.campaign_live_sounds (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  loops jsonb NOT NULL DEFAULT '{}'::jsonb,
  shot_id text,
  shot_volume integer,
  shot_key text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE public.campaign_live_sounds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "Table sounds read by the table" ON public.campaign_live_sounds;
--> statement-breakpoint
CREATE POLICY "Table sounds read by the table" ON public.campaign_live_sounds FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id) OR public.is_campaign_spectator(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team starts table sounds" ON public.campaign_live_sounds;
--> statement-breakpoint
CREATE POLICY "DM team starts table sounds" ON public.campaign_live_sounds FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team changes table sounds" ON public.campaign_live_sounds;
--> statement-breakpoint
CREATE POLICY "DM team changes table sounds" ON public.campaign_live_sounds FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
SELECT public.require_verified_account('public.campaign_live_sounds');
--> statement-breakpoint
REVOKE ALL ON public.campaign_live_sounds FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.campaign_live_sounds TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.campaign_live_sounds TO service_role;
--> statement-breakpoint

-- Keep the row small and well formed: at most 16 background sounds, short ids,
-- volumes 0-100. Who changed it and when are set by the database.
CREATE OR REPLACE FUNCTION public.campaign_live_sounds_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text; v jsonb;
BEGIN
  IF jsonb_typeof(NEW.loops) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Table sounds must be a list of sounds';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(NEW.loops)) > 16 THEN
    RAISE EXCEPTION 'Too many background sounds at once (16 at most)';
  END IF;
  FOR k, v IN SELECT * FROM jsonb_each(NEW.loops) LOOP
    IF k !~ '^[a-z0-9-]{1,40}$' OR jsonb_typeof(v) <> 'number' OR (v::text)::numeric < 0 OR (v::text)::numeric > 100 THEN
      RAISE EXCEPTION 'Unknown sound or volume';
    END IF;
  END LOOP;
  IF NEW.shot_id IS NOT NULL AND NEW.shot_id !~ '^[a-z0-9-]{1,40}$' THEN
    RAISE EXCEPTION 'Unknown sound';
  END IF;
  IF NEW.shot_volume IS NOT NULL AND (NEW.shot_volume < 0 OR NEW.shot_volume > 100) THEN
    RAISE EXCEPTION 'Volume must be 0-100';
  END IF;
  IF NEW.shot_key IS NOT NULL AND length(NEW.shot_key) > 40 THEN
    RAISE EXCEPTION 'Sound key too long';
  END IF;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.campaign_live_sounds_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_campaign_live_sounds_guard ON public.campaign_live_sounds;
--> statement-breakpoint
CREATE TRIGGER trg_campaign_live_sounds_guard BEFORE INSERT OR UPDATE ON public.campaign_live_sounds
  FOR EACH ROW EXECUTE FUNCTION public.campaign_live_sounds_guard();
--> statement-breakpoint

-- Live updates, so players hear a sound the moment the DM taps it.
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_live_sounds; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
