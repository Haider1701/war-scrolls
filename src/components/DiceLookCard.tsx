import { Die3D, useDiceLook } from "@/components/Die3D";
import { DICE_SKINS, saveDiceLook } from "@/lib/diceSkins";
import { PaletteIcon } from "lucide-react";

/** Pick a dice skin and whether rolls tumble in 3D. Saved on this device. */
export function DiceLookCard() {
  const look = useDiceLook();
  return (
    <section className="j-card space-y-3" aria-label="Dice look">
      <div className="flex items-center gap-4 flex-wrap">
        <Die3D value={20} skin={look.skin} rolling={false} size={64} />
        <div className="flex-1 min-w-[12rem]">
          <h3 className="j-h text-lg"><PaletteIcon aria-hidden="true" className="j-ico" /> Dice look</h3>
          <p className="text-xs text-[var(--color-muted)]">
            Your dice colours and a 3D tumble when you roll. Only this device changes.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={look.tumble}
            onChange={(e) => saveDiceLook({ tumble: e.target.checked })}
          />
          3D tumble
        </label>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Dice skin">
        {DICE_SKINS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={look.skin.id === s.id}
            onClick={() => saveDiceLook({ skin: s.id })}
            className={`flex items-center gap-2 rounded border px-2 py-1 text-xs ${look.skin.id === s.id ? "border-[var(--color-ember)] j-glow-text" : "border-[rgba(255,106,0,0.25)]"}`}
          >
            <span
              className="inline-block w-4 h-4 rounded"
              style={{
                background: s.face,
                border: `2px solid ${s.edge}`,
                boxShadow: `0 0 6px ${s.glow}`,
              }}
              aria-hidden
            />
            {s.name}
          </button>
        ))}
      </div>
    </section>
  );
}
