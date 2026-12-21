import { describe, expect, it } from "vitest";
import {
  classifyGatewayError,
  makePortrait,
  pictureData,
  PORTRAIT_MODELS,
} from "./portraitGenerate";
import { imageMimeFromBase64 } from "./portraitPrompt";

const PNG = "iVBORw0KGgoAAAANSUhEUg";
const isPicture = (b64: string) => imageMimeFromBase64(b64) !== null;
const noFetch = async () => {
  throw new Error("no fetch expected");
};
function named(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(name), { name, ...extra });
}

describe("makePortrait", () => {
  it("returns the first model's picture", async () => {
    const calls: string[] = [];
    const out = await makePortrait(
      async (p) => {
        calls.push(p.model);
        return { data: [{ b64_json: PNG }] };
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out).toEqual({ ok: true, b64: PNG, model: PORTRAIT_MODELS[0] });
    expect(calls).toEqual([PORTRAIT_MODELS[0]]);
  });

  it("asks for a 3:4 picture with the prompt", async () => {
    let seen: unknown;
    await makePortrait(
      async (p) => {
        seen = p;
        return { data: [{ b64_json: PNG }] };
      },
      "an elf",
      noFetch,
      isPicture,
    );
    expect(seen).toEqual({
      model: PORTRAIT_MODELS[0],
      prompt: "an elf",
      image_config: { aspect_ratio: "3:4" },
    });
  });

  it("tries the second model when the first sends nothing", async () => {
    const calls: string[] = [];
    const out = await makePortrait(
      async (p) => {
        calls.push(p.model);
        return p.model === PORTRAIT_MODELS[0] ? { data: [] } : { data: [{ b64_json: PNG }] };
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out.ok && out.model).toBe(PORTRAIT_MODELS[1]);
    expect(calls).toEqual([...PORTRAIT_MODELS]);
  });

  it("tries the second model when the first throws a model error", async () => {
    const out = await makePortrait(
      async (p) => {
        if (p.model === PORTRAIT_MODELS[0])
          throw named("RequestRejectedError", { code: "request_rejected", httpStatus: 400 });
        return { data: [{ b64_json: PNG }] };
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out.ok).toBe(true);
  });

  it("stops at once when the gateway is busy", async () => {
    let n = 0;
    const out = await makePortrait(
      async () => {
        n++;
        throw named("RateLimitError", { code: "rate_limited", httpStatus: 429 });
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out).toMatchObject({ ok: false, reason: "busy" });
    expect(n).toBe(1);
  });

  it("stops at once when the AI balance is used up", async () => {
    const out = await makePortrait(
      async () => {
        throw named("PaymentRequiredError", { httpStatus: 402 });
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out).toMatchObject({ ok: false, reason: "no_balance" });
  });

  it("stops at once when the key is missing", async () => {
    const out = await makePortrait(
      async () => {
        throw named("ConfigurationError", { code: "configuration_error" });
      },
      "x",
      noFetch,
      isPicture,
    );
    expect(out).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("reports no picture when both models send something that isn't a picture", async () => {
    const out = await makePortrait(
      async () => ({ data: [{ b64_json: "bm90IGFuIGltYWdl" }] }),
      "x",
      noFetch,
      isPicture,
    );
    expect(out).toMatchObject({ ok: false, reason: "no_picture" });
  });

  it("copes with an odd reply shape", async () => {
    const out = await makePortrait(async () => ({ data: "nope" }), "x", noFetch, isPicture);
    expect(out).toMatchObject({ ok: false, reason: "no_picture" });
    const out2 = await makePortrait(async () => null, "x", noFetch, isPicture);
    expect(out2).toMatchObject({ ok: false, reason: "no_picture" });
  });
});

describe("pictureData", () => {
  it("strips a data-URL prefix and whitespace", async () => {
    expect(await pictureData({ b64_json: `data:image/png;base64,${PNG}\n` }, noFetch)).toBe(PNG);
  });
  it("reads a data URL in the url field", async () => {
    expect(await pictureData({ url: `data:image/png;base64,${PNG}` }, noFetch)).toBe(PNG);
  });
  it("downloads an https link", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const out = await pictureData(
      { url: "https://example.com/a.png" },
      async () => new Response(bytes),
    );
    expect(out).toBe(btoa(String.fromCharCode(...bytes)));
  });
  it("refuses plain http and failed downloads", async () => {
    expect(await pictureData({ url: "http://example.com/a.png" }, noFetch)).toBeNull();
    expect(
      await pictureData(
        { url: "https://example.com/a.png" },
        async () => new Response("", { status: 404 }),
      ),
    ).toBeNull();
    expect(
      await pictureData({ url: "https://example.com/a.png" }, async () => {
        throw new Error("down");
      }),
    ).toBeNull();
  });
  it("refuses a huge picture", async () => {
    expect(await pictureData({ b64_json: "A".repeat(12 * 1024 * 1024) }, noFetch)).toBeNull();
  });
});

describe("classifyGatewayError", () => {
  it("sorts errors", () => {
    expect(classifyGatewayError(named("RateLimitError"))).toBe("busy");
    expect(classifyGatewayError({ httpStatus: 402 })).toBe("no_balance");
    expect(classifyGatewayError(named("AuthenticationError"))).toBe("unavailable");
    expect(classifyGatewayError(named("NetworkError"))).toBe("network");
    expect(classifyGatewayError(named("TimeoutError"))).toBe("network");
    expect(classifyGatewayError(new Error("x"))).toBe("no_picture");
    expect(classifyGatewayError(null)).toBe("no_picture");
  });
});
