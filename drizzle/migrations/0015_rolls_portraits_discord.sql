-- Shared dice rolls, AI character portraits and Discord game updates.
-- 1) campaign_rolls: every roll a player shares with their party. The dice are
--    rolled here in the database by share_roll(), so nobody can type in a fake
--    result. Players see the party's rolls and their own "DM only" rolls; the
--    DM sees everything. Nobody can insert or edit a roll directly.
-- 2) ai_portrait_usage: how many AI portraits each user has made. Players can
--    read their own count but not change it. Only consume_portrait_generation()
--    adds to it, and it stops at the free limit of 3.
-- 3) campaign_discord: the Discord webhook a DM pastes in. No player and no
--    browser can read the stored link: there are no table policies at all.
--    The DM saves and clears it through functions, sees only "connected" and
--    the last 4 characters, and the app's server asks for the link only when
--    it posts an update for that DM.
-- Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1) Shared dice rolls
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_rolls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  roller_user_id uuid NOT NULL,
  roller_name text NOT NULL CHECK (char_length(roller_name) BETWEEN 1 AND 80),
  kind text NOT NULL CHECK (kind IN ('check', 'skill', 'save', 'attack', 'initiative', 'die', 'formula')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  mode text NOT NULL DEFAULT 'normal' CHECK (mode IN ('normal', 'adv', 'dis')),
  visibility text NOT NULL DEFAULT 'party' CHECK (visibility IN ('party', 'dm')),
  dice integer[] NOT NULL DEFAULT '{}',
  modifier integer NOT NULL DEFAULT 0,
  total integer NOT NULL,
  breakdown text NOT NULL CHECK (char_length(breakdown) <= 400),
  damage_total integer,
  damage_breakdown text CHECK (damage_breakdown IS NULL OR char_length(damage_breakdown) <= 400),
  crit text CHECK (crit IS NULL OR crit IN ('hit', 'miss')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_campaign_rolls_campaign ON public.campaign_rolls(campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_rolls_roller ON public.campaign_rolls(roller_user_id, created_at DESC);

REVOKE ALL ON public.campaign_rolls FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.campaign_rolls TO authenticated;
GRANT ALL ON public.campaign_rolls TO service_role;
ALTER TABLE public.campaign_rolls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Party and DM read shared rolls" ON public.campaign_rolls;
CREATE POLICY "Party and DM read shared rolls" ON public.campaign_rolls FOR SELECT TO authenticated
  USING (
    public.is_campaign_dm(campaign_id)
    OR roller_user_id = auth.uid()
    OR (visibility = 'party' AND public.is_campaign_member(campaign_id))
  );
DROP POLICY IF EXISTS "DM clears the roll log" ON public.campaign_rolls;
CREATE POLICY "DM clears the roll log" ON public.campaign_rolls FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- Rolls a dice formula such as "1d8+3" or "2d6+1d4-1".
-- _mode 'adv'/'dis' rolls each dice group twice and keeps the higher/lower.
-- _crit rolls every dice group twice as many dice (critical hit damage).
-- Returns NULL total for a formula it can't read.
CREATE OR REPLACE FUNCTION public.roll_dice_formula(_formula text, _mode text DEFAULT 'normal', _crit boolean DEFAULT false,
  OUT total integer, OUT breakdown text)
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  f text := lower(regexp_replace(coalesce(_formula, ''), '\s+', '', 'g'));
  m text[];
  sign integer;
  cnt integer;
  sides integer;
  a integer;
  b integer;
  picked integer;
  i integer;
  terms integer := 0;
  part text;
BEGIN
  total := NULL; breakdown := NULL;
  IF f = '' OR char_length(f) > 60 OR f !~ '^[+-]?([0-9]*d[0-9]+|[0-9]+)([+-]([0-9]*d[0-9]+|[0-9]+))*$' THEN
    RETURN;
  END IF;
  total := 0; breakdown := '';
  FOR m IN SELECT regexp_matches(f, '([+-]?)([0-9]*)d([0-9]+)|([+-]?)([0-9]+)', 'g') LOOP
    terms := terms + 1;
    IF terms > 12 THEN total := NULL; breakdown := NULL; RETURN; END IF;
    IF m[3] IS NOT NULL THEN
      sign := CASE WHEN m[1] = '-' THEN -1 ELSE 1 END;
      cnt := least(100, greatest(1, coalesce(nullif(m[2], '')::integer, 1)));
      sides := least(1000, greatest(2, m[3]::integer));
      IF _crit THEN cnt := least(200, cnt * 2); END IF;
      a := 0; FOR i IN 1..cnt LOOP a := a + 1 + floor(random() * sides)::integer; END LOOP;
      IF _mode IN ('adv', 'dis') THEN
        b := 0; FOR i IN 1..cnt LOOP b := b + 1 + floor(random() * sides)::integer; END LOOP;
        picked := CASE WHEN _mode = 'adv' THEN greatest(a, b) ELSE least(a, b) END;
        part := cnt || 'd' || sides || '[' || CASE WHEN _mode = 'adv' THEN '▲' ELSE '▼' END || picked || ',' ||
                CASE WHEN picked = a THEN b ELSE a END || ']';
      ELSE
        picked := a;
        part := cnt || 'd' || sides || '(' || picked || ')';
      END IF;
      total := total + sign * picked;
      breakdown := breakdown || CASE WHEN sign < 0 THEN '-' WHEN breakdown <> '' THEN '+' ELSE '' END || part;
    ELSE
      sign := CASE WHEN m[4] = '-' THEN -1 ELSE 1 END;
      total := total + sign * least(10000, m[5]::integer);
      breakdown := breakdown || CASE WHEN sign < 0 THEN '-' WHEN breakdown <> '' THEN '+' ELSE '' END || least(10000, m[5]::integer);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.roll_dice_formula(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.roll_dice_formula(text, text, boolean) TO authenticated, service_role;

-- Rolls for a player (their own character in this campaign) or the DM, saves
-- the roll for the party to see, and returns it. The dice are rolled here.
CREATE OR REPLACE FUNCTION public.share_roll(
  _campaign_id uuid,
  _character_id uuid,
  _kind text,
  _label text,
  _modifier integer DEFAULT 0,
  _sides integer DEFAULT 20,
  _count integer DEFAULT 1,
  _formula text DEFAULT NULL,
  _mode text DEFAULT 'normal',
  _visibility text DEFAULT 'party'
) RETURNS public.campaign_rolls
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  is_dm boolean;
  who text;
  lbl text := btrim(coalesce(_label, ''));
  md text := coalesce(_mode, 'normal');
  vis text := coalesce(_visibility, 'party');
  modi integer := coalesce(_modifier, 0);
  a integer; b integer; picked integer;
  dice integer[];
  tot integer;
  brk text;
  dmg_total integer;
  dmg_brk text;
  crit_flag text;
  cnt integer; sides integer; i integer;
  fmt_mod text;
  result public.campaign_rolls;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF _kind IS NULL OR _kind NOT IN ('check', 'skill', 'save', 'attack', 'initiative', 'die', 'formula') THEN
    RAISE EXCEPTION 'Unknown kind of roll';
  END IF;
  IF md NOT IN ('normal', 'adv', 'dis') THEN RAISE EXCEPTION 'Unknown roll mode'; END IF;
  IF vis NOT IN ('party', 'dm') THEN RAISE EXCEPTION 'Unknown roll visibility'; END IF;
  IF lbl = '' THEN RAISE EXCEPTION 'Name the roll'; END IF;
  lbl := left(lbl, 80);
  IF modi < -50 OR modi > 50 THEN RAISE EXCEPTION 'That modifier is too big'; END IF;

  SELECT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = uid) INTO is_dm;
  IF _character_id IS NOT NULL THEN
    SELECT ch.name INTO who
      FROM public.campaign_members cm
      JOIN public.characters ch ON ch.id = cm.character_id
     WHERE cm.campaign_id = _campaign_id AND cm.player_user_id = uid
       AND cm.character_id = _character_id AND ch.user_id = uid;
    IF NOT FOUND THEN RAISE EXCEPTION 'That character is not in this campaign'; END IF;
    who := coalesce(nullif(btrim(who), ''), 'A player');
  ELSIF is_dm THEN
    who := 'DM';
  ELSE
    RAISE EXCEPTION 'Only players in this campaign and its DM can share rolls';
  END IF;
  who := left(who, 80);

  -- Stop a stuck button or a script from flooding the party log.
  IF (SELECT count(*) FROM public.campaign_rolls r
       WHERE r.roller_user_id = uid AND r.created_at > now() - interval '10 seconds') >= 12 THEN
    RAISE EXCEPTION 'Slow down a little: too many rolls at once';
  END IF;

  fmt_mod := CASE WHEN modi >= 0 THEN '+' || modi ELSE modi::text END;

  IF _kind IN ('check', 'skill', 'save', 'attack', 'initiative') THEN
    a := 1 + floor(random() * 20)::integer;
    IF md = 'normal' THEN
      picked := a; dice := ARRAY[a];
      brk := 'd20[' || a || ']' || fmt_mod || ' = ' || (a + modi);
    ELSE
      b := 1 + floor(random() * 20)::integer;
      picked := CASE WHEN md = 'adv' THEN greatest(a, b) ELSE least(a, b) END;
      dice := ARRAY[picked, CASE WHEN picked = a THEN b ELSE a END];
      brk := CASE WHEN md = 'adv' THEN '[ADV] d20[▲' ELSE '[DIS] d20[▼' END || dice[1] || ',' || dice[2] || ']' || fmt_mod || ' = ' || (picked + modi);
    END IF;
    tot := picked + modi;
    IF _kind = 'attack' THEN
      crit_flag := CASE WHEN picked = 20 THEN 'hit' WHEN picked = 1 THEN 'miss' ELSE NULL END;
      IF nullif(btrim(coalesce(_formula, '')), '') IS NOT NULL THEN
        SELECT r.total, r.breakdown INTO dmg_total, dmg_brk FROM public.roll_dice_formula(_formula, 'normal', crit_flag IS NOT DISTINCT FROM 'hit') r;
      END IF;
    END IF;
  ELSIF _kind = 'die' THEN
    cnt := least(20, greatest(1, coalesce(_count, 1)));
    sides := least(1000, greatest(2, coalesce(_sides, 20)));
    a := 0; FOR i IN 1..cnt LOOP a := a + 1 + floor(random() * sides)::integer; END LOOP;
    IF md = 'normal' THEN
      picked := a; dice := ARRAY[a];
      brk := CASE WHEN cnt > 1 THEN cnt::text ELSE '' END || 'd' || sides || '[' || a || ']';
    ELSE
      b := 0; FOR i IN 1..cnt LOOP b := b + 1 + floor(random() * sides)::integer; END LOOP;
      picked := CASE WHEN md = 'adv' THEN greatest(a, b) ELSE least(a, b) END;
      dice := ARRAY[picked, CASE WHEN picked = a THEN b ELSE a END];
      brk := CASE WHEN md = 'adv' THEN '[ADV] ' ELSE '[DIS] ' END || CASE WHEN cnt > 1 THEN cnt::text ELSE '' END || 'd' || sides ||
             '[' || CASE WHEN md = 'adv' THEN '▲' ELSE '▼' END || dice[1] || ',' || dice[2] || ']';
    END IF;
    tot := picked + modi;
    brk := brk || CASE WHEN modi <> 0 THEN fmt_mod ELSE '' END || ' = ' || tot;
  ELSE
    SELECT r.total, r.breakdown INTO tot, brk FROM public.roll_dice_formula(_formula, md, false) r;
    IF tot IS NULL THEN RAISE EXCEPTION 'That dice formula can''t be read'; END IF;
    modi := 0; dice := '{}';
    brk := brk || ' = ' || tot;
  END IF;

  INSERT INTO public.campaign_rolls (campaign_id, character_id, roller_user_id, roller_name, kind, label, mode, visibility,
                                     dice, modifier, total, breakdown, damage_total, damage_breakdown, crit)
  VALUES (_campaign_id, CASE WHEN who = 'DM' AND _character_id IS NULL THEN NULL ELSE _character_id END, uid, who, _kind, lbl, md, vis,
          dice, modi, tot, left(brk, 400),
          dmg_total,
          CASE WHEN dmg_brk IS NULL THEN NULL ELSE left(dmg_brk || ' = ' || dmg_total, 400) END,
          crit_flag)
  RETURNING * INTO result;

  -- Keep the log small: rolls older than 30 days go.
  DELETE FROM public.campaign_rolls r WHERE r.campaign_id = _campaign_id AND r.created_at < now() - interval '30 days';
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.share_roll(uuid, uuid, text, text, integer, integer, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_roll(uuid, uuid, text, text, integer, integer, integer, text, text, text) TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_rolls') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_rolls;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2) AI character portraits: 3 free per user
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_portrait_usage (
  user_id uuid PRIMARY KEY,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_portrait_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own portrait usage" ON public.ai_portrait_usage;
CREATE POLICY "Users read own portrait usage" ON public.ai_portrait_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
REVOKE ALL ON public.ai_portrait_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_portrait_usage TO authenticated;
GRANT ALL ON public.ai_portrait_usage TO service_role;

-- Adds one portrait for the signed-in user and returns the new count,
-- or NULL when they have already used all 3.
CREATE OR REPLACE FUNCTION public.consume_portrait_generation()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_user_id uuid := auth.uid();
  next_used integer;
BEGIN
  IF current_user_id IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  INSERT INTO public.ai_portrait_usage AS u (user_id, used) VALUES (current_user_id, 1)
  ON CONFLICT (user_id) DO UPDATE SET used = u.used + 1, updated_at = now()
  WHERE u.used < 3
  RETURNING used INTO next_used;
  RETURN next_used;
END $$;
REVOKE ALL ON FUNCTION public.consume_portrait_generation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_portrait_generation() TO authenticated;

-- Gives a portrait back when the picture could not be made. Only the app's
-- server (service role) can call this, so players can't reset their count.
CREATE OR REPLACE FUNCTION public.refund_portrait_generation(_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.ai_portrait_usage SET used = greatest(0, used - 1), updated_at = now() WHERE user_id = _user_id;
$$;
REVOKE ALL ON FUNCTION public.refund_portrait_generation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_portrait_generation(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 3) Discord game updates
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_discord (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  webhook_url text NOT NULL CHECK (
    char_length(webhook_url) <= 300
    AND webhook_url ~ '^https://(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)/api/webhooks/[0-9]{5,30}/[A-Za-z0-9_-]{20,120}$'
  ),
  notify_schedule boolean NOT NULL DEFAULT true,
  notify_recap boolean NOT NULL DEFAULT true,
  notify_handouts boolean NOT NULL DEFAULT true,
  window_start timestamptz NOT NULL DEFAULT now(),
  posts_in_window integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- No policies: nobody reads or writes this table directly, only the functions below.
ALTER TABLE public.campaign_discord ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_discord FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.campaign_discord TO service_role;

-- DM saves the webhook and which updates to send. A NULL _url keeps the saved link.
CREATE OR REPLACE FUNCTION public.set_campaign_discord(_campaign_id uuid, _url text, _schedule boolean, _recap boolean, _handouts boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  clean text := nullif(btrim(coalesce(_url, '')), '');
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = uid) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can set up Discord';
  END IF;
  IF clean IS NOT NULL THEN
    clean := regexp_replace(clean, '\?.*$', '');
    IF clean !~ '^https://(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)/api/webhooks/[0-9]{5,30}/[A-Za-z0-9_-]{20,120}$' THEN
      RAISE EXCEPTION 'That is not a Discord webhook link';
    END IF;
    INSERT INTO public.campaign_discord AS d (campaign_id, webhook_url, notify_schedule, notify_recap, notify_handouts)
    VALUES (_campaign_id, clean, coalesce(_schedule, true), coalesce(_recap, true), coalesce(_handouts, true))
    ON CONFLICT (campaign_id) DO UPDATE SET webhook_url = EXCLUDED.webhook_url, notify_schedule = EXCLUDED.notify_schedule,
      notify_recap = EXCLUDED.notify_recap, notify_handouts = EXCLUDED.notify_handouts, updated_at = now();
  ELSE
    UPDATE public.campaign_discord SET notify_schedule = coalesce(_schedule, notify_schedule),
      notify_recap = coalesce(_recap, notify_recap), notify_handouts = coalesce(_handouts, notify_handouts), updated_at = now()
     WHERE campaign_id = _campaign_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paste your Discord webhook link first'; END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_campaign_discord(uuid, text, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_campaign_discord(uuid, text, boolean, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_campaign_discord(_campaign_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can change Discord';
  END IF;
  DELETE FROM public.campaign_discord WHERE campaign_id = _campaign_id;
END $$;
REVOKE ALL ON FUNCTION public.clear_campaign_discord(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_campaign_discord(uuid) TO authenticated;

-- What the DM's settings screen shows: never the link itself, only its last 4 characters.
CREATE OR REPLACE FUNCTION public.campaign_discord_status(_campaign_id uuid)
RETURNS TABLE (connected boolean, link_end text, notify_schedule boolean, notify_recap boolean, notify_handouts boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can see Discord settings';
  END IF;
  RETURN QUERY
    SELECT true, right(d.webhook_url, 4), d.notify_schedule, d.notify_recap, d.notify_handouts
      FROM public.campaign_discord d WHERE d.campaign_id = _campaign_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::text, true, true, true;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.campaign_discord_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_discord_status(uuid) TO authenticated;

-- Used by the app's server when the DM's action should post to Discord.
-- Returns the link only to that campaign's DM, only when that kind of update
-- is switched on, and at most 30 posts per 10 minutes per campaign.
CREATE OR REPLACE FUNCTION public.campaign_discord_target(_campaign_id uuid, _event text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d public.campaign_discord;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can post to its Discord';
  END IF;
  SELECT * INTO d FROM public.campaign_discord WHERE campaign_id = _campaign_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (_event IN ('poll', 'picked') AND NOT d.notify_schedule)
     OR (_event = 'recap' AND NOT d.notify_recap)
     OR (_event = 'handout' AND NOT d.notify_handouts)
     OR _event NOT IN ('poll', 'picked', 'recap', 'handout', 'test', 'custom') THEN
    RETURN NULL;
  END IF;
  IF d.window_start < now() - interval '10 minutes' THEN
    UPDATE public.campaign_discord SET window_start = now(), posts_in_window = 1 WHERE campaign_id = _campaign_id;
  ELSIF d.posts_in_window >= 30 THEN
    RAISE EXCEPTION 'Too many Discord posts: wait a few minutes';
  ELSE
    UPDATE public.campaign_discord SET posts_in_window = posts_in_window + 1 WHERE campaign_id = _campaign_id;
  END IF;
  RETURN d.webhook_url;
END $$;
REVOKE ALL ON FUNCTION public.campaign_discord_target(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_discord_target(uuid, text) TO authenticated;
