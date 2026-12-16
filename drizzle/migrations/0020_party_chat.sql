-- Party chat: messages the whole party (and the DM) can read, plus secret messages
-- between any two people in a campaign. Needs 0010 (campaign_whispers).
--
--  * Party messages: every member and the DM of the campaign can read them.
--    The sender can delete their own; the DM can delete any (to keep the table tidy).
--  * Secret messages reuse campaign_whispers. Before, only the DM and a player could
--    whisper. Now two players in the same campaign can too. Reading is unchanged:
--    only the sender and the recipient can read a whisper, so the DM can't read
--    player-to-player whispers.
--  * The database sets the sender and the time, and slows down floods.

-- 1. Party messages ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid(),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_campaign_time ON public.campaign_chat_messages(campaign_id, created_at DESC);

REVOKE ALL ON public.campaign_chat_messages FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.campaign_chat_messages TO authenticated;
GRANT ALL ON public.campaign_chat_messages TO service_role;
ALTER TABLE public.campaign_chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Party reads party chat" ON public.campaign_chat_messages;
CREATE POLICY "Party reads party chat" ON public.campaign_chat_messages FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));

DROP POLICY IF EXISTS "Party writes party chat" ON public.campaign_chat_messages;
CREATE POLICY "Party writes party chat" ON public.campaign_chat_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id)));

DROP POLICY IF EXISTS "Sender or DM deletes party chat" ON public.campaign_chat_messages;
CREATE POLICY "Sender or DM deletes party chat" ON public.campaign_chat_messages FOR DELETE TO authenticated
  USING (sender_id = auth.uid() OR public.is_campaign_dm(campaign_id));

-- The sender and time always come from the database, and one person can't flood the chat.
CREATE OR REPLACE FUNCTION public.chat_message_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  NEW.sender_id := auth.uid();
  NEW.created_at := now();
  NEW.body := btrim(NEW.body);
  IF TG_TABLE_NAME = 'campaign_chat_messages' THEN
    IF (SELECT count(*) FROM public.campaign_chat_messages m
         WHERE m.sender_id = NEW.sender_id AND m.created_at > now() - interval '30 seconds') >= 20 THEN
      RAISE EXCEPTION 'Slow down a little: too many messages at once';
    END IF;
  ELSE
    NEW.read_at := NULL;
    IF (SELECT count(*) FROM public.campaign_whispers w
         WHERE w.sender_id = NEW.sender_id AND w.created_at > now() - interval '30 seconds') >= 20 THEN
      RAISE EXCEPTION 'Slow down a little: too many messages at once';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_message_stamp() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_chat_message_stamp ON public.campaign_chat_messages;
CREATE TRIGGER trg_chat_message_stamp BEFORE INSERT ON public.campaign_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.chat_message_stamp();
DROP TRIGGER IF EXISTS trg_whisper_stamp ON public.campaign_whispers;
CREATE TRIGGER trg_whisper_stamp BEFORE INSERT ON public.campaign_whispers
  FOR EACH ROW EXECUTE FUNCTION public.chat_message_stamp();

-- 2. Secret messages between any two people in the campaign ---------------------
-- Is this user the DM or a player of this campaign? (Players can't read each other's
-- membership rows, so the whisper rule asks through this.)
CREATE OR REPLACE FUNCTION public.is_campaign_person(_campaign_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = _campaign_id AND m.player_user_id = _user_id)
$$;
REVOKE EXECUTE ON FUNCTION public.is_campaign_person(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_campaign_person(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Whisper between DM and player" ON public.campaign_whispers;
DROP POLICY IF EXISTS "Whisper within a campaign" ON public.campaign_whispers;
CREATE POLICY "Whisper within a campaign" ON public.campaign_whispers FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid() AND read_at IS NULL AND recipient_id <> auth.uid()
    AND (public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id))
    AND public.is_campaign_person(campaign_id, recipient_id)
  );
-- Reading stays "Whisper sender and recipient read" from 0010: only the two people.

-- 3. Who is in the chat --------------------------------------------------------
-- Names for the chat: the DM and each player, with the character they play.
-- Only people in the campaign can ask.
CREATE OR REPLACE FUNCTION public.campaign_chat_people(_campaign_id uuid)
RETURNS TABLE (user_id uuid, display_name text, character_name text, is_dm boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can see its chat';
  END IF;
  RETURN QUERY
    SELECT c.dm_user_id, coalesce(nullif(btrim(p.display_name), ''), 'DM'), NULL::text, true
      FROM public.campaigns c LEFT JOIN public.user_profiles p ON p.user_id = c.dm_user_id
     WHERE c.id = _campaign_id
    UNION ALL
    SELECT DISTINCT ON (m.player_user_id) m.player_user_id,
           coalesce(nullif(btrim(p.display_name), ''), 'Adventurer'), nullif(btrim(ch.name), ''), false
      FROM public.campaign_members m
      LEFT JOIN public.user_profiles p ON p.user_id = m.player_user_id
      LEFT JOIN public.characters ch ON ch.id = m.character_id
     WHERE m.campaign_id = _campaign_id
       AND m.player_user_id <> (SELECT dm_user_id FROM public.campaigns WHERE id = _campaign_id)
     ORDER BY 4 DESC, 3, 2;
END $$;
REVOKE EXECUTE ON FUNCTION public.campaign_chat_people(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_chat_people(uuid) TO authenticated;

-- 4. Live updates --------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_chat_messages; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
