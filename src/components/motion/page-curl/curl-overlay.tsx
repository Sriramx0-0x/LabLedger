"use client";
/**
 * Full-screen overlay for the page turn.
 *
 *  1. Before the browser paints the new page, the old page's snapshot is put
 *     on screen as-is (pixel-identical, so nothing visibly changes).
 *  2. The curl is rendered on the main thread. This is the fallback for
 *     browsers without OffscreenCanvas; normally curl-engine.ts runs the turn
 *     in a worker instead.
 */
import { useLayoutEffect, useRef } from "react";
import { CurlRenderer } from "./curl-renderer";
import type { Snapshot } from "./snapshot";

const DURATION = 1150;
const PAPER: [number, number, number] = [0.98, 0.96, 0.92];
/** Flicked page: moving from the first frame, settling softly (no slow ease-in). */
const ease = (t: number) => 1 - (1 - t) ** 2.6;

export function CurlOverlay({ snap, onDone }: { snap: Snapshot; onDone: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const root = host.current;
    if (!root) return;
    // debug: localStorage.curlSlow = "10" plays the turn 10× slower
    const duration = DURATION * (Number(localStorage.getItem("curlSlow")) || 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      done.current();
    };

    // 1. the flat old page, on screen before first paint
    const cover = snap.canvas;
    Object.assign(cover.style, { position: "absolute", inset: "0", width: "100%", height: "100%", visibility: "visible" });
    root.appendChild(cover);

    // a fresh GL canvas per run (a canvas can only be handed to a worker once)
    const gl = document.createElement("canvas");
    gl.width = Math.round(snap.w * dpr);
    gl.height = Math.round(snap.h * dpr);
    Object.assign(gl.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
    root.appendChild(gl);

    let raf = 0;
    let renderer: CurlRenderer | null = null;

    const mainThread = () => {
      try {
        renderer = new CurlRenderer(gl, snap.canvas, snap.w, snap.h, PAPER);
      } catch {
        finish();
        return;
      }
      renderer.render(0);
      cover.style.visibility = "hidden";
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        renderer?.render(ease(t));
        if (t < 1) raf = requestAnimationFrame(tick);
        else finish();
      };
      raf = requestAnimationFrame(tick);
    };

    mainThread();

    return () => {
      cancelAnimationFrame(raf);
      renderer?.dispose();
      gl.remove();
      cover.remove();
    };
  }, [snap]);

  return <div ref={host} aria-hidden data-no-snapshot className="pointer-events-none fixed inset-0 z-[39]" />;
}
