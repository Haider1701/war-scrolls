-- Living NPCs: NPCs the party can talk to between sessions, answered by the AI in the NPC's voice.
--
-- Three parts, so nothing private can reach a player:
--  * campaign_npcs: the card players see (name, role, what the party knows about them).
--    The DM team manages it; members read it once the DM shows the NPC.
--  * campaign_npc_minds: the DM-only brief (personality, voice, what the NPC may tell,
--    and secrets). Only the DM team can read it. Secrets are never given to the AI,
--    so the AI can't let them slip.
--  * campaign_npc_messages: one private conversation per player per NPC. The player reads
--    their own; the DM team reads every conversation, can reply as the NPC, and can delete.
--
-- Players never write messages or read the brief themselves: the app's server does that
-- through the npc_chat_* functions below, which only the server key can call. That also
-- keeps the daily limits (per player and per campaign) impossible to skip.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.campaign_npcs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  role text NOT NULL DEFAULT '' CHECK (char_length(role) <= 120),
  public_bio text NOT NULL DEFAULT '' CHECK (char_length(public_bio) <= 800),
  portrait_url text CHECK (portrait_url IS NULL OR (char_length(portrait_url) <= 500 AND portrait_url ~ '^https://')),
  visible_to_players boolean NOT NULL DEFAULT false,
  chat_open boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, campaign_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campaign_npcs_campaign ON public.campaign_npcs (campaign_id, name);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.campaign_npc_minds (
  npc_id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL,
  personality text NOT NULL DEFAULT '' CHECK (char_length(personality) <= 800),
  voice text NOT NULL DEFAULT '' CHECK (char_length(voice) <= 300),
  knows text NOT NULL DEFAULT '' CHECK (char_length(knows) <= 2000),
  secrets text NOT NULL DEFAULT '' CHECK (char_length(secrets) <= 2000),
  use_journal boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (npc_id, campaign_id) REFERENCES public.campaign_npcs (id, campaign_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.campaign_npc_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  npc_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  -- Whose conversation this is (the player, or a DM trying the NPC out).
  player_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- player: the player's line. npc: the AI's reply. dm: the DM answering as the NPC.
  speaker text NOT NULL CHECK (speaker IN ('player', 'npc', 'dm')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  author_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (npc_id, campaign_id) REFERENCES public.campaign_npcs (id, campaign_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campaign_npc_messages_thread ON public.campaign_npc_messages (npc_id, player_user_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campaign_npc_messages_campaign ON public.campaign_npc_messages (campaign_id, created_at DESC);
--> statement-breakpoint
-- Daily counts. Days are UTC, like ai_usage.
CREATE TABLE IF NOT EXISTS public.npc_chat_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.campaign_npc_chat_usage (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (campaign_id, day)
);
--> statement-breakpoint
DROP TRIGGER IF EXISTS campaign_npcs_updated_at ON public.campaign_npcs;
--> statement-breakpoint
CREATE TRIGGER campaign_npcs_updated_at BEFORE UPDATE ON public.campaign_npcs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
--> statement-breakpoint
DROP TRIGGER IF EXISTS campaign_npc_minds_updated_at ON public.campaign_npc_minds;
--> statement-breakpoint
CREATE TRIGGER campaign_npc_minds_updated_at BEFORE UPDATE ON public.campaign_npc_minds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
--> statement-breakpoint

-- True when _user_id may own a conversation in the campaign: a player in it, or someone on its DM team.
CREATE OR REPLACE FUNCTION public.npc_thread_owner_ok(_campaign_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.player_user_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.campaign_co_dms d WHERE d.campaign_id = _campaign_id AND d.user_id = _user_id)
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.npc_thread_owner_ok(uuid, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.npc_thread_owner_ok(uuid, uuid) TO authenticated, service_role;
--> statement-breakpoint

-- Row security -----------------------------------------------------------------------
ALTER TABLE public.campaign_npcs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.campaign_npc_minds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.campaign_npc_messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.npc_chat_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.campaign_npc_chat_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team manages NPCs" ON public.campaign_npcs;
--> statement-breakpoint
CREATE POLICY "DM team manages NPCs" ON public.campaign_npcs FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "Members read shown NPCs" ON public.campaign_npcs;
--> statement-breakpoint
CREATE POLICY "Members read shown NPCs" ON public.campaign_npcs FOR SELECT TO authenticated
  USING (visible_to_players AND public.is_campaign_member(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team manages NPC minds" ON public.campaign_npc_minds;
--> statement-breakpoint
CREATE POLICY "DM team manages NPC minds" ON public.campaign_npc_minds FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "Read NPC conversations" ON public.campaign_npc_messages;
--> statement-breakpoint
CREATE POLICY "Read NPC conversations" ON public.campaign_npc_messages FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id)
         OR (player_user_id = auth.uid() AND public.is_campaign_member(campaign_id)));
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team answers as the NPC" ON public.campaign_npc_messages;
--> statement-breakpoint
CREATE POLICY "DM team answers as the NPC" ON public.campaign_npc_messages FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id) AND speaker = 'dm' AND author_user_id = auth.uid()
              AND public.npc_thread_owner_ok(campaign_id, player_user_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team deletes NPC messages" ON public.campaign_npc_messages;
--> statement-breakpoint
CREATE POLICY "DM team deletes NPC messages" ON public.campaign_npc_messages FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
DROP POLICY IF EXISTS "Read own NPC chat count" ON public.npc_chat_usage;
--> statement-breakpoint
CREATE POLICY "Read own NPC chat count" ON public.npc_chat_usage FOR SELECT TO authenticated
  USING (user_id = auth.uid());
--> statement-breakpoint
DROP POLICY IF EXISTS "DM team reads campaign NPC chat count" ON public.campaign_npc_chat_usage;
--> statement-breakpoint
CREATE POLICY "DM team reads campaign NPC chat count" ON public.campaign_npc_chat_usage FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id));
--> statement-breakpoint
SELECT public.require_verified_account('public.campaign_npcs');
--> statement-breakpoint
SELECT public.require_verified_account('public.campaign_npc_minds');
--> statement-breakpoint
SELECT public.require_verified_account('public.campaign_npc_messages');
--> statement-breakpoint
SELECT public.require_verified_account('public.npc_chat_usage');
--> statement-breakpoint
SELECT public.require_verified_account('public.campaign_npc_chat_usage');
--> statement-breakpoint
REVOKE ALL ON public.campaign_npcs, public.campaign_npc_minds, public.campaign_npc_messages,
  public.npc_chat_usage, public.campaign_npc_chat_usage FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_npcs, public.campaign_npc_minds TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.campaign_npc_messages TO authenticated;
--> statement-breakpoint
GRANT SELECT ON public.npc_chat_usage, public.campaign_npc_chat_usage TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.campaign_npcs, public.campaign_npc_minds, public.campaign_npc_messages,
  public.npc_chat_usage, public.campaign_npc_chat_usage TO service_role;
--> statement-breakpoint

-- Server-only chat functions ---------------------------------------------------------
-- The server checks the sign-in first and passes the user's id; these functions check
-- everything else. Errors use short codes the server turns into plain messages.

-- Starts one turn: checks access and limits, saves the player's line and returns the
-- brief the AI needs. The brief never includes secrets.
CREATE OR REPLACE FUNCTION public.npc_chat_begin(_npc_id uuid, _user_id uuid, _message text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  npc public.campaign_npcs%ROWTYPE;
  mind public.campaign_npc_minds%ROWTYPE;
  is_dm boolean;
  speaker_name text;
  clean text := btrim(coalesce(_message, ''));
  user_count integer;
  campaign_count integer;
  new_id uuid;
  journal jsonb := '[]'::jsonb;
  history jsonb;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'npc_sign_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.verified_accounts v WHERE v.user_id = _user_id) THEN
    RAISE EXCEPTION 'npc_verify';
  END IF;
  SELECT * INTO npc FROM public.campaign_npcs WHERE id = _npc_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'npc_missing'; END IF;

  is_dm := EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = npc.campaign_id AND c.dm_user_id = _user_id)
        OR EXISTS (SELECT 1 FROM public.campaign_co_dms d WHERE d.campaign_id = npc.campaign_id AND d.user_id = _user_id);
  IF NOT is_dm THEN
    IF NOT EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = npc.campaign_id AND m.player_user_id = _user_id) THEN
      RAISE EXCEPTION 'npc_missing';
    END IF;
    IF NOT npc.visible_to_players THEN RAISE EXCEPTION 'npc_missing'; END IF;
    IF NOT npc.chat_open THEN RAISE EXCEPTION 'npc_closed'; END IF;
  END IF;

  IF char_length(clean) < 1 THEN RAISE EXCEPTION 'npc_empty'; END IF;
  IF char_length(clean) > 500 THEN clean := left(clean, 500); END IF;

  -- Counted before the AI is asked; npc_chat_refund gives it back if no reply comes.
  INSERT INTO public.npc_chat_usage AS u (user_id, day, count) VALUES (_user_id, current_date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET count = u.count + 1 WHERE u.count < 30
  RETURNING count INTO user_count;
  IF user_count IS NULL THEN RAISE EXCEPTION 'npc_user_limit'; END IF;
  INSERT INTO public.campaign_npc_chat_usage AS u (campaign_id, day, count) VALUES (npc.campaign_id, current_date, 1)
  ON CONFLICT (campaign_id, day) DO UPDATE SET count = u.count + 1 WHERE u.count < 150
  RETURNING count INTO campaign_count;
  IF campaign_count IS NULL THEN RAISE EXCEPTION 'npc_campaign_limit'; END IF;

  SELECT * INTO mind FROM public.campaign_npc_minds WHERE npc_id = npc.id;

  -- Up to 10 earlier lines of this conversation, oldest first.
  SELECT coalesce(jsonb_agg(jsonb_build_object('speaker', h.speaker, 'body', left(h.body, 400)) ORDER BY h.created_at), '[]'::jsonb)
    INTO history
    FROM (SELECT speaker, body, created_at FROM public.campaign_npc_messages
          WHERE npc_id = npc.id AND player_user_id = _user_id
          ORDER BY created_at DESC LIMIT 10) h;

  -- The party's journal: only entries the DM approved, which every player can already read.
  IF coalesce(mind.use_journal, true) THEN
    SELECT coalesce(jsonb_agg(left(j.content, 600) ORDER BY j.created_at), '[]'::jsonb)
      INTO journal
      FROM (SELECT content, created_at FROM public.campaign_journal_entries
            WHERE campaign_id = npc.campaign_id AND status = 'approved'
            ORDER BY created_at DESC LIMIT 4) j;
  END IF;

  IF is_dm THEN
    speaker_name := 'the Dungeon Master, trying you out';
  ELSE
    SELECT nullif(btrim(ch.name), '') INTO speaker_name
      FROM public.campaign_members m JOIN public.characters ch ON ch.id = m.character_id
      WHERE m.campaign_id = npc.campaign_id AND m.player_user_id = _user_id;
  END IF;

  INSERT INTO public.campaign_npc_messages (npc_id, campaign_id, player_user_id, speaker, body, author_user_id)
  VALUES (npc.id, npc.campaign_id, _user_id, 'player', clean, _user_id)
  RETURNING id INTO new_id;

  RETURN jsonb_build_object(
    'message_id', new_id,
    'message', clean,
    'npc', jsonb_build_object(
      'name', npc.name, 'role', npc.role, 'public_bio', npc.public_bio,
      'personality', coalesce(mind.personality, ''), 'voice', coalesce(mind.voice, ''),
      'knows', coalesce(mind.knows, '')),
    'speaker_name', coalesce(speaker_name, 'a traveller'),
    'journal', journal,
    'history', history,
    'used', user_count,
    'limit', 30);
END $$;
--> statement-breakpoint
-- Saves the AI's reply to the conversation that npc_chat_begin started.
CREATE OR REPLACE FUNCTION public.npc_chat_finish(_message_id uuid, _reply text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m public.campaign_npc_messages%ROWTYPE;
  clean text := left(btrim(coalesce(_reply, '')), 2000);
  new_id uuid;
BEGIN
  SELECT * INTO m FROM public.campaign_npc_messages WHERE id = _message_id AND speaker = 'player';
  IF NOT FOUND THEN RAISE EXCEPTION 'npc_missing'; END IF;
  IF char_length(clean) < 1 THEN RAISE EXCEPTION 'npc_empty'; END IF;
  INSERT INTO public.campaign_npc_messages (npc_id, campaign_id, player_user_id, speaker, body, author_user_id)
  VALUES (m.npc_id, m.campaign_id, m.player_user_id, 'npc', clean, NULL)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
--> statement-breakpoint
-- When no reply came: removes the player's line and gives the turn back.
CREATE OR REPLACE FUNCTION public.npc_chat_refund(_message_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m public.campaign_npc_messages%ROWTYPE;
BEGIN
  DELETE FROM public.campaign_npc_messages WHERE id = _message_id AND speaker = 'player' RETURNING * INTO m;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.npc_chat_usage SET count = greatest(count - 1, 0)
    WHERE user_id = m.player_user_id AND day = (m.created_at AT TIME ZONE 'UTC')::date;
  UPDATE public.campaign_npc_chat_usage SET count = greatest(count - 1, 0)
    WHERE campaign_id = m.campaign_id AND day = (m.created_at AT TIME ZONE 'UTC')::date;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.npc_chat_begin(uuid, uuid, text), public.npc_chat_finish(uuid, text),
  public.npc_chat_refund(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.npc_chat_begin(uuid, uuid, text), public.npc_chat_finish(uuid, text),
  public.npc_chat_refund(uuid) TO service_role;
--> statement-breakpoint

-- Live updates -----------------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_npcs; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_npc_messages; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
