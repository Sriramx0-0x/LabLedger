"use client";
/**
 * The squares backdrop behind every page. Picks the scene from the person's
 * appearance settings and wires the engine to the page:
 *   - resize / scroll      → re-measure the grid and the calm zones under text
 *   - mouse                → the grid lines light up in a circle round the cursor
 *   - "ll:pulse" events    → green halo on check-in, blue wave on a new QR code
 *   - scene                → the student's pick; staff and visitors get the fixed drift
 *   - reduced motion       → still grid, no pulses (the OS setting always wins)
 *   - paused               → frozen (WCAG 2.2.2: moving content must be stoppable)
 */
import { useEffect, useRef } from "react";
import { type Backdrop as BackdropName, PALETTE_COLORS, PULSE_COLORS, PULSE_EVENT, type PulseKind } from "@/lib/appearance";
import { useAppearance } from "../appearance-provider";
import { drift } from "./drift";
import { type Canvases, Engine, type Scene } from "./engine";
import { maze } from "./maze";
import { nightSky } from "./night-sky";
import { sand } from "./sand";

const SCENES: Record<BackdropName, (() => Scene) | null> = {
  NIGHT_SKY: nightSky,
  MAZE: maze,
  SAND: sand,
  STILL: null,
};

const PULSE = { checkin: { color: 3, reach: 18 }, qr: { color: 4, reach: 26 } } as const;

export function Backdrop() {
  const { appearance, resolved, reducedMotion, paused } = useAppearance();
  const refs = useRef<Partial<Canvases>>({});
  const engine = useRef<Engine | null>(null);
  const pulsesOn = useRef(appearance.pulses);
  pulsesOn.current = appearance.pulses && !reducedMotion && !paused;

  // Create once; listen to the page.
  useEffect(() => {
    const c = refs.current;
    if (!(c.lines && c.hot && c.layer && c.live && c.veil)) return;
    const e = new Engine(c as Canvases);
    engine.current = e;
    e.resize(true);

    let queued = false;
    const remeasure = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        e.measureCalm();
      });
    };
    const onResize = () => e.resize();
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      c.hot?.style.setProperty("--mx", `${ev.clientX}px`);
      c.hot?.style.setProperty("--my", `${ev.clientY}px`);
    };
    const onLeave = () => c.hot?.style.setProperty("--mx", "-999px");
    const onPulse = (ev: Event) => {
      if (!pulsesOn.current) return;
      const { rect, kind } = (ev as CustomEvent<{ rect: DOMRect; kind: PulseKind }>).detail;
      const p = PULSE[kind];
      if (p) e.halo(rect, p.reach, p.color, 0.8, 950, 36);
    };
    const onVisible = () => e.kick();

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", remeasure, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener(PULSE_EVENT, onPulse);
    document.addEventListener("visibilitychange", onVisible);
    // content that grows or loads later (data, fonts, route changes) moves the text
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    void document.fonts?.ready.then(remeasure);

    return () => {
      e.destroy();
      engine.current = null;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", remeasure);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener(PULSE_EVENT, onPulse);
      document.removeEventListener("visibilitychange", onVisible);
      ro.disconnect();
    };
  }, []);

  // Colours follow the theme and palette (read after data-theme is set, so CSS tokens are current).
  useEffect(() => {
    engine.current?.setColors(resolved, PALETTE_COLORS[appearance.palette][resolved], PULSE_COLORS[resolved]);
  }, [resolved, appearance.palette]);

  // Students pick their scene; staff and visitors always get the calm drift.
  const sceneKey = appearance.audience === "student" ? appearance.backdrop : "DRIFT";
  useEffect(() => {
    const make = reducedMotion ? null : sceneKey === "DRIFT" ? drift : SCENES[sceneKey];
    engine.current?.setScene(make ? make() : null);
  }, [sceneKey, reducedMotion]);

  useEffect(() => engine.current?.setPaused(paused), [paused]);

  const set = (k: keyof Canvases) => (el: HTMLCanvasElement | null) => {
    if (el) refs.current[k] = el;
  };
  const cls = "absolute inset-x-0 top-0 h-full w-full [image-rendering:pixelated]";
  return (
    <div aria-hidden data-no-snapshot className="backdrop-plane pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* the veil sits over the moving squares but UNDER the grid lines, so the grid stays continuous */}
      <canvas ref={set("layer")} className={cls} />
      <canvas ref={set("live")} className={cls} />
      <canvas ref={set("veil")} className={cls} />
      <canvas ref={set("lines")} className={cls} />
      <canvas ref={set("hot")} className={`${cls} backdrop-hot`} />
    </div>
  );
}
