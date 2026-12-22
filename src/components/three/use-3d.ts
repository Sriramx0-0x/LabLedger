"use client";
import { useEffect, useState } from "react";

export type Mode3D = "pending" | "3d" | "flat";

let webgl: { ok: boolean; software: boolean } | null = null;
export function probeWebGL() {
  if (webgl == null) {
    try {
      const c = document.createElement("canvas");
      const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
      let renderer = "";
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      if (gl && info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "");
      // These names mean "no GPU: the CPU is drawing WebGL". 3D then costs ~100+ ms a frame.
      const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
      webgl = { ok: !!gl, software };
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = { ok: false, software: false };
    }
  }
  return webgl;
}

/** Very small devices get the CSS versions: they look the same and never stutter. */
function lowEnd() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory != null && nav.deviceMemory < 3) || (navigator.hardwareConcurrency || 4) <= 2;
}

/* ───────── demotion: once 3D proved too slow on this device, stay flat for the visit ───────── */
const SLOW_KEY = "ll-3d-slow";
const listeners = new Set<() => void>();
function isSlow() {
  try {
    return sessionStorage.getItem(SLOW_KEY) === "1";
  } catch {
    return false;
  }
}
export function demote3D() {
  try {
    sessionStorage.setItem(SLOW_KEY, "1");
  } catch {
    /* still demoted for this page via listeners */
  }
  for (const f of listeners) f();
}

/**
 * Whether to show the WebGL version of a component.
 * "pending" until mounted (server render and first paint), then "3d" or "flat".
 * Flat when: reduced motion, no WebGL, software WebGL, a very small device, or
 * the frame watchdog has already seen 3D run too slowly here.
 */
export function useCan3D(): Mode3D {
  const [mode, setMode] = useState<Mode3D>("pending");
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const gl = probeWebGL();
      setMode(!mq.matches && gl.ok && !gl.software && !lowEnd() && !isSlow() ? "3d" : "flat");
    };
    sync();
    mq.addEventListener("change", sync);
    listeners.add(sync);
    return () => {
      mq.removeEventListener("change", sync);
      listeners.delete(sync);
    };
  }, []);
  return mode;
}

/**
 * Frame watchdog for a mounted 3D scene: after a warm-up (shader compile, textures),
 * watch the page's frame rate for 2 s while it's on screen. If the median frame
 * takes longer than 40 ms (under ~25 fps), switch every 3D component to flat.
 */
export function useFrameWatchdog(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let start = 0;
    let prev = 0;
    const gaps: number[] = [];
    const WARMUP = 1500;
    const WINDOW = 2000;
    const tick = (t: number) => {
      if (!start) start = t;
      if (document.hidden) {
        prev = 0; // background tabs are throttled: don't count them
      } else if (t - start > WARMUP) {
        if (prev) gaps.push(t - prev);
        prev = t;
        if (t - start > WARMUP + WINDOW) {
          gaps.sort((a, b) => a - b);
          if ((gaps[gaps.length >> 1] ?? 0) > 40) demote3D();
          return; // checked once per mount
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}
