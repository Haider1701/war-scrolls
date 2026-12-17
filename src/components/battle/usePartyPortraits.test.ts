import { describe, expect, it } from "vitest";
import { portraitMap } from "./usePartyPortraits";

describe("portraitMap", () => {
  it("keeps only safe pictures, keyed by character", () => {
    const m = portraitMap([
      { character_id: "a", image_url: "https://x.supabase.co/storage/v1/object/public/p/a.png" },
      { character_id: "b", image_url: "data:image/png;base64,iVBORw0KGgo=" },
      { character_id: "c", image_url: "javascript:alert(1)" },
      { character_id: "d", image_url: "http://insecure.example/a.png" },
      { character_id: "e", image_url: "data:text/html;base64,PGgxPg==" },
      { character_id: null, image_url: "https://x/y.png" },
      { character_id: "f", image_url: null },
    ] as any);
    expect(Object.keys(m).sort()).toEqual(["a", "b"]);
  });
});
