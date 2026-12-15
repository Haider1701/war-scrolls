-- Roadmap: class resource tracker and inventory weight / attunement.
-- Adds columns to existing tables only. Both tables already have row level
-- security (owner writes, DM reads shared sheets), so no new policies are needed.

-- Class resources (Rage, Ki, Channel Divinity, ...) as a small JSON list on the character:
-- [{ "id": "...", "name": "Rage", "max": 3, "used": 1, "reset": "long" }]
ALTER TABLE public.characters
  ADD COLUMN IF NOT EXISTS class_resources jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  ALTER TABLE public.characters ADD CONSTRAINT characters_class_resources_shape
    CHECK (jsonb_typeof(class_resources) = 'array' AND jsonb_array_length(class_resources) <= 20
           AND octet_length(class_resources::text) <= 8000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Inventory: weight per item (pounds), rarity and attunement.
ALTER TABLE public.equipment
  ADD COLUMN IF NOT EXISTS weight numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rarity text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS requires_attunement boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS attuned boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE public.equipment ADD CONSTRAINT equipment_weight_range CHECK (weight >= 0 AND weight <= 10000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.equipment ADD CONSTRAINT equipment_rarity_values
    CHECK (rarity IN ('', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- A character can be attuned to at most 3 magic items. Checked in the database so
-- a second tab or a hand-made request can't get around it.
CREATE OR REPLACE FUNCTION public.enforce_attunement_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.attuned AND (TG_OP = 'INSERT' OR NOT OLD.attuned OR OLD.character_id IS DISTINCT FROM NEW.character_id) THEN
    PERFORM 1 FROM public.equipment WHERE character_id = NEW.character_id FOR UPDATE;
    IF (SELECT count(*) FROM public.equipment
        WHERE character_id = NEW.character_id AND attuned AND id <> NEW.id) >= 3 THEN
      RAISE EXCEPTION 'A character can be attuned to at most 3 items' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS equipment_attunement_limit ON public.equipment;
CREATE TRIGGER equipment_attunement_limit BEFORE INSERT OR UPDATE OF attuned, character_id ON public.equipment
  FOR EACH ROW EXECUTE FUNCTION public.enforce_attunement_limit();
