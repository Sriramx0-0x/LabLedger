"use client";
/**
 * Wraps every page. Pages switch instantly (the page-curl transition was removed
 * on 2026-12-09 at the user's request). Two jobs remain:
 *   - honour the OS "reduce motion" setting for every Framer animation
 *   - mark the page as hydrated (visual tests wait for data-hydrated)
 */
import { MotionConfig, MotionGlobalConfig, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect } from "react";

// Set before any component mounts so first-load animations are skipped too.
if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  MotionGlobalConfig.skipAnimations = true;
}

export function MotionRoot({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();

  useEffect(() => {
    // useReducedMotion() is null until it has checked: never let "unknown" switch animations back on
    if (reduced !== null) MotionGlobalConfig.skipAnimations = reduced;
  }, [reduced]);

  useEffect(() => {
    document.documentElement.dataset.hydrated = "";
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative z-10">{children}</div>
    </MotionConfig>
  );
}
