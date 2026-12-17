import { useEffect, useState } from "react";
import {
  DICE_LOOK_EVENT,
  readDiceLook,
  restingTilt,
  type DiceLook,
  type DiceSkin,
} from "@/lib/diceSkins";

/** The dice look chosen on this device; updates when it changes on another screen. */
export function useDiceLook(): DiceLook {
  const [look, setLook] = useState<DiceLook>(() =>
    typeof window === "undefined" ? { skin: readDiceLook().skin, tumble: true } : readDiceLook(),
  );
  useEffect(() => {
    const update = () => setLook(readDiceLook());
    window.addEventListener(DICE_LOOK_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(DICE_LOOK_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return look;
}

const FACES = ["front", "back", "right", "left", "top", "bottom"] as const;

/** A tumbling 3D die showing `value`. Settles when `rolling` is false. */
export function Die3D({
  value,
  skin,
  rolling,
  size = 96,
}: {
  value: number;
  skin: DiceSkin;
  rolling: boolean;
  size?: number;
}) {
  const tilt = restingTilt(value);
  return (
    <div
      className="j-die3d-stage"
      style={{ width: size, height: size, perspective: size * 6 }}
      aria-hidden
    >
      <div
        className={`j-die3d ${rolling ? "j-die3d-tumble" : ""}`}
        style={{
          width: size,
          height: size,
          transform: rolling ? undefined : `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
      >
        {FACES.map((f, i) => (
          <div
            key={f}
            className={`j-die3d-face j-die3d-${f}`}
            style={{
              width: size,
              height: size,
              ["--half" as string]: `${size / 2}px`,
              background: `radial-gradient(circle at 30% 25%, ${skin.edge}33, ${skin.face} 70%)`,
              borderColor: skin.edge,
              color: skin.text,
              boxShadow: `inset 0 0 ${size / 6}px ${skin.glow}`,
              fontSize: size * (String(value).length > 2 ? 0.32 : 0.42),
            }}
          >
            {i === 0 ? value : ((value * (i + 3)) % 20) + 1}
          </div>
        ))}
      </div>
    </div>
  );
}
