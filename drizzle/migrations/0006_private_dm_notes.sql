-- Private DM notes (the DM notes leak in the Ember Chronicle bug review).
-- The notes used to live in campaigns.session_notes, and every player in the
-- campaign can read the campaigns row, so players could read the DM's notes.
-- They now live in their own table that only the campaign's DM can read or write.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.campaign_dm_notes (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.campaign_dm_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "DM manages own campaign notes" ON public.campaign_dm_notes;
CREATE POLICY "DM manages own campaign notes" ON public.campaign_dm_notes
  FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id));

REVOKE ALL ON public.campaign_dm_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_dm_notes TO authenticated;

-- Move any existing notes across, then remove the readable column.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'campaigns' AND column_name = 'session_notes') THEN
    INSERT INTO public.campaign_dm_notes (campaign_id, notes)
      SELECT id, session_notes FROM public.campaigns WHERE coalesce(session_notes, '') <> ''
      ON CONFLICT (campaign_id) DO NOTHING;
    ALTER TABLE public.campaigns DROP COLUMN session_notes;
  END IF;
END $$;
