-- Party card edits can only reach the character that is really in that seat.
--
-- Before: signed-in users had UPDATE on every column of party_status, and the
-- "DM updates party" policy only checked campaign_id. A DM (or co-DM) could set
-- character_id on a party row of their own campaign to any character's id, and the
-- SECURITY DEFINER write-back trigger then copied HP, conditions and death saves
-- onto that character, skipping row security.
--
-- After:
--  * The app's users may only change the play fields on a party row (HP, temp HP,
--    conditions, concentration, death saves, spent hit dice). character_id,
--    campaign_id, membership_id, player_user_id and the rest are server-only.
--  * The write-back trigger uses the row's old character_id, only writes when the
--    membership still points at that character in that campaign, and does nothing
--    on snapshot refreshes (when the server itself changes character_id).
-- Safe to run more than once.

REVOKE UPDATE ON public.party_status FROM authenticated;
--> statement-breakpoint
GRANT UPDATE (hp_current, temp_hp, status_conditions, concentration_spell,
              death_save_successes, death_save_failures, hit_dice_used)
  ON public.party_status TO authenticated;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.trg_party_to_character()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  -- A snapshot refresh (refresh_party_status) can move the row to a new character;
  -- that is the server copying the sheet, not an edit to write back.
  IF NEW.character_id IS DISTINCT FROM OLD.character_id
     OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
     OR NEW.membership_id IS DISTINCT FROM OLD.membership_id THEN
    RETURN NEW;
  END IF;
  UPDATE public.characters c SET hp_current = NEW.hp_current, temp_hp = NEW.temp_hp,
    status_conditions = NEW.status_conditions, concentration_spell = NEW.concentration_spell,
    death_save_successes = NEW.death_save_successes, death_save_failures = NEW.death_save_failures,
    hit_dice_used = greatest(0, least(NEW.hit_dice_used, OLD.hit_dice_total))
  WHERE c.id = OLD.character_id
    AND EXISTS (SELECT 1 FROM public.campaign_members m
                 WHERE m.id = OLD.membership_id
                   AND m.campaign_id = OLD.campaign_id
                   AND m.character_id = OLD.character_id);
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_party_to_character() FROM PUBLIC, anon, authenticated;
