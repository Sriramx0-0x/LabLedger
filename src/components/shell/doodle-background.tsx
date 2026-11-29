"use client";
/**
 * Hand-drawn doodle wallpaper in three depth planes.
 *
 * Each plane drifts along its own closed, irregular loop (seeded harmonics,
 * see loopPath): the icons never rotate, the whole sheet just wanders round a
 * lumpy path and comes back.
 *
 * The motion runs as a Web Animation on `transform` only, so the browser hands
 * it to the compositor: it keeps gliding even while the main thread is busy
 * (page transitions, data loading). Static under prefers-reduced-motion.
 */
import { useEffect, useRef } from "react";
import { loopPath, PLANES } from "@/lib/doodles";

// [plane]: seconds per lap, loop radius (px), opacity
const MOTION = {
  far: { period: 150, radius: 40, opacity: 0.09 },
  mid: { period: 115, radius: 70, opacity: 0.12 },
  near: { period: 85, radius: 105, opacity: 0.15 },
} as const;

const SAMPLES = 160; // keyframes per lap; linear between them reads as a smooth curve

export function DoodleBackground() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Start somewhere different on every visit, then loop forever.
    const phase = Math.random();
    const anims = PLANES.map((p, i) => {
      const el = refs.current[i];
      if (!el) return null;
      const m = MOTION[p.name];
      const path = loopPath(p.seed, m.radius);
      const frames = Array.from({ length: SAMPLES + 1 }, (_, k) => {
        const [x, y] = path(k / SAMPLES);
        return { transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)` };
      });
      const a = el.animate(frames, { duration: m.period * 1000, iterations: Number.POSITIVE_INFINITY, easing: "linear" });
      a.currentTime = phase * m.period * 1000;
      return a;
    });
    return () => {
      for (const a of anims) a?.cancel();
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {PLANES.map((p, i) => {
        const m = MOTION[p.name];
        const pad = m.radius * 2 + 40;
        return (
          <div
            key={p.name}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="doodle-plane absolute"
            style={{
              inset: -pad,
              opacity: m.opacity,
              backgroundImage: `url(/doodles/${p.name}.svg)`,
              backgroundSize: `${p.tile}px ${p.tile}px`,
              backfaceVisibility: "hidden",
            }}
          />
        );
      })}
      {/* warm vignette so the centre page reads as lit */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(90% 70% at 50% 40%, transparent 40%, rgb(150 110 50 / 0.12) 100%)" }}
      />
    </div>
  );
}
