/**
 * The painted look of built maps: seamless textures for the ground (grass
 * with blades, flagstones, planks, rippling water, cracked lava…), soft
 * borders where two grounds meet, and a finishing pass for every object
 * (a dark outline, a shadow on the ground, light from the top left and a
 * little grit) so they read like a painted battle map instead of flat shapes.
 *
 * Everything is drawn in the browser with plain canvas calls, no picture
 * files. Where there is no canvas to draw on (tests, the server), callers
 * fall back to the simple drawing.
 */

// ---------------------------------------------------------------- canvases

type Canvas = HTMLCanvasElement;
let factory: ((w: number, h: number) => Canvas | null) | null = null;
let canDraw: boolean | null = null;

/** Lets a script outside the browser (the preview renderer) supply canvases. */
export function setCanvasFactory(f: ((w: number, h: number) => Canvas | null) | null) {
  factory = f;
  canDraw = null;
}

export function makeCanvas(w: number, h: number): Canvas | null {
  w = Math.max(1, Math.ceil(w));
  h = Math.max(1, Math.ceil(h));
  if (factory) return factory(w, h);
  if (canDraw === false || typeof document === "undefined") return null;
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ok = !!c.getContext("2d");
    canDraw = ok;
    return ok ? c : null;
  } catch {
    canDraw = false;
    return null;
  }
}

function ctx2d(c: Canvas): CanvasRenderingContext2D {
  return c.getContext("2d") as CanvasRenderingContext2D;
}

// ---------------------------------------------------------------- noise

function h2(x: number, y: number, seed: number) {
  let n = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/** Value noise that repeats every `period` lattice cells, so textures tile. */
function vnoise(x: number, y: number, period: number, seed: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const w = (v: number) => ((v % period) + period) % period;
  const a = h2(w(x0), w(y0), seed);
  const b = h2(w(x0 + 1), w(y0), seed);
  const c = h2(w(x0), w(y0 + 1), seed);
  const d = h2(w(x0 + 1), w(y0 + 1), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Layered noise, 0..1, tiling over `size` pixels. */
function fbm(px: number, py: number, size: number, base: number, oct: number, seed: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = base;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise((px / size) * f, (py / size) * f, f, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

type RGB = [number, number, number];
function hex(c: string): RGB {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mix(a: RGB, b: RGB, t: number): RGB {
  t = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function ramp(stops: string[], t: number): RGB {
  const cs = stops.map(hex);
  t = Math.max(0, Math.min(0.9999, t)) * (cs.length - 1);
  const i = Math.floor(t);
  return mix(cs[i], cs[i + 1], t - i);
}

// ---------------------------------------------------------------- textures

/** Pixels across one texture tile. A tile covers TEX_SQUARES map squares. */
const TEX = 192;
export const TEX_SQUARES = 3;

type Paint = (c: CanvasRenderingContext2D, S: number) => void;
type Material = {
  /** Base colour of each pixel from layered noise. */
  shade: (x: number, y: number, S: number) => RGB;
  /** Extra strokes drawn over it: blades, mortar, planks… */
  extra?: Paint;
};

const rnd = (i: number, seed: number) => h2(i, i * 7 + 3, seed);

/** Short grass blades in many greens, wrapped so the tile stays seamless. */
function blades(n: number, colors: string[], len: number, seed: number): Paint {
  return (c, S) => {
    c.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const x = rnd(i, seed) * S;
      const y = rnd(i, seed + 1) * S;
      const a = -Math.PI / 2 + (rnd(i, seed + 2) - 0.5) * 1.3;
      const l = len * (0.5 + rnd(i, seed + 3));
      c.strokeStyle = colors[Math.floor(rnd(i, seed + 4) * colors.length)];
      c.lineWidth = 1 + rnd(i, seed + 5) * 1.2;
      for (const [ox, oy] of [
        [0, 0],
        [S, 0],
        [-S, 0],
        [0, S],
        [0, -S],
      ]) {
        c.beginPath();
        c.moveTo(x + ox, y + oy);
        c.quadraticCurveTo(
          x + ox + Math.cos(a) * l * 0.3,
          y + oy + Math.sin(a) * l * 0.6,
          x + ox + Math.cos(a) * l,
          y + oy + Math.sin(a) * l,
        );
        c.stroke();
      }
    }
  };
}

/** Little stones with a lit side and a shadow side. */
function pebbles(n: number, colors: string[], size: number, seed: number): Paint {
  return (c, S) => {
    for (let i = 0; i < n; i++) {
      const x = rnd(i, seed) * S;
      const y = rnd(i, seed + 1) * S;
      const r = size * (0.4 + rnd(i, seed + 2));
      for (const [ox, oy] of [
        [0, 0],
        [S, 0],
        [-S, 0],
        [0, S],
        [0, -S],
      ]) {
        c.fillStyle = "rgba(0,0,0,0.35)";
        c.beginPath();
        c.ellipse(x + ox + r * 0.25, y + oy + r * 0.3, r, r * 0.8, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = colors[i % colors.length];
        c.beginPath();
        c.ellipse(x + ox, y + oy, r, r * 0.8, rnd(i, seed + 3) * 3, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "rgba(255,255,255,0.18)";
        c.beginPath();
        c.ellipse(x + ox - r * 0.3, y + oy - r * 0.3, r * 0.4, r * 0.3, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  };
}

/** Irregular flagstones: rows of stones with mortar between and worn edges. */
function flagstones(rowsN: number, mortar: string, seed: number, cobble = false): Paint {
  return (c, S) => {
    const rh = S / rowsN;
    c.lineJoin = "round";
    for (let r = 0; r < rowsN; r++) {
      let x = -rnd(r, seed) * rh;
      let k = 0;
      while (x < S) {
        const w = cobble
          ? rh * (0.8 + rnd(r * 31 + k, seed + 1) * 0.5)
          : rh * (1 + rnd(r * 31 + k, seed + 1) * 1.1);
        const y = r * rh;
        const pad = rh * 0.07;
        const tone = rnd(r * 53 + k, seed + 2);
        c.fillStyle = `rgba(${tone > 0.5 ? "255,250,240" : "0,0,0"},${0.05 + Math.abs(tone - 0.5) * 0.18})`;
        c.strokeStyle = mortar;
        c.lineWidth = rh * 0.09;
        c.beginPath();
        if (cobble) c.ellipse(x + w / 2, y + rh / 2, w / 2 - pad, rh / 2 - pad, 0, 0, Math.PI * 2);
        else c.roundRect?.(x + pad, y + pad, w - pad * 2, rh - pad * 2, rh * 0.12);
        if (!c.roundRect && !cobble) c.rect(x + pad, y + pad, w - pad * 2, rh - pad * 2);
        c.fill();
        c.stroke();
        // Lit top-left edge, shadow bottom-right edge.
        c.strokeStyle = "rgba(255,245,225,0.12)";
        c.lineWidth = rh * 0.04;
        c.beginPath();
        c.moveTo(x + pad * 1.5, y + rh - pad * 1.5);
        c.lineTo(x + pad * 1.5, y + pad * 1.5);
        c.lineTo(x + w - pad * 1.5, y + pad * 1.5);
        c.stroke();
        x += w;
        k++;
      }
    }
  };
}

/** Floor planks with grain and nail heads. */
function plankLines(n: number, seed: number, dark = "rgba(30,16,6,0.75)"): Paint {
  return (c, S) => {
    const ph = S / n;
    for (let i = 0; i < n; i++) {
      const y = i * ph;
      c.fillStyle = `rgba(${rnd(i, seed) > 0.5 ? "255,230,190" : "0,0,0"},${0.04 + rnd(i, seed + 1) * 0.1})`;
      c.fillRect(0, y, S, ph);
      c.strokeStyle = dark;
      c.lineWidth = Math.max(1, ph * 0.08);
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(S, y);
      c.stroke();
      // Plank ends, offset per row.
      const cut = rnd(i, seed + 2) * S;
      c.beginPath();
      c.moveTo(cut, y);
      c.lineTo(cut, y + ph);
      c.stroke();
      c.fillStyle = "rgba(20,12,6,0.7)";
      for (const nx of [cut + ph * 0.25, cut - ph * 0.25]) {
        const xx = ((nx % S) + S) % S;
        c.fillRect(xx - 1, y + ph * 0.25, 2, 2);
        c.fillRect(xx - 1, y + ph * 0.7, 2, 2);
      }
      // Grain.
      c.strokeStyle = "rgba(40,20,8,0.22)";
      c.lineWidth = 1;
      for (let g = 0; g < 3; g++) {
        const gy = y + ph * (0.25 + g * 0.25) + (rnd(i * 9 + g, seed + 3) - 0.5) * ph * 0.15;
        c.beginPath();
        c.moveTo(0, gy);
        for (let x = 0; x <= S; x += S / 8)
          c.lineTo(x, gy + Math.sin(x * 0.05 + i + g) * ph * 0.05);
        c.stroke();
      }
    }
  };
}

function ripples(n: number, color: string, seed: number): Paint {
  return (c, S) => {
    c.strokeStyle = color;
    c.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const x = rnd(i, seed) * S;
      const y = rnd(i, seed + 1) * S;
      const l = S * (0.05 + rnd(i, seed + 2) * 0.12);
      c.lineWidth = 1 + rnd(i, seed + 3) * 1.5;
      for (const [ox, oy] of [
        [0, 0],
        [S, 0],
        [-S, 0],
        [0, S],
        [0, -S],
      ]) {
        c.beginPath();
        c.moveTo(x + ox - l, y + oy);
        c.quadraticCurveTo(x + ox, y + oy - l * 0.25, x + ox + l, y + oy);
        c.stroke();
      }
    }
  };
}

function cracks(n: number, color: string, width: number, seed: number): Paint {
  return (c, S) => {
    c.strokeStyle = color;
    c.lineCap = "round";
    c.lineJoin = "round";
    for (let i = 0; i < n; i++) {
      let x = rnd(i, seed) * S;
      let y = rnd(i, seed + 1) * S;
      let a = rnd(i, seed + 2) * Math.PI * 2;
      c.lineWidth = width * (0.5 + rnd(i, seed + 3));
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        a += (rnd(i * 13 + k, seed + 4) - 0.5) * 1.4;
        x += Math.cos(a) * S * 0.06;
        y += Math.sin(a) * S * 0.06;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  };
}

function leaves(n: number, colors: string[], size: number, seed: number): Paint {
  return (c, S) => {
    for (let i = 0; i < n; i++) {
      const x = rnd(i, seed) * S;
      const y = rnd(i, seed + 1) * S;
      c.fillStyle = colors[i % colors.length];
      c.beginPath();
      c.ellipse(x, y, size, size * 0.5, rnd(i, seed + 2) * 6, 0, Math.PI * 2);
      c.fill();
    }
  };
}

function both(...p: Paint[]): Paint {
  return (c, S) => p.forEach((f) => f(c, S));
}

const MATERIALS: Record<string, Material> = {
  grass: {
    shade: (x, y, S) =>
      ramp(
        ["#2f5523", "#3f6d2c", "#55843a", "#6c9a46"],
        fbm(x, y, S, 4, 4, 11) * 0.9 + fbm(x, y, S, 16, 2, 12) * 0.15,
      ),
    extra: blades(520, ["#2a4d1e", "#3d6a2a", "#5f9142", "#7aab52", "#8fbd5e"], 7, 3),
  },
  tallgrass: {
    shade: (x, y, S) => ramp(["#36602a", "#4f7f35", "#6f9e45"], fbm(x, y, S, 4, 4, 21)),
    extra: blades(900, ["#2e5520", "#4a7a30", "#6e9e45", "#90bd5a", "#a7c86a"], 13, 5),
  },
  dirt: {
    shade: (x, y, S) => ramp(["#4e3b26", "#674e33", "#7d6243", "#8c7150"], fbm(x, y, S, 5, 5, 31)),
    extra: pebbles(26, ["#7b6b58", "#8d7e6a", "#5e5143"], 2.6, 7),
  },
  mud: {
    shade: (x, y, S) => ramp(["#2a1d12", "#3b2a1a", "#4c3722", "#5b4430"], fbm(x, y, S, 4, 4, 41)),
    extra: both(ripples(18, "rgba(170,150,120,0.18)", 9), pebbles(8, ["#4a3b2c"], 2, 8)),
  },
  sand: {
    shade: (x, y, S) =>
      ramp(
        ["#b39761", "#c7ac74", "#d8c08a", "#e4d09d"],
        fbm(x, y, S, 3, 5, 51) * 0.8 +
          Math.sin((x + fbm(x, y, S, 4, 2, 52) * 40) * 0.12) * 0.06 +
          0.1,
      ),
    extra: pebbles(10, ["#a8936a", "#bfa77a"], 1.5, 10),
  },
  stone: {
    shade: (x, y, S) => ramp(["#4f4a44", "#625c55", "#77706a", "#8a837b"], fbm(x, y, S, 6, 5, 61)),
    extra: flagstones(5, "rgba(30,26,22,0.85)", 13),
  },
  cobble: {
    shade: (x, y, S) => ramp(["#545049", "#6d675f", "#837c73"], fbm(x, y, S, 6, 4, 71)),
    extra: flagstones(8, "rgba(40,34,28,0.9)", 15, true),
  },
  wood: {
    shade: (x, y, S) =>
      ramp(
        ["#5a3b20", "#71492a", "#8a5c35", "#9c6c40"],
        fbm(x * 0.25, y * 2.5, S, 3, 4, 81) * 0.85 + 0.08,
      ),
    extra: plankLines(6, 17),
  },
  bridge: {
    shade: (x, y, S) => ramp(["#5d3e22", "#7a5432", "#91663c"], fbm(x * 2.5, y * 0.3, S, 3, 4, 91)),
    extra: (c, S) => {
      c.save();
      c.translate(S, 0);
      c.rotate(Math.PI / 2);
      plankLines(5, 19, "rgba(20,10,4,0.9)")(c, S);
      c.restore();
    },
  },
  water: {
    shade: (x, y, S) =>
      ramp(
        ["#173f63", "#22567f", "#2f6d98", "#4687b0"],
        fbm(x, y, S, 3, 5, 101) * 0.8 + fbm(x, y, S, 12, 2, 102) * 0.2,
      ),
    extra: ripples(40, "rgba(190,225,245,0.22)", 21),
  },
  deep: {
    shade: (x, y, S) => ramp(["#0b2340", "#12304f", "#1a3f63", "#24507a"], fbm(x, y, S, 3, 5, 111)),
    extra: ripples(22, "rgba(150,200,235,0.14)", 23),
  },
  shallow: {
    shade: (x, y, S) => ramp(["#3a7d93", "#4f95a9", "#6fb0bd", "#93c8c8"], fbm(x, y, S, 3, 5, 121)),
    extra: both(
      pebbles(14, ["#8fa59a", "#a4b4a3"], 2.2, 24),
      ripples(30, "rgba(230,250,255,0.3)", 25),
    ),
  },
  lava: {
    shade: (x, y, S) => {
      const n = fbm(x, y, S, 4, 5, 131);
      const r = 1 - Math.abs(fbm(x, y, S, 3, 4, 132) * 2 - 1);
      return ramp(
        ["#2a0f08", "#5c1a0b", "#b3360f", "#f07a1d", "#ffd36a"],
        Math.pow(r, 3) * 0.85 + n * 0.25,
      );
    },
  },
  pit: {
    shade: (x, y, S) => ramp(["#020101", "#080605", "#110d0a"], fbm(x, y, S, 4, 3, 141)),
  },
  rubble: {
    shade: (x, y, S) => ramp(["#3f3a34", "#57514a", "#6b645c"], fbm(x, y, S, 5, 4, 151)),
    extra: pebbles(48, ["#7a736a", "#8e877d", "#5e5850", "#9d958a"], 4.5, 27),
  },
  swamp: {
    shade: (x, y, S) => {
      const n = fbm(x, y, S, 3, 5, 161);
      return n > 0.55
        ? ramp(["#2f4a3c", "#23443e"], (n - 0.55) * 4)
        : ramp(["#2f3a20", "#3e4b28", "#4d5a2f"], n * 1.8);
    },
    extra: both(
      blades(260, ["#3a4d24", "#56693a", "#6f7f45"], 6, 29),
      ripples(10, "rgba(160,200,170,0.15)", 30),
    ),
  },
  snow: {
    shade: (x, y, S) => ramp(["#c9d4de", "#dce4eb", "#eef3f7", "#ffffff"], fbm(x, y, S, 4, 5, 171)),
    extra: pebbles(5, ["#b9c4cd"], 1.5, 31),
  },
  ice: {
    shade: (x, y, S) => ramp(["#7fb6d0", "#9cc9de", "#bfe0ee", "#e3f4fb"], fbm(x, y, S, 3, 5, 181)),
    extra: cracks(14, "rgba(255,255,255,0.55)", 1.5, 33),
  },
  farm: {
    shade: (x, y, S) => {
      const row = Math.sin((y / S) * Math.PI * 2 * 6) * 0.5 + 0.5;
      return mix(
        ramp(["#4a3420", "#5f442a"], fbm(x, y, S, 5, 3, 191)),
        hex("#6f8a36"),
        row > 0.72 ? 0.75 : 0,
      );
    },
    extra: blades(220, ["#7f9a3e", "#93ad4b", "#5d7a2c"], 5, 35),
  },
  marble: {
    shade: (x, y, S) => {
      const v = Math.abs(Math.sin((x + y) * 0.04 + fbm(x, y, S, 4, 5, 201) * 9));
      return mix(
        ramp(["#cfc9bd", "#e1dbd0", "#efeae1"], fbm(x, y, S, 3, 3, 202)),
        hex("#8e877b"),
        Math.pow(1 - v, 14) * 0.8,
      );
    },
    extra: flagstones(3, "rgba(120,112,100,0.5)", 37),
  },
  carpet: {
    shade: (x, y, S) => {
      const b = x % (S / 3) < 6 || y % (S / 3) < 6 ? 0.6 : 0;
      return mix(
        ramp(["#5e1621", "#7a2430", "#8f2f3b"], fbm(x, y, S, 8, 3, 211)),
        hex("#c9a24a"),
        b * 0.5,
      );
    },
  },
  cave: {
    shade: (x, y, S) => ramp(["#2c2723", "#3b3530", "#4c4540", "#5a524b"], fbm(x, y, S, 4, 5, 221)),
    extra: both(
      cracks(10, "rgba(10,8,6,0.5)", 1.6, 39),
      pebbles(14, ["#57504a", "#665e56"], 2.4, 40),
    ),
  },
  ash: {
    shade: (x, y, S) => ramp(["#262322", "#34302e", "#45403d", "#5a5450"], fbm(x, y, S, 4, 5, 231)),
    extra: pebbles(10, ["#1b1918", "#6a2a14"], 1.6, 41),
  },
  gravel: {
    shade: (x, y, S) => ramp(["#6b665f", "#7f796f", "#958e83"], fbm(x, y, S, 6, 4, 241)),
    extra: pebbles(160, ["#a39b8f", "#8c857a", "#6e685f", "#b5ad9f"], 1.8, 43),
  },
  forest: {
    shade: (x, y, S) => ramp(["#26341a", "#33441f", "#41532a", "#4e5e30"], fbm(x, y, S, 4, 5, 251)),
    extra: both(
      leaves(120, ["#5b4a2a", "#7a5f2e", "#4a5a28", "#8a6a33", "#3e2f1c"], 3.2, 45),
      blades(160, ["#3d5a26", "#557a33"], 5, 46),
    ),
  },
  rock: {
    shade: (x, y, S) => {
      const r = 1 - Math.abs(fbm(x, y, S, 3, 5, 261) * 2 - 1);
      return ramp(
        ["#3c3834", "#57524c", "#77716a", "#958e85"],
        r * 0.8 + fbm(x, y, S, 8, 2, 262) * 0.2,
      );
    },
    extra: cracks(16, "rgba(20,16,12,0.55)", 1.8, 47),
  },
  tiles: {
    shade: (x, y, S) => ramp(["#6f604c", "#86765f", "#9a8a71"], fbm(x, y, S, 5, 4, 271)),
    extra: (c, S) => {
      const n = 6;
      const t = S / n;
      c.strokeStyle = "rgba(40,30,20,0.6)";
      c.lineWidth = 2;
      for (let i = 0; i <= n; i++) {
        c.beginPath();
        c.moveTo(i * t, 0);
        c.lineTo(i * t, S);
        c.moveTo(0, i * t);
        c.lineTo(S, i * t);
        c.stroke();
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
          if ((i + j) % 2) {
            c.fillStyle = "rgba(0,0,0,0.12)";
            c.fillRect(i * t + 1, j * t + 1, t - 2, t - 2);
          }
    },
  },
  road: {
    shade: (x, y, S) => ramp(["#6c573a", "#816947", "#977d57", "#a88f67"], fbm(x, y, S, 5, 5, 281)),
    extra: both(
      pebbles(30, ["#8d7a5d", "#a39070", "#6f5f48"], 2.2, 49),
      ripples(8, "rgba(60,45,30,0.25)", 50),
    ),
  },
  /** Natural rock walls of caves and mines. */
  rockwall: {
    shade: (x, y, S) => {
      const r = 1 - Math.abs(fbm(x, y, S, 3, 5, 293) * 2 - 1);
      return ramp(
        ["#15120f", "#24201c", "#3a3530", "#544d46"],
        r * 0.75 + fbm(x, y, S, 10, 2, 294) * 0.25,
      );
    },
    extra: cracks(22, "rgba(5,4,3,0.6)", 2, 53),
  },
  wall: {
    shade: (x, y, S) => ramp(["#2a2622", "#3a3530", "#4b4540"], fbm(x, y, S, 6, 4, 291)),
    extra: flagstones(6, "rgba(12,10,8,0.95)", 51),
  },
  nothing: {
    shade: () => hex("#0b0806"),
  },
  /** Fine grit laid over objects so they look painted. */
  grit: {
    shade: (x, y, S) => {
      const v = fbm(x, y, S, 24, 2, 301);
      return [v * 255, v * 255, v * 255];
    },
  },
};

/** Which texture each ground uses (by tile id). */
export const TILE_MATERIAL: Record<number, string> = {
  0: "nothing",
  1: "stone",
  2: "wall",
  3: "wood",
  4: "grass",
  5: "dirt",
  6: "water",
  7: "deep",
  8: "sand",
  9: "lava",
  10: "pit",
  11: "rubble",
  12: "mud",
  13: "swamp",
  14: "snow",
  15: "ice",
  16: "cobble",
  17: "road",
  18: "farm",
  19: "marble",
  20: "carpet",
  21: "tallgrass",
  22: "shallow",
  23: "cave",
  24: "bridge",
  25: "ash",
  26: "gravel",
  27: "forest",
  28: "rock",
  29: "tiles",
};

const texCache = new Map<string, Canvas | null>();

/** A seamless texture tile, built once. */
export function texture(name: string): Canvas | null {
  if (texCache.has(name)) return texCache.get(name) ?? null;
  const m = MATERIALS[name];
  const c = m ? makeCanvas(TEX, TEX) : null;
  if (c && m) {
    const g = ctx2d(c);
    const img = g.createImageData(TEX, TEX);
    for (let y = 0; y < TEX; y++)
      for (let x = 0; x < TEX; x++) {
        const [r, gg, b] = m.shade(x, y, TEX);
        const i = (y * TEX + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = gg;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    if (m.extra) {
      g.save();
      m.extra(g, TEX);
      g.restore();
    }
  }
  texCache.set(name, c);
  return c;
}

/**
 * Fill the current path with a texture. `unit` is how many pixels one map
 * square is, so textures keep their size at every zoom.
 */
export function fillTexture(ctx: CanvasRenderingContext2D, name: string, unit: number, alpha = 1) {
  const t = texture(name);
  if (!t) return false;
  const pat = ctx.createPattern(t as unknown as CanvasImageSource, "repeat");
  if (!pat) return false;
  const k = (unit * TEX_SQUARES) / TEX;
  ctx.save();
  ctx.clip();
  ctx.globalAlpha *= alpha;
  ctx.scale(k, k);
  ctx.fillStyle = pat;
  ctx.fillRect(-1e5, -1e5, 2e5, 2e5);
  ctx.restore();
  return true;
}

// ---------------------------------------------------------------- the ground

/** How strongly a ground spreads over its neighbours at soft borders. */
const BLEND: Record<number, number> = {
  4: 6, // grass
  21: 7, // tall grass
  27: 8, // forest floor
  5: 4, // dirt
  12: 3, // mud
  13: 5, // swamp
  8: 2, // sand
  14: 9, // snow
  25: 4, // ash
  26: 3, // gravel
  18: 5, // farmland
  17: 1, // dirt road
  28: 6, // mountain rock
  11: 5, // rubble
  23: 2, // cave floor
  22: 0.5, // shallow water
  6: 0.7, // water
  7: 0.9, // deep water
};

/**
 * Paint the squares with textures, soft borders between grounds, shores on
 * water, a glow around lava and raised walls. Returns false when there's no
 * canvas support, so the caller can draw the plain way.
 */
export function drawGroundArt(
  ctx: CanvasRenderingContext2D,
  tiles: Uint8Array,
  cols: number,
  rows: number,
  px: number,
  tileInfo: (id: number) => { wall?: boolean; liquid?: boolean },
): boolean {
  if (!texture("grass")) return false;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= cols || y >= rows ? -1 : tiles[y * cols + x];
  const present = new Set<number>(tiles);

  // Walls next to built floors are masonry; walls only next to caves and
  // open ground are bare rock.
  const BUILT = new Set([1, 3, 16, 19, 20, 24, 29]);
  const rockWall = new Uint8Array(cols * rows);
  if (present.has(2))
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (tiles[y * cols + x] !== 2) continue;
        let built = false;
        for (let j = -2; j <= 2 && !built; j++)
          for (let i = -2; i <= 2 && !built; i++) if (BUILT.has(at(x + i, y + j))) built = true;
        rockWall[y * cols + x] = built ? 0 : 1;
      }
  const layers: { id: number; rock?: boolean }[] = [...present].map((id) => ({ id }));
  if (present.has(2)) layers.push({ id: 2, rock: true });

  // 1. Each ground's texture, filled in one go so it runs seamlessly across squares.
  for (const { id, rock } of layers) {
    ctx.beginPath();
    for (let y = 0; y < rows; y++) {
      let run = -1;
      for (let x = 0; x <= cols; x++) {
        const i = y * cols + x;
        const on =
          x < cols &&
          tiles[i] === id &&
          (id !== 2 || (rock ? rockWall[i] === 1 : rockWall[i] === 0));
        if (on && run < 0) run = x;
        if (!on && run >= 0) {
          ctx.rect(run * px, y * px, (x - run) * px, px);
          run = -1;
        }
      }
    }
    const name = rock ? "rockwall" : (TILE_MATERIAL[id] ?? "stone");
    if (!fillTexture(ctx, name, px)) {
      ctx.fillStyle = "#555";
      ctx.fill();
    }
  }

  // 2. Soft, ragged borders: the stronger ground creeps over the weaker one.
  const bands = new Map<number, [number, number, number, number, number, number][]>();
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const a = tiles[y * cols + x];
      const pa = BLEND[a] ?? 0;
      if (tileInfo(a).wall) continue;
      for (const [dx, dy] of dirs) {
        const b = at(x + dx, y + dy);
        if (b < 0 || b === a) continue;
        const pb = BLEND[b] ?? 0;
        if (pb <= pa || pb === 0) continue;
        // Water only spreads into other water; land spreads onto water as a shore.
        if (tileInfo(b).liquid && !tileInfo(a).liquid) continue;
        const list = bands.get(b) ?? [];
        list.push([x, y, dx, dy, a, b]);
        bands.set(b, list);
      }
    }
  for (const [b, list] of bands) {
    ctx.beginPath();
    for (const [x, y, dx, dy] of list) ragged(ctx, x, y, dx, dy, px, b);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = px * 0.12;
    fillTexture(ctx, TILE_MATERIAL[b] ?? "grass", px);
    ctx.restore();
  }

  // 3. Shores: land creeping onto water already casts a soft wet shadow (step 2).

  // 4. Lava glows onto what's around it.
  if (present.has(9)) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (tiles[y * cols + x] !== 9) continue;
        const near = dirs.some(([dx, dy]) => {
          const b = at(x + dx, y + dy);
          return b >= 0 && b !== 9;
        });
        if (!near) continue;
        const cx = (x + 0.5) * px;
        const cy = (y + 0.5) * px;
        const g = ctx.createRadialGradient(cx, cy, px * 0.2, cx, cy, px * 1.4);
        g.addColorStop(0, "rgba(255,120,30,0.28)");
        g.addColorStop(1, "rgba(255,80,20,0)");
        ctx.fillStyle = g;
        ctx.fillRect(cx - px * 1.5, cy - px * 1.5, px * 3, px * 3);
      }
    ctx.restore();
  }

  // 5. Pits look deep: dark falls in from their edges.
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (tiles[y * cols + x] !== 10) continue;
      for (const [dx, dy] of dirs) {
        const b = at(x + dx, y + dy);
        if (b === 10 || b < 0) continue;
        edgeStroke(ctx, x, y, dx, dy, px, "rgba(120,100,80,0.35)", px * 0.05, 0.02);
      }
    }

  // 6. Walls stand up: lit top edge, dark sides, shadow on the floor.
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (!tileInfo(tiles[y * cols + x]).wall) continue;
      const X = x * px;
      const Y = y * px;
      const wallAt = (xx: number, yy: number) => {
        const t = at(xx, yy);
        return t < 0 || !!tileInfo(t).wall;
      };
      if (!wallAt(x, y + 1)) {
        const g = ctx.createLinearGradient(0, Y + px, 0, Y + px * 1.35);
        g.addColorStop(0, "rgba(0,0,0,0.55)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(X, Y + px, px, px * 0.35);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(X, Y + px * 0.86, px, px * 0.14);
      }
      if (!wallAt(x + 1, y)) {
        const g = ctx.createLinearGradient(X + px, 0, X + px * 1.25, 0);
        g.addColorStop(0, "rgba(0,0,0,0.45)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(X + px, Y, px * 0.25, px);
      }
      if (!wallAt(x, y - 1)) {
        ctx.fillStyle = "rgba(255,240,215,0.16)";
        ctx.fillRect(X, Y, px, Math.max(2, px * 0.09));
      }
      if (!wallAt(x - 1, y)) {
        ctx.fillStyle = "rgba(255,240,215,0.1)";
        ctx.fillRect(X, Y, Math.max(2, px * 0.07), px);
      }
    }

  // 7. Big soft patches of light and shade so the textures don't look tiled.
  const big = texture("grit");
  if (big) {
    const k = (px * 14) / TEX;
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.45;
    ctx.scale(k, k);
    const pat = ctx.createPattern(big as unknown as CanvasImageSource, "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, (cols * px) / k, (rows * px) / k);
    }
    ctx.restore();
  }
  return true;
}

/** A band inside square (x,y) along its edge toward (dx,dy), with a ragged inner line. */
function ragged(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  px: number,
  seed: number,
) {
  const n = 6;
  // Edge runs from p0 to p1 on the side facing the neighbour.
  const X = x * px;
  const Y = y * px;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // Same depth at the shared corners of neighbouring squares, so bands join up.
    const gx = dx !== 0 ? x + (dx > 0 ? 1 : 0) : x + t;
    const gy = dy !== 0 ? y + (dy > 0 ? 1 : 0) : y + t;
    const ends = i === 0 || i === n ? 0.5 : 1;
    const d =
      px *
      (0.12 + 0.26 * h2(Math.round(gx * n), Math.round(gy * n), seed + dx * 3 + dy * 5)) *
      ends;
    if (dx > 0) pts.push([X + px - d, Y + t * px]);
    else if (dx < 0) pts.push([X + d, Y + t * px]);
    else if (dy > 0) pts.push([X + t * px, Y + px - d]);
    else pts.push([X + t * px, Y + d]);
  }
  if (dx > 0) {
    ctx.moveTo(X + px, Y);
    pts.forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.lineTo(X + px, Y + px);
  } else if (dx < 0) {
    ctx.moveTo(X, Y);
    pts.forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.lineTo(X, Y + px);
  } else if (dy > 0) {
    ctx.moveTo(X, Y + px);
    pts.forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.lineTo(X + px, Y + px);
  } else {
    ctx.moveTo(X, Y);
    pts.forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.lineTo(X + px, Y);
  }
  ctx.closePath();
}

/** A soft wavy line just inside square (x,y)'s edge toward (dx,dy). */
function edgeStroke(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  px: number,
  color: string,
  width: number,
  inset: number,
) {
  const X = x * px;
  const Y = y * px;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, width);
  ctx.lineCap = "round";
  ctx.beginPath();
  const n = 5;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const wob = (h2(x * 7 + i, y * 11 + dx * 3 + dy * 5, 91) - 0.5) * px * 0.06;
    const d = px * inset + wob;
    let p: [number, number];
    if (dx > 0) p = [X + px - d, Y + t * px];
    else if (dx < 0) p = [X + d, Y + t * px];
    else if (dy > 0) p = [X + t * px, Y + px - d];
    else p = [X + t * px, Y + d];
    if (i) ctx.lineTo(p[0], p[1]);
    else ctx.moveTo(p[0], p[1]);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- the object finish

/** True while an object is being drawn into a finished sprite (its own shadow is skipped). */
export let finishing = false;

type Sprite = { body: Canvas; shadow: Canvas; m: number };
const spriteCache = new Map<string, Sprite | null>();
const SPRITE_LIMIT = 500;

/**
 * Draw an object (centred on 0,0 in the current transform) with an outline,
 * light from the top left, painted grit and a soft shadow that always falls
 * down and to the right on the map, whatever way the object is turned.
 * `rot` is the turn in degrees already applied by the caller (for the shadow).
 * `lift` is how tall it stands: 0 lies flat, 3 is a tower or a big tree.
 * Returns false when there's no canvas support.
 */
export function drawFinished(
  ctx: CanvasRenderingContext2D,
  key: string,
  draw: (c: CanvasRenderingContext2D, W: number, H: number) => void,
  W: number,
  H: number,
  rot: number,
  lift = 2,
  unitPx?: number,
): boolean {
  // Sprites are made at a few fixed sizes and scaled, so zooming in and out
  // doesn't repaint every object again.
  const q = unitPx ? (SIZE_STEPS.find((v) => v >= unitPx) ?? SIZE_STEPS[SIZE_STEPS.length - 1]) : 0;
  const sc = q ? q / unitPx! : 1;
  const k = `${key}|${Math.round(W * sc)}|${Math.round(H * sc)}|${lift}`;
  let s = spriteCache.get(k);
  if (s === undefined) {
    s = makeSprite(draw, W * sc, H * sc, lift);
    if (spriteCache.size > SPRITE_LIMIT)
      spriteCache.delete(spriteCache.keys().next().value as string);
    spriteCache.set(k, s);
  }
  if (!s) return false;
  ctx.save();
  if (sc !== 1) ctx.scale(1 / sc, 1 / sc);
  const w = W * sc;
  const h = H * sc;
  const u = Math.min(w, h);
  if (lift > 0) {
    // Shadow offset in map space: undo the turn for the offset only.
    const off = Math.min(u * 0.09 * lift, 26 * sc);
    const a = (-rot * Math.PI) / 180;
    const ox = off * (Math.cos(a) - Math.sin(a)) * 0.75;
    const oy = off * (Math.sin(a) + Math.cos(a));
    ctx.drawImage(s.shadow as unknown as CanvasImageSource, -w / 2 - s.m + ox, -h / 2 - s.m + oy);
  }
  ctx.drawImage(s.body as unknown as CanvasImageSource, -w / 2 - s.m, -h / 2 - s.m);
  ctx.restore();
  return true;
}

const SIZE_STEPS = [12, 16, 24, 32, 40, 48, 64, 80, 96, 128];

function makeSprite(
  draw: (c: CanvasRenderingContext2D, W: number, H: number) => void,
  W: number,
  H: number,
  lift: number,
): Sprite | null {
  const u = Math.min(W, H);
  const m = Math.ceil(Math.max(4, u * 0.45));
  const cw = W + m * 2;
  const chh = H + m * 2;
  const art = makeCanvas(cw, chh);
  const body = makeCanvas(cw, chh);
  const shadow = makeCanvas(cw, chh);
  if (!art || !body || !shadow) return null;
  const a = ctx2d(art);
  a.translate(cw / 2, chh / 2);
  finishing = true;
  try {
    draw(a, W, H);
  } catch {
    /* a broken drawing just shows nothing */
  } finally {
    finishing = false;
  }
  a.setTransform(1, 0, 0, 1, 0, 0);

  // The silhouette, for the outline, the shadow and to trim the finish to the shape.
  const sil = makeCanvas(cw, chh);
  if (!sil) return null;
  const sc = ctx2d(sil);
  sc.drawImage(art as unknown as CanvasImageSource, 0, 0);
  sc.globalCompositeOperation = "source-in";
  sc.fillStyle = "rgb(18,11,5)";
  sc.fillRect(0, 0, cw, chh);

  // Only the solid parts cast a shadow and get an outline, not soft glows.
  const solid = makeCanvas(cw, chh);
  if (!solid) return null;
  const so = ctx2d(solid);
  try {
    const img = sc.getImageData(0, 0, cw, chh);
    const d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 150 ? 255 : 0;
    so.putImageData(img, 0, 0);
  } catch {
    so.drawImage(sil as unknown as CanvasImageSource, 0, 0);
  }

  // Light from the top left, dark to the bottom right, only on the object.
  a.globalCompositeOperation = "source-atop";
  const g = a.createLinearGradient(m, m, m + W, m + H);
  g.addColorStop(0, "rgba(255,244,220,0.22)");
  g.addColorStop(0.45, "rgba(255,244,220,0)");
  g.addColorStop(0.6, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(10,6,2,0.32)");
  a.fillStyle = g;
  a.fillRect(0, 0, cw, chh);
  // Painted grit, then trimmed back to the object's own shape.
  const grit = texture("grit");
  const pat = grit ? a.createPattern(grit as unknown as CanvasImageSource, "repeat") : null;
  if (pat) {
    a.globalAlpha = 0.22;
    a.globalCompositeOperation = "overlay";
    a.fillStyle = pat;
    a.fillRect(0, 0, cw, chh);
    a.globalAlpha = 1;
    a.globalCompositeOperation = "destination-in";
    a.drawImage(sil as unknown as CanvasImageSource, 0, 0);
  }
  a.globalCompositeOperation = "source-over";

  // Body: dark outline under the art.
  const b = ctx2d(body);
  const o = Math.max(1, Math.min(3, u * 0.035));
  // Things lying flat (rugs, fields, puddles) get no outline.
  b.globalAlpha = lift > 0 ? 0.85 : 0;
  for (const [dx, dy] of [
    [o, 0],
    [-o, 0],
    [0, o],
    [0, -o],
    [o * 0.7, o * 0.7],
    [-o * 0.7, o * 0.7],
    [o * 0.7, -o * 0.7],
    [-o * 0.7, -o * 0.7],
  ])
    b.drawImage(solid as unknown as CanvasImageSource, dx, dy);
  b.globalAlpha = 1;
  b.drawImage(art as unknown as CanvasImageSource, 0, 0);
  // Ambient shade where the object meets the ground.
  if (lift > 0) {
    b.globalCompositeOperation = "source-atop";
    const r = b.createRadialGradient(
      cw / 2,
      chh / 2,
      u * 0.2,
      cw / 2,
      chh / 2,
      Math.max(W, H) * 0.75,
    );
    r.addColorStop(0, "rgba(0,0,0,0)");
    r.addColorStop(1, "rgba(0,0,0,0.18)");
    b.fillStyle = r;
    b.fillRect(0, 0, cw, chh);
    b.globalCompositeOperation = "source-over";
  }

  // Shadow: the silhouette, softened.
  const sh = ctx2d(shadow) as CanvasRenderingContext2D & { filter?: string };
  const blur = Math.max(1, u * 0.05 * (1 + lift * 0.5));
  if (typeof sh.filter === "string") {
    sh.filter = `blur(${blur.toFixed(1)}px)`;
    sh.globalAlpha = 0.5;
    sh.drawImage(solid as unknown as CanvasImageSource, 0, 0);
    sh.filter = "none";
  } else {
    sh.globalAlpha = 0.12;
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++)
        sh.drawImage(
          sil as unknown as CanvasImageSource,
          (i - 2) * blur * 0.5,
          (j - 2) * blur * 0.5,
        );
  }
  return { body, shadow, m };
}

/** Forget cached sprites (tests). */
export function clearArtCache() {
  spriteCache.clear();
}
