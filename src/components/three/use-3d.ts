"use client";
import { useEffect, useState } from "react";

export type Mode3D = "pending" | "3d" | "flat";

let webgl: boolean | null = null;
function hasWebGL() {
  if (webgl == null) {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") ?? c.getContext("webgl");
      webgl = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

/** Very small devices get the CSS versions: they look the same and never stutter. */
function lowEnd() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory != null && nav.deviceMemory < 3) || (navigator.hardwareConcurrency || 4) <= 2;
}

/**
 * Whether to show the WebGL version of a component.
 * "pending" until mounted (server render and first paint), then "3d" or "flat".
 * Reduced motion always means "flat", and follows the setting if it changes.
 */
export function useCan3D(): Mode3D {
  const [mode, setMode] = useState<Mode3D>("pending");
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setMode(!mq.matches && hasWebGL() && !lowEnd() ? "3d" : "flat");
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return mode;
}
