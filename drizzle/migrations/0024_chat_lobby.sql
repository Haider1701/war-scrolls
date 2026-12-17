-- Chat lobby: Discord-style channels, replies, edits, reactions, who's online,
-- typing, and voice rooms (peer-to-peer audio; the database only passes the
-- short setup messages between two browsers). Needs 0020 (party chat).
--
--  * "general" is the old party chat: messages with no channel. Extra text and
--    voice channels are rows in campaign_chat_channels. Only the DM makes,
--    renames or removes channels, and can make a channel "DM posts only".
--  * Everyone in the campaign reads every channel. Secret messages stay in
--    campaign_whispers and are not touched here.
--  * Presence, typing and voice setup messages can only be written for yourself,
--    and only inside a campaign you belong to.

-- 1. Channels ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_chat_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9-]{0,29}$'),
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'voice')),
  topic text NOT NULL DEFAULT '' CHECK (char_length(topic) <= 120),
  dm_only_post boolean NOT NULL DEFAULT false,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, kind, name)
);
CREATE INDEX IF NOT EXISTS idx_chat_channels_campaign ON public.campaign_chat_channels(campaign_id, kind, position);

REVOKE ALL ON public.campaign_chat_channels FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_chat_channels TO authenticated;
GRANT ALL ON public.campaign_chat_channels TO service_role;
ALTER TABLE public.campaign_chat_channels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Party reads channels" ON public.campaign_chat_channels;
CREATE POLICY "Party reads channels" ON public.campaign_chat_channels FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM adds channels" ON public.campaign_chat_channels;
CREATE POLICY "DM adds channels" ON public.campaign_chat_channels FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM changes channels" ON public.campaign_chat_channels;
CREATE POLICY "DM changes channels" ON public.campaign_chat_channels FOR UPDATE TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM removes channels" ON public.campaign_chat_channels;
CREATE POLICY "DM removes channels" ON public.campaign_chat_channels FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- A campaign has at most 20 channels, and a channel never moves to another campaign.
CREATE OR REPLACE FUNCTION public.chat_channel_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.name := lower(btrim(NEW.name));
  NEW.topic := btrim(coalesce(NEW.topic, ''));
  IF TG_OP = 'UPDATE' THEN
    NEW.campaign_id := OLD.campaign_id;
    NEW.kind := OLD.kind;
    NEW.created_at := OLD.created_at;
  ELSE
    NEW.created_at := now();
    IF (SELECT count(*) FROM public.campaign_chat_channels c WHERE c.campaign_id = NEW.campaign_id) >= 20 THEN
      RAISE EXCEPTION 'A campaign can have up to 20 channels';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_channel_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_chat_channel_guard ON public.campaign_chat_channels;
CREATE TRIGGER trg_chat_channel_guard BEFORE INSERT OR UPDATE ON public.campaign_chat_channels
  FOR EACH ROW EXECUTE FUNCTION public.chat_channel_guard();

-- Every campaign starts with an announcements channel, a rules/out-of-character
-- channel and two voice rooms.
CREATE OR REPLACE FUNCTION public.chat_default_channels(_campaign_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.campaign_chat_channels (campaign_id, name, kind, topic, dm_only_post, position) VALUES
    (_campaign_id, 'announcements', 'text', 'News from the DM', true, 1),
    (_campaign_id, 'out-of-character', 'text', 'Snacks, scheduling and memes', false, 2),
    (_campaign_id, 'tavern', 'voice', '', false, 1),
    (_campaign_id, 'war-room', 'voice', '', false, 2)
  ON CONFLICT (campaign_id, kind, name) DO NOTHING;
$$;
REVOKE EXECUTE ON FUNCTION public.chat_default_channels(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.chat_channels_for_new_campaign()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.chat_default_channels(NEW.id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_channels_for_new_campaign() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_chat_channels_new_campaign ON public.campaigns;
CREATE TRIGGER trg_chat_channels_new_campaign AFTER INSERT ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.chat_channels_for_new_campaign();

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT id FROM public.campaigns LOOP
    IF NOT EXISTS (SELECT 1 FROM public.campaign_chat_channels x WHERE x.campaign_id = c.id) THEN
      PERFORM public.chat_default_channels(c.id);
    END IF;
  END LOOP;
END $$;

-- 2. Messages: channel, reply, edit --------------------------------------------
ALTER TABLE public.campaign_chat_messages
  ADD COLUMN IF NOT EXISTS channel_id uuid REFERENCES public.campaign_chat_channels(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS reply_to uuid REFERENCES public.campaign_chat_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_chat_channel_time ON public.campaign_chat_messages(channel_id, created_at DESC);

-- Checked on every new message: the channel and the replied-to message belong to
-- the same campaign, voice channels take no text, and "DM posts only" holds.
CREATE OR REPLACE FUNCTION public.chat_message_place()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ch record;
BEGIN
  NEW.edited_at := NULL;
  IF NEW.channel_id IS NOT NULL THEN
    SELECT * INTO ch FROM public.campaign_chat_channels WHERE id = NEW.channel_id;
    IF NOT FOUND OR ch.campaign_id <> NEW.campaign_id THEN RAISE EXCEPTION 'That channel is not in this campaign'; END IF;
    IF ch.kind <> 'text' THEN RAISE EXCEPTION 'Voice channels have no messages'; END IF;
    IF ch.dm_only_post AND NOT public.is_campaign_dm(NEW.campaign_id) THEN
      RAISE EXCEPTION 'Only the DM can post in #%', ch.name;
    END IF;
  END IF;
  IF NEW.reply_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.campaign_chat_messages r WHERE r.id = NEW.reply_to AND r.campaign_id = NEW.campaign_id
  ) THEN
    NEW.reply_to := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_message_place() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_chat_message_place ON public.campaign_chat_messages;
CREATE TRIGGER trg_chat_message_place BEFORE INSERT ON public.campaign_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.chat_message_place();

-- Only the sender can edit, only the text, and only for a day.
CREATE OR REPLACE FUNCTION public.edit_chat_message(_message_id uuid, _body text)
RETURNS public.campaign_chat_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.campaign_chat_messages;
DECLARE b text := btrim(coalesce(_body, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF char_length(b) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'A message needs 1 to 2000 characters'; END IF;
  SELECT * INTO m FROM public.campaign_chat_messages WHERE id = _message_id FOR UPDATE;
  IF NOT FOUND OR m.sender_id <> auth.uid() THEN RAISE EXCEPTION 'You can only edit your own messages'; END IF;
  IF NOT (public.is_campaign_member(m.campaign_id) OR public.is_campaign_dm(m.campaign_id)) THEN
    RAISE EXCEPTION 'You can only edit your own messages';
  END IF;
  IF m.created_at < now() - interval '24 hours' THEN RAISE EXCEPTION 'Messages can be edited for a day'; END IF;
  UPDATE public.campaign_chat_messages SET body = b, edited_at = now() WHERE id = _message_id RETURNING * INTO m;
  RETURN m;
END $$;
REVOKE EXECUTE ON FUNCTION public.edit_chat_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_chat_message(uuid, text) TO authenticated;

-- 3. Reactions -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_chat_reactions (
  message_id uuid NOT NULL REFERENCES public.campaign_chat_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_chat_reactions_campaign ON public.campaign_chat_reactions(campaign_id);

REVOKE ALL ON public.campaign_chat_reactions FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.campaign_chat_reactions TO authenticated;
GRANT ALL ON public.campaign_chat_reactions TO service_role;
ALTER TABLE public.campaign_chat_reactions ENABLE ROW LEVEL SECURITY;
-- DELETE events need the whole old row for live updates.
ALTER TABLE public.campaign_chat_reactions REPLICA IDENTITY FULL;

DROP POLICY IF EXISTS "Party reads reactions" ON public.campaign_chat_reactions;
CREATE POLICY "Party reads reactions" ON public.campaign_chat_reactions FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Party adds own reactions" ON public.campaign_chat_reactions;
CREATE POLICY "Party adds own reactions" ON public.campaign_chat_reactions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id)));
DROP POLICY IF EXISTS "Own reactions removed" ON public.campaign_chat_reactions;
CREATE POLICY "Own reactions removed" ON public.campaign_chat_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- The campaign always comes from the message, and one message holds at most 20 kinds.
CREATE OR REPLACE FUNCTION public.chat_reaction_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  NEW.user_id := auth.uid();
  NEW.created_at := now();
  SELECT campaign_id INTO cid FROM public.campaign_chat_messages WHERE id = NEW.message_id;
  IF cid IS NULL THEN RAISE EXCEPTION 'That message is gone'; END IF;
  NEW.campaign_id := cid;
  IF NEW.emoji ~ '[[:space:]<>]' THEN RAISE EXCEPTION 'That reaction is not allowed'; END IF;
  IF (SELECT count(DISTINCT r.emoji) FROM public.campaign_chat_reactions r WHERE r.message_id = NEW.message_id) >= 20
     AND NOT EXISTS (SELECT 1 FROM public.campaign_chat_reactions r WHERE r.message_id = NEW.message_id AND r.emoji = NEW.emoji) THEN
    RAISE EXCEPTION 'This message has enough reactions';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_reaction_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_chat_reaction_guard ON public.campaign_chat_reactions;
CREATE TRIGGER trg_chat_reaction_guard BEFORE INSERT ON public.campaign_chat_reactions
  FOR EACH ROW EXECUTE FUNCTION public.chat_reaction_guard();

-- 4. Who's online, typing and in which voice room -------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_presence (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_seen timestamptz NOT NULL DEFAULT now(),
  voice_channel_id uuid REFERENCES public.campaign_chat_channels(id) ON DELETE SET NULL,
  muted boolean NOT NULL DEFAULT false,
  deafened boolean NOT NULL DEFAULT false,
  typing_in text,
  typing_at timestamptz,
  PRIMARY KEY (campaign_id, user_id)
);
REVOKE ALL ON public.campaign_presence FROM anon, authenticated;
GRANT SELECT ON public.campaign_presence TO authenticated;
GRANT ALL ON public.campaign_presence TO service_role;
ALTER TABLE public.campaign_presence ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Party reads presence" ON public.campaign_presence;
CREATE POLICY "Party reads presence" ON public.campaign_presence FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));

-- Called every ~20 seconds while the lobby is open. _voice is the voice room
-- you are in (NULL: none). _typing is the channel key you are typing in.
CREATE OR REPLACE FUNCTION public.chat_presence(
  _campaign_id uuid, _voice uuid DEFAULT NULL, _muted boolean DEFAULT false,
  _deafened boolean DEFAULT false, _typing text DEFAULT NULL, _leave boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can join its chat';
  END IF;
  IF _voice IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.campaign_chat_channels c WHERE c.id = _voice AND c.campaign_id = _campaign_id AND c.kind = 'voice'
  ) THEN
    RAISE EXCEPTION 'That voice room is not in this campaign';
  END IF;
  IF _typing IS NOT NULL AND char_length(_typing) > 40 THEN _typing := NULL; END IF;
  IF _leave THEN
    UPDATE public.campaign_presence
       SET last_seen = now() - interval '1 hour', voice_channel_id = NULL, typing_in = NULL, typing_at = NULL
     WHERE campaign_id = _campaign_id AND user_id = auth.uid();
    RETURN;
  END IF;
  INSERT INTO public.campaign_presence AS p (campaign_id, user_id, last_seen, voice_channel_id, muted, deafened, typing_in, typing_at)
  VALUES (_campaign_id, auth.uid(), now(), _voice, coalesce(_muted, false), coalesce(_deafened, false), _typing,
          CASE WHEN _typing IS NULL THEN NULL ELSE now() END)
  ON CONFLICT (campaign_id, user_id) DO UPDATE
    SET last_seen = now(), voice_channel_id = EXCLUDED.voice_channel_id, muted = EXCLUDED.muted,
        deafened = EXCLUDED.deafened, typing_in = EXCLUDED.typing_in, typing_at = EXCLUDED.typing_at;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_presence(uuid, uuid, boolean, boolean, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_presence(uuid, uuid, boolean, boolean, text, boolean) TO authenticated;

-- 5. Voice setup messages ------------------------------------------------------
-- Browsers in a voice room swap short "offer / answer / network route" notes here
-- to open a direct audio link. Only the two people can read a note, and notes
-- older than two minutes are cleared out.
CREATE TABLE IF NOT EXISTS public.voice_signals (
  id bigserial PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.campaign_chat_channels(id) ON DELETE CASCADE,
  from_user uuid NOT NULL DEFAULT auth.uid(),
  to_user uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('hello', 'offer', 'answer', 'ice', 'bye')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(payload) <= 16000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_voice_signals_to ON public.voice_signals(to_user, id);
CREATE INDEX IF NOT EXISTS idx_voice_signals_time ON public.voice_signals(created_at);

REVOKE ALL ON public.voice_signals FROM anon, authenticated;
GRANT SELECT, INSERT ON public.voice_signals TO authenticated;
GRANT USAGE ON SEQUENCE public.voice_signals_id_seq TO authenticated;
GRANT ALL ON public.voice_signals TO service_role;
ALTER TABLE public.voice_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Voice notes read by the two people" ON public.voice_signals;
CREATE POLICY "Voice notes read by the two people" ON public.voice_signals FOR SELECT TO authenticated
  USING (to_user = auth.uid() OR from_user = auth.uid());
DROP POLICY IF EXISTS "Voice notes sent inside a campaign" ON public.voice_signals;
CREATE POLICY "Voice notes sent inside a campaign" ON public.voice_signals FOR INSERT TO authenticated
  WITH CHECK (
    from_user = auth.uid() AND to_user <> auth.uid()
    AND (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id))
    AND public.is_campaign_person(campaign_id, to_user)
  );

CREATE OR REPLACE FUNCTION public.voice_signal_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.from_user := auth.uid();
  NEW.created_at := now();
  IF NOT EXISTS (
    SELECT 1 FROM public.campaign_chat_channels c WHERE c.id = NEW.channel_id AND c.campaign_id = NEW.campaign_id AND c.kind = 'voice'
  ) THEN
    RAISE EXCEPTION 'That voice room is not in this campaign';
  END IF;
  IF (SELECT count(*) FROM public.voice_signals v WHERE v.from_user = NEW.from_user AND v.created_at > now() - interval '10 seconds') >= 150 THEN
    RAISE EXCEPTION 'Voice is reconnecting too often, wait a moment';
  END IF;
  DELETE FROM public.voice_signals WHERE created_at < now() - interval '2 minutes';
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.voice_signal_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_voice_signal_guard ON public.voice_signals;
CREATE TRIGGER trg_voice_signal_guard BEFORE INSERT ON public.voice_signals
  FOR EACH ROW EXECUTE FUNCTION public.voice_signal_guard();

-- 6. Live updates --------------------------------------------------------------
-- Edits and deletes of messages need the whole old row too.
ALTER TABLE public.campaign_chat_messages REPLICA IDENTITY FULL;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_chat_channels; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_chat_reactions; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_presence; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.voice_signals; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
