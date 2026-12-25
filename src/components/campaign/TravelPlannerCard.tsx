import { useEffect, useState } from "react";
import { planTravel, sanitizeTravel, TERRAINS, type Pace, type Terrain, type TravelInput, type TravelPlan } from "@/lib/travel";
import * as accountStorage from "@/lib/accountStorage";
import { CompassIcon, RotateCwIcon, SwordsIcon } from "lucide-react";
import { stripEmoji } from "@/lib/glyphs";

const KEY = (campaignId: string) => `ember:travel:${campaignId}`;

function loadInput(campaignId: string): TravelInput {
  try {
    const raw = accountStorage.getItem(KEY(campaignId));
    if (raw) return sanitizeTravel(JSON.parse(raw));
  } catch { /* fall through */ }
  return sanitizeTravel({ miles: 48, pace: "normal", terrain: "road", hoursPerDay: 8, travellers: 4, encounterOneIn: 6, checksPerDay: 2 });
}

const CHECK_NAMES = ["", "Morning", "Afternoon", "Night", "Late night", "Dawn", "Dusk"];

/** DM tool: plan a journey day by day, with food, water, getting lost and random encounters. */
export function TravelPlannerCard({ campaignId }: { campaignId: string }) {
  const [input, setInput] = useState<TravelInput>(() => loadInput(campaignId));
  const [plan, setPlan] = useState<TravelPlan | null>(null);
  useEffect(() => {
    try { accountStorage.setItem(KEY(campaignId), JSON.stringify(input)); } catch { /* storage full or blocked */ }
  }, [campaignId, input]);

  const set = (patch: Partial<TravelInput>) => { setInput((x) => sanitizeTravel({ ...x, ...patch })); setPlan(null); };
  const num = (v: string) => Number(v.replace(/[^\d.]/g, "").slice(0, 6));

  return <section className="j-card space-y-3" aria-label="Travel planner">
    <h3 className="j-h text-lg"><CompassIcon aria-hidden="true" className="j-ico" /> Travel planner</h3>
    <p className="text-xs text-[var(--color-muted)]">Plan a journey: how many days, how much food and water, the check to stay on course, and which days bring a random encounter.</p>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <label className="text-xs text-[var(--color-muted)]">Distance (miles)<input inputMode="decimal" className="j-input mt-1" value={input.miles} onChange={(e) => set({ miles: num(e.target.value) })} /></label>
      <label className="text-xs text-[var(--color-muted)]">Pace<select className="j-input mt-1" value={input.pace} onChange={(e) => set({ pace: e.target.value as Pace })}><option value="fast">Fast</option><option value="normal">Normal</option><option value="slow">Slow</option></select></label>
      <label className="text-xs text-[var(--color-muted)]">Ground<select className="j-input mt-1" value={input.terrain} onChange={(e) => set({ terrain: e.target.value as Terrain })}>{TERRAINS.map((t) => <option key={t.id} value={t.id}>{stripEmoji(t.label)}</option>)}</select></label>
      <label className="text-xs text-[var(--color-muted)]">Hours a day<input inputMode="numeric" className="j-input mt-1" value={input.hoursPerDay} onChange={(e) => set({ hoursPerDay: num(e.target.value) })} /></label>
      <label className="text-xs text-[var(--color-muted)]">Travellers<input inputMode="numeric" className="j-input mt-1" value={input.travellers} onChange={(e) => set({ travellers: num(e.target.value) })} /></label>
      <label className="text-xs text-[var(--color-muted)]">Encounter chance<select className="j-input mt-1" value={input.encounterOneIn} onChange={(e) => set({ encounterOneIn: Number(e.target.value) })}>{[0, 4, 6, 8, 10, 12, 20].map((n) => <option key={n} value={n}>{n === 0 ? "None" : `1 in ${n}`}</option>)}</select></label>
      <label className="text-xs text-[var(--color-muted)]">Checks a day<select className="j-input mt-1" value={input.checksPerDay} onChange={(e) => set({ checksPerDay: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      <label className="text-xs text-[var(--color-muted)] flex items-end gap-2 pb-2"><input type="checkbox" checked={input.hot} onChange={(e) => set({ hot: e.target.checked })} /> Hot weather</label>
    </div>
    <button className="j-btn w-full" onClick={() => setPlan(planTravel(input))} disabled={input.miles <= 0}>{plan ? <><RotateCwIcon aria-hidden="true" className="j-ico" /> Roll the journey again</> : <><CompassIcon aria-hidden="true" className="j-ico" /> Plan the journey</>}</button>
    {plan && <div className="space-y-2" aria-live="polite">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="j-card !py-2"><div className="j-h text-xl">{plan.days.length}</div><div className="text-[10px] uppercase text-[var(--color-muted)]">days</div></div>
        <div className="j-card !py-2"><div className="j-h text-xl">{plan.milesPerDay}</div><div className="text-[10px] uppercase text-[var(--color-muted)]">miles a day</div></div>
        <div className="j-card !py-2"><div className="j-h text-xl">{plan.foodLb} lb</div><div className="text-[10px] uppercase text-[var(--color-muted)]">food</div></div>
        <div className="j-card !py-2"><div className="j-h text-xl">{plan.waterGal} gal</div><div className="text-[10px] uppercase text-[var(--color-muted)]">water</div></div>
      </div>
      <div className="text-xs text-[var(--color-muted)]">Pace: {plan.paceNote}. {plan.navDC != null ? <>Navigator rolls Wisdom (Survival) DC <b>{plan.navDC}</b> each day to stay on course.</> : "On a road nobody gets lost."}</div>
      <ul className="space-y-1 text-sm max-h-72 overflow-y-auto">{plan.days.map((d) => <li key={d.day} className="flex flex-wrap gap-x-2">
        <b>Day {d.day}</b><span>{d.miles} mi ({d.milesLeft} left)</span>
        {d.encounters.length > 0 && <span className="text-[var(--color-blood)]"><SwordsIcon aria-hidden="true" className="j-ico" /> Encounter: {d.encounters.map((c) => input.checksPerDay === 1 ? "today" : input.checksPerDay <= 3 ? CHECK_NAMES[c] : `check ${c}`).join(", ")}</span>}
        {d.forcedMarchDCs.length > 0 && <span className="text-[var(--color-muted)]">Pushing on: Con save DC {d.forcedMarchDCs.join(", ")} or 1 exhaustion each</span>}
      </li>)}</ul>
    </div>}
  </section>;
}
