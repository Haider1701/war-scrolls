import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { GuestDb, memoryGuestStore } from "./guestDb";

// The import writes through "@/lib/db"; point it at an in-memory database where a
// table can be told to refuse inserts.
const state = vi.hoisted(() => ({ db: null as any, refuseInsert: new Set<string>() }));
vi.mock("@/lib/db", () => ({
  supabase: {
    from(t: string) {
      const q = state.db.from(t);
      if (!state.refuseInsert.has(t)) return q;
      const refused = { data: null, error: { message: "insert refused" } };
      const thenable = { select: () => Promise.resolve(refused), then: (r: any, j: any) => Promise.resolve(refused).then(r, j) };
      return new Proxy(q, { get: (o, k) => (k === "insert" ? () => thenable : (o as any)[k]) });
    },
  },
}));

const { importCharacterPdf, isProficient, MAX_PDF_BYTES } = await import("./pdfImport");

async function sheet(fields: Record<string, string>, boxes: Record<string, boolean> = {}): Promise<File> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const form = doc.getForm();
  let y = 10;
  for (const [k, v] of Object.entries(fields)) {
    const tf = form.createTextField(k);
    tf.setText(v);
    tf.addToPage(page, { x: 10, y: (y += 12), width: 50, height: 10 });
  }
  for (const [k, on] of Object.entries(boxes)) {
    const cb = form.createCheckBox(k);
    if (on) cb.check();
    cb.addToPage(page, { x: 100, y: (y += 12), width: 8, height: 8 });
  }
  const bytes = await doc.save();
  return new File([bytes as Uint8Array<ArrayBuffer>], "sheet.pdf", { type: "application/pdf" });
}

const CHAR = { id: "c1", class_level: "Fighter 5", character_type: "player" } as any;

describe("PDF import", () => {
  beforeEach(() => {
    state.db = new GuestDb(memoryGuestStore({
      characters: [{ id: "c1", name: "Old" }],
      skills: [{ id: "old-skill", character_id: "c1", name: "Athletics", kind: "skill", modifier: 7, proficient: true }],
      spells: [{ id: "old-spell", character_id: "c1", name: "Shield", spell_level: 1 }],
    }));
    state.refuseInsert.clear();
  });

  it("keeps a section's old rows when the new ones can't be saved, and says so", async () => {
    state.refuseInsert.add("skills");
    const file = await sheet({ CharacterName: "Brin", ClassLevel: "Fighter 5", STR: "16", Athletics: "+6", "ST Strength": "+6" });
    const r = await importCharacterPdf(file, CHAR);
    expect(r.failed).toContain("Saving throws & skills");
    expect(r.applied).not.toContain("Saving throws & skills");
    expect(r.applied).toContain("Character name");
    const skills = state.db.tables().skills;
    expect(skills.map((s: any) => s.id)).toEqual(["old-skill"]);
  });

  it("replaces a section only once the new rows are in", async () => {
    const file = await sheet({ CharacterName: "Brin", ClassLevel: "Wizard 3", Race: "Elf", spells1014: "Fire Bolt", spells1016: "Magic Missile" });
    const r = await importCharacterPdf(file, CHAR);
    expect(r.applied).toContain("Spell list");
    const names = state.db.tables().spells.map((s: any) => s.name).sort();
    expect(names).toEqual(["Fire Bolt", "Magic Missile"]);
  });

  it("uses the sheet's proficiency dots, not the + sign", async () => {
    const file = await sheet(
      { CharacterName: "Brin", ClassLevel: "Fighter 5", STR: "16", DEX: "16", "ST Strength": "+6", "ST Dexterity": "+3", Athletics: "+6", Acrobatics: "+3" },
      { "Check Box 11": true, "Check Box 18": false, "Check Box 26": true, "Check Box 23": false },
    );
    await importCharacterPdf(file, CHAR);
    const by = (kind: string, name: string) => state.db.tables().skills.find((s: any) => s.kind === kind && s.name === name);
    expect(by("save", "Strength").proficient).toBe(true);
    expect(by("save", "Dexterity").proficient).toBe(false);
    expect(by("skill", "Athletics").proficient).toBe(true);
    expect(by("skill", "Acrobatics").proficient).toBe(false);
  });

  it("works proficiency out from the numbers when the sheet has no dots", () => {
    // STR 16 (+3), proficiency +3: +6 is proficient, +3 is not.
    expect(isProficient({}, "Check Box 11", 6, 16, true, 3)).toBe(true);
    expect(isProficient({}, "Check Box 11", 3, 16, true, 3)).toBe(false);
    expect(isProficient({}, "Check Box 11", 6, undefined, false, 3)).toBe(false);
  });

  it("refuses a PDF over the size limit before reading it", async () => {
    const big = { size: MAX_PDF_BYTES + 1, arrayBuffer: () => { throw new Error("should not read"); } } as unknown as File;
    await expect(importCharacterPdf(big, CHAR)).rejects.toThrow(/too big/);
  });
});
