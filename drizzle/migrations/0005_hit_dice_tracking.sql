-- Short rest hit dice (bug 12 in the Ember Chronicle bug review).
-- Each character now tracks how many hit dice they've spent. A character has
-- one hit die per level; a short rest can only spend what's left, and a long
-- rest gives back half of them (at least one).

ALTER TABLE public.characters
  ADD COLUMN IF NOT EXISTS hit_dice_used integer NOT NULL DEFAULT 0 CHECK (hit_dice_used >= 0);

ALTER TABLE public.party_status
  ADD COLUMN IF NOT EXISTS hit_dice_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hit_dice_total integer NOT NULL DEFAULT 1;

-- Level from a class string: "War Cleric 3" -> 3, "Wizard" -> 1, "" -> 0.
CREATE OR REPLACE FUNCTION public.class_string_level(_s text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(btrim(_s), '') = '' THEN 0
    WHEN btrim(_s) ~ '[0-9]+$' THEN substring(btrim(_s) from '([0-9]+)$')::integer
    ELSE 1
  END
$$;

-- Same as 0000, plus hit_dice_used and hit_dice_total.
CREATE OR REPLACE FUNCTION public.refresh_party_status(_character_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.characters; a public.ability_scores; inv int; ins int; wis int; intl int; total int;
BEGIN
  SELECT * INTO c FROM public.characters WHERE id = _character_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO a FROM public.ability_scores WHERE character_id = _character_id LIMIT 1;
  wis := floor((coalesce(a.wisdom,10) - 10) / 2.0);
  intl := floor((coalesce(a.intelligence,10) - 10) / 2.0);
  total := greatest(1, public.class_string_level(c.class_level) + public.class_string_level(c.class_level_2));
  SELECT modifier INTO inv FROM public.skills WHERE character_id = _character_id AND name = 'Investigation' AND coalesce(kind,'skill') = 'skill' LIMIT 1;
  SELECT modifier INTO ins FROM public.skills WHERE character_id = _character_id AND name = 'Insight' AND coalesce(kind,'skill') = 'skill' LIMIT 1;
  INSERT INTO public.party_status AS p (membership_id, campaign_id, character_id, player_user_id, name, class_level, image_url,
    hp_current, hp_max, temp_hp, armor_class, speed, passive_perception, passive_investigation, passive_insight,
    hit_dice, con_mod, status_conditions, concentration_spell, death_save_successes, death_save_failures,
    hit_dice_used, hit_dice_total, updated_at)
  SELECT m.id, m.campaign_id, c.id, m.player_user_id, c.name,
    concat_ws(' / ', nullif(c.class_level,''), nullif(c.class_level_2,'')), c.image_url,
    coalesce(c.hp_current,0), coalesce(c.hp_max,0), c.temp_hp, coalesce(c.armor_class,10), coalesce(c.speed,30),
    coalesce(c.passive_perception,10), 10 + coalesce(inv, intl), 10 + coalesce(ins, wis),
    coalesce(c.hit_dice,''), floor((coalesce(a.constitution,10) - 10) / 2.0)::int,
    c.status_conditions, c.concentration_spell, c.death_save_successes, c.death_save_failures,
    least(c.hit_dice_used, total), total, now()
  FROM public.campaign_members m WHERE m.character_id = c.id
  ON CONFLICT (membership_id) DO UPDATE SET
    character_id = EXCLUDED.character_id, name = EXCLUDED.name, class_level = EXCLUDED.class_level, image_url = EXCLUDED.image_url,
    hp_current = EXCLUDED.hp_current, hp_max = EXCLUDED.hp_max, temp_hp = EXCLUDED.temp_hp, armor_class = EXCLUDED.armor_class,
    speed = EXCLUDED.speed, passive_perception = EXCLUDED.passive_perception, passive_investigation = EXCLUDED.passive_investigation,
    passive_insight = EXCLUDED.passive_insight, hit_dice = EXCLUDED.hit_dice, con_mod = EXCLUDED.con_mod,
    status_conditions = EXCLUDED.status_conditions, concentration_spell = EXCLUDED.concentration_spell,
    death_save_successes = EXCLUDED.death_save_successes, death_save_failures = EXCLUDED.death_save_failures,
    hit_dice_used = EXCLUDED.hit_dice_used, hit_dice_total = EXCLUDED.hit_dice_total, updated_at = now();
END $$;
REVOKE EXECUTE ON FUNCTION public.refresh_party_status(uuid) FROM PUBLIC, anon, authenticated;

-- DM edits on the party card write back to the character, now including spent hit dice.
CREATE OR REPLACE FUNCTION public.trg_party_to_character()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  UPDATE public.characters SET hp_current = NEW.hp_current, temp_hp = NEW.temp_hp,
    status_conditions = NEW.status_conditions, concentration_spell = NEW.concentration_spell,
    death_save_successes = NEW.death_save_successes, death_save_failures = NEW.death_save_failures,
    hit_dice_used = greatest(0, least(NEW.hit_dice_used, NEW.hit_dice_total))
  WHERE id = NEW.character_id;
  RETURN NEW;
END $$;

-- Long rest also gives back half of each character's hit dice (at least one).
CREATE OR REPLACE FUNCTION public.dm_long_rest(_campaign_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_campaign_dm(_campaign_id) THEN RAISE EXCEPTION 'Only the DM can call a long rest'; END IF;
  UPDATE public.party_status SET hp_current = hp_max, temp_hp = 0, status_conditions = '{}', concentration_spell = NULL,
    death_save_successes = 0, death_save_failures = 0,
    hit_dice_used = greatest(0, hit_dice_used - greatest(1, hit_dice_total / 2))
  WHERE campaign_id = _campaign_id;
  UPDATE public.spell_meta SET slots_used = '{}'::jsonb
    WHERE character_id IN (SELECT character_id FROM public.campaign_members WHERE campaign_id = _campaign_id AND character_id IS NOT NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.dm_long_rest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_long_rest(uuid) TO authenticated;

-- Backfill the new columns on existing party rows.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT DISTINCT character_id FROM public.campaign_members WHERE character_id IS NOT NULL LOOP
    PERFORM public.refresh_party_status(r.character_id);
  END LOOP;
END $$;
