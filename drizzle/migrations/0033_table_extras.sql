-- Table extras:
--  * Group roll requests: the DM asks the party for a check, save or skill roll
--    ("Everyone roll Perception"). Each player answers with one tap from Table Mode;
--    the server rolls the d20 and the DM sees every result on one card.
--  * Safety tools: an anonymous X-card / pause signal anyone at the table can send,
--    and a lines & veils list anyone can add to without their name on it.

-- 1. Group roll requests -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_roll_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('skill', 'save', 'check')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  dc integer CHECK (dc BETWEEN 1 AND 40),
  show_dc boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'normal' CHECK (mode IN ('normal', 'adv', 'dis')),
  secret boolean NOT NULL DEFAULT false,
  open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_roll_requests_idx ON public.campaign_roll_requests(campaign_id, created_at DESC);
REVOKE ALL ON public.campaign_roll_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_roll_requests TO authenticated;
GRANT ALL ON public.campaign_roll_requests TO service_role;
ALTER TABLE public.campaign_roll_requests ENABLE ROW LEVEL SECURITY;

-- Players see open requests (and the DC only when the DM shows it; the app hides it,
-- and the view below never sends it).
DROP POLICY IF EXISTS "DM manages roll requests" ON public.campaign_roll_requests;
CREATE POLICY "DM manages roll requests" ON public.campaign_roll_requests FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.roll_request_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    -- One open request at a time: a new one closes the old ones.
    UPDATE public.campaign_roll_requests SET open = false WHERE campaign_id = NEW.campaign_id AND open;
    DELETE FROM public.campaign_roll_requests WHERE campaign_id = NEW.campaign_id AND created_at < now() - interval '7 days';
  ELSE
    NEW.campaign_id := OLD.campaign_id;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.roll_request_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_roll_request_guard ON public.campaign_roll_requests;
CREATE TRIGGER trg_roll_request_guard BEFORE INSERT OR UPDATE ON public.campaign_roll_requests
  FOR EACH ROW EXECUTE FUNCTION public.roll_request_guard();

CREATE TABLE IF NOT EXISTS public.campaign_roll_answers (
  request_id uuid NOT NULL REFERENCES public.campaign_roll_requests(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  roller_user_id uuid NOT NULL,
  character_name text NOT NULL DEFAULT '',
  total integer NOT NULL,
  natural_roll integer NOT NULL,
  breakdown text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, character_id)
);
REVOKE ALL ON public.campaign_roll_answers FROM PUBLIC, anon;
GRANT SELECT ON public.campaign_roll_answers TO authenticated;
GRANT ALL ON public.campaign_roll_answers TO service_role;
ALTER TABLE public.campaign_roll_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM or roller reads roll answers" ON public.campaign_roll_answers;
CREATE POLICY "DM or roller reads roll answers" ON public.campaign_roll_answers FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR roller_user_id = auth.uid());

-- What a player sees of the open request: never the DC unless the DM shows it.
CREATE OR REPLACE FUNCTION public.open_roll_request(_campaign_id uuid)
RETURNS TABLE (id uuid, kind text, name text, dc integer, mode text, secret boolean, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can see its roll requests';
  END IF;
  RETURN QUERY
    SELECT r.id, r.kind, r.name, CASE WHEN r.show_dc OR public.is_campaign_dm(_campaign_id) THEN r.dc END, r.mode, r.secret, r.created_at
      FROM public.campaign_roll_requests r
     WHERE r.campaign_id = _campaign_id AND r.open AND r.created_at > now() - interval '12 hours'
     ORDER BY r.created_at DESC LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION public.open_roll_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_roll_request(uuid) TO authenticated;

-- A player answers with their modifier; the server rolls the d20. One answer per character.
CREATE OR REPLACE FUNCTION public.answer_roll_request(_request_id uuid, _character_id uuid, _modifier integer)
RETURNS public.campaign_roll_answers
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  req public.campaign_roll_requests;
  r public.campaign_rolls;
  ans public.campaign_roll_answers;
  nat integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO req FROM public.campaign_roll_requests WHERE id = _request_id;
  IF NOT FOUND OR NOT req.open THEN RAISE EXCEPTION 'That roll request is closed'; END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_roll_answers a WHERE a.request_id = _request_id AND a.character_id = _character_id) THEN
    RAISE EXCEPTION 'You already rolled for this one';
  END IF;
  -- share_roll checks the character is the caller's and in this campaign, rolls on the server,
  -- and puts the roll in the party log (or only the DM's, when the request is secret).
  r := public.share_roll(req.campaign_id, _character_id, req.kind, req.name, _modifier, 20, 1, NULL, req.mode,
                         CASE WHEN req.secret THEN 'dm' ELSE 'party' END);
  nat := r.dice[1];
  INSERT INTO public.campaign_roll_answers (request_id, character_id, campaign_id, roller_user_id, character_name, total, natural_roll, breakdown)
    VALUES (_request_id, _character_id, req.campaign_id, auth.uid(), r.roller_name, r.total, nat, r.breakdown)
    RETURNING * INTO ans;
  RETURN ans;
END $$;
REVOKE ALL ON FUNCTION public.answer_roll_request(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_roll_request(uuid, uuid, integer) TO authenticated;

-- 2. Safety tools ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_safety_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('x', 'pause', 'ok')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_safety_signals_idx ON public.campaign_safety_signals(campaign_id, created_at DESC);
REVOKE ALL ON public.campaign_safety_signals FROM PUBLIC, anon;
GRANT SELECT, DELETE ON public.campaign_safety_signals TO authenticated;
GRANT ALL ON public.campaign_safety_signals TO service_role;
ALTER TABLE public.campaign_safety_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Campaign reads safety signals" ON public.campaign_safety_signals;
CREATE POLICY "Campaign reads safety signals" ON public.campaign_safety_signals FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM clears safety signals" ON public.campaign_safety_signals;
CREATE POLICY "DM clears safety signals" ON public.campaign_safety_signals FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- Sent with no name on purpose. A short gap per campaign stops a stuck button flooding it.
CREATE OR REPLACE FUNCTION public.send_safety_signal(_campaign_id uuid, _kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can send this';
  END IF;
  IF _kind NOT IN ('x', 'pause', 'ok') THEN RAISE EXCEPTION 'Unknown signal'; END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_safety_signals s
              WHERE s.campaign_id = _campaign_id AND s.kind = _kind AND s.created_at > now() - interval '5 seconds') THEN
    RETURN;
  END IF;
  INSERT INTO public.campaign_safety_signals (campaign_id, kind) VALUES (_campaign_id, _kind);
  DELETE FROM public.campaign_safety_signals s WHERE s.campaign_id = _campaign_id AND s.created_at < now() - interval '1 day';
END $$;
REVOKE ALL ON FUNCTION public.send_safety_signal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_safety_signal(uuid, text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.campaign_safety_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('line', 'veil')),
  topic text NOT NULL CHECK (char_length(btrim(topic)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_safety_lines_idx ON public.campaign_safety_lines(campaign_id, kind);
REVOKE ALL ON public.campaign_safety_lines FROM PUBLIC, anon;
GRANT SELECT, DELETE ON public.campaign_safety_lines TO authenticated;
GRANT ALL ON public.campaign_safety_lines TO service_role;
ALTER TABLE public.campaign_safety_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Campaign reads safety lines" ON public.campaign_safety_lines;
CREATE POLICY "Campaign reads safety lines" ON public.campaign_safety_lines FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM removes safety lines" ON public.campaign_safety_lines;
CREATE POLICY "DM removes safety lines" ON public.campaign_safety_lines FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.add_safety_line(_campaign_id uuid, _kind text, _topic text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := left(btrim(coalesce(_topic, '')), 120);
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN
    RAISE EXCEPTION 'Only people in this campaign can add to this list';
  END IF;
  IF _kind NOT IN ('line', 'veil') THEN RAISE EXCEPTION 'Pick line or veil'; END IF;
  IF t = '' THEN RAISE EXCEPTION 'Write a topic'; END IF;
  IF (SELECT count(*) FROM public.campaign_safety_lines s WHERE s.campaign_id = _campaign_id) >= 100 THEN
    RAISE EXCEPTION 'This list has 100 topics already';
  END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_safety_lines s WHERE s.campaign_id = _campaign_id AND lower(s.topic) = lower(t) AND s.kind = _kind) THEN
    RETURN;
  END IF;
  INSERT INTO public.campaign_safety_lines (campaign_id, kind, topic) VALUES (_campaign_id, _kind, t);
END $$;
REVOKE ALL ON FUNCTION public.add_safety_line(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_safety_line(uuid, text, text) TO authenticated;

-- 3. Live updates ------------------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_roll_requests; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_roll_answers; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_safety_signals; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_safety_lines; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
