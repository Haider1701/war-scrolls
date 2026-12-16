-- Ability score limits, checked by the database so a hand-made request can't save
-- impossible scores (a player found the create screen let every score reach 30).
--
--  * Every score is 1 to 30, for everyone.
--  * A player's own writes stop at 20 until the character is level 20. Only someone else
--    (the DM, through dm_fix_sheet) can set higher scores, e.g. for magic items.
--  * NPCs can go to 30.
--  * Existing scores aren't changed. An update is only checked on the scores it changes,
--    and lowering a score that is already too high is always allowed, so old characters
--    keep working.

CREATE OR REPLACE FUNCTION public.ability_scores_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c record;
  cap integer := 30;
  owner_writes boolean;
  k text;
  new_v integer;
  old_v integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.character_id IS DISTINCT FROM OLD.character_id THEN
    RAISE EXCEPTION 'Ability scores can''t be moved to another character';
  END IF;

  SELECT ch.user_id, ch.character_type, ch.class_level, ch.class_level_2 INTO c
    FROM public.characters ch WHERE ch.id = NEW.character_id;
  owner_writes := FOUND AND auth.uid() IS NOT NULL AND auth.uid() = c.user_id;
  IF owner_writes AND coalesce(c.character_type, 'player') <> 'npc'
     AND public.class_string_level(c.class_level) + public.class_string_level(coalesce(c.class_level_2, '')) < 20 THEN
    cap := 20;
  END IF;

  FOREACH k IN ARRAY ARRAY['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'] LOOP
    new_v := (to_jsonb(NEW) ->> k)::integer;
    old_v := CASE WHEN TG_OP = 'UPDATE' THEN (to_jsonb(OLD) ->> k)::integer END;
    CONTINUE WHEN new_v IS NULL;
    CONTINUE WHEN TG_OP = 'UPDATE' AND new_v IS NOT DISTINCT FROM old_v;
    IF new_v < 1 THEN
      RAISE EXCEPTION 'Ability scores can''t be lower than 1';
    END IF;
    -- Lowering a score that is already too high is fine.
    CONTINUE WHEN TG_OP = 'UPDATE' AND old_v IS NOT NULL AND new_v < old_v;
    IF new_v > 30 THEN
      RAISE EXCEPTION 'Ability scores can''t be higher than 30';
    END IF;
    IF new_v > cap THEN
      RAISE EXCEPTION 'Ability scores stop at 20 until level 20. Ask your DM to set higher ones (for magic items).';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.ability_scores_check() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ability_scores_check ON public.ability_scores;
CREATE TRIGGER trg_ability_scores_check
  BEFORE INSERT OR UPDATE ON public.ability_scores
  FOR EACH ROW EXECUTE FUNCTION public.ability_scores_check();
