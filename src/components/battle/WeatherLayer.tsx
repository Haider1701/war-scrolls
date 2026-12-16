import { useEffect, useRef } from "react";
import type { Weather } from "@/lib/battleApi";

type Drop = { x: number; y: number; v: number; s: number; d: number };

const LOOK: Record<Exclude<Weather, "none">, { tint: string; color: string; per: number }> = {
  rain: { tint: "rgba(30,45,70,0.18)", color: "rgba(170,200,235,0.55)", per: 5000 },
  storm: { tint: "rgba(15,20,40,0.32)", color: "rgba(180,205,240,0.6)", per: 3200 },
  snow: { tint: "rgba(220,230,245,0.10)", color: "rgba(255,255,255,0.85)", per: 6500 },
  fog: { tint: "rgba(200,205,215,0.30)", color: "rgba(225,228,235,0.10)", per: 40000 },
  ash: { tint: "rgba(60,40,30,0.20)", color: "rgba(200,190,180,0.7)", per: 7000 },
  leaves: { tint: "rgba(0,0,0,0)", color: "#c8762b", per: 22000 },
};

const MAX_PARTICLES = 160;

/**
 * Rain, snow, fog and the like over the board. Drawn on one canvas the size of
 * the screen, with a capped number of particles, paused when the tab is hidden.
 * People who ask for less motion get a still tint instead.
 */
export function WeatherLayer({ weather }: { weather: Weather }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c || weather === "none") return;
    const look = LOOK[weather];
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ctx = c.getContext?.("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let drops: Drop[] = [];
    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(MAX_PARTICLES, Math.max(8, Math.round((w * h) / look.per)));
      drops = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        v: 0.6 + Math.random() * 0.8,
        s: 0.6 + Math.random() * 0.9,
        d: Math.random() * Math.PI * 2,
      }));
    };
    resize();

    let raf = 0;
    let last = performance.now();
    let flash = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = look.tint;
      ctx.fillRect(0, 0, w, h);
      if (weather === "storm") {
        if (flash <= 0 && Math.random() < dt * 0.08) flash = 0.25;
        if (flash > 0) {
          ctx.fillStyle = `rgba(235,240,255,${Math.min(0.35, flash)})`;
          ctx.fillRect(0, 0, w, h);
          flash -= dt;
        }
      }
      ctx.strokeStyle = look.color;
      ctx.fillStyle = look.color;
      for (const p of drops) {
        switch (weather) {
          case "rain":
          case "storm": {
            const speed = (weather === "storm" ? 900 : 650) * p.v;
            const wind = weather === "storm" ? 260 : 90;
            p.x += wind * dt;
            p.y += speed * dt;
            ctx.lineWidth = p.s;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - wind * 0.025, p.y - speed * 0.025);
            ctx.stroke();
            break;
          }
          case "snow":
          case "ash": {
            p.d += dt * p.v;
            p.x += Math.sin(p.d) * 18 * dt;
            p.y += (weather === "snow" ? 45 : 28) * p.v * dt;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.s * (weather === "snow" ? 2 : 1.4), 0, Math.PI * 2);
            ctx.fill();
            break;
          }
          case "fog": {
            p.x += 12 * p.v * dt;
            const r = 140 * p.s;
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, "rgba(230,232,238,0.22)");
            g.addColorStop(1, "rgba(230,232,238,0)");
            ctx.fillStyle = g;
            ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
            break;
          }
          case "leaves": {
            p.d += dt * 2 * p.v;
            p.x += (40 + Math.sin(p.d) * 30) * dt;
            p.y += 35 * p.v * dt;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.d);
            ctx.fillStyle = p.s > 1.1 ? "#a8521f" : look.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, 5 * p.s, 2.5 * p.s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            break;
          }
        }
        if (p.y > h + 20) {
          p.y = -20;
          p.x = Math.random() * w;
        }
        if (p.x > w + 160) p.x = -160;
      }
      raf = requestAnimationFrame(frame);
    };

    const still = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = look.tint;
      ctx.fillRect(0, 0, w, h);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce || document.hidden) {
        still();
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    start();

    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      ro?.disconnect();
    };
  }, [weather]);

  if (weather === "none") return null;
  return (
    <canvas
      ref={ref}
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden
      data-testid={`weather-${weather}`}
    />
  );
}
