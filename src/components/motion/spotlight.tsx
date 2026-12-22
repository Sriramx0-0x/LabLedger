"use client";
/**
 * Spotlight: while the pointer is over this section (or keyboard focus is inside
 * it), the rest of the page and the background step back so it's the only thing
 * in focus. Styles live in globals.css (html[data-spotlight]).
 *
 * The rule is geometric: "is the pointer inside the section's box right now?"
 *   - Mouse: any real movement inside turns it on (even while the page is still
 *     gliding from a scroll). Moving outside turns it off.
 *   - Scrolling: re-checks where the (still) pointer now is. If the section has
 *     scrolled under it, it turns on; if it has scrolled away, it turns off.
 *   - A mouse click inside does NOT pin it (clicking the chart gives it focus, which
 *     used to keep the page blurred after scrolling away). Only keyboard focus
 *     (Tab, shown as :focus-visible) keeps it lit.
 *   - Touch: tap inside to focus, tap outside or scroll to release.
 *   - Escape, or the mouse leaving the window, releases it.
 */
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function Spotlight({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el) return;
    let lit = false;
    let px = Number.NaN; // last known mouse position (viewport px)
    let py = Number.NaN;
    let touch = false;

    const on = () => {
      if (lit) return;
      lit = true;
      root.dataset.spotlight = "on";
      el.dataset.lit = "";
    };
    const off = () => {
      if (!lit) return;
      lit = false;
      delete root.dataset.spotlight;
      delete el.dataset.lit;
    };
    const inside = () => {
      const r = el.getBoundingClientRect();
      return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
    };
    const keyFocus = () => {
      const a = document.activeElement;
      return !!a && el.contains(a) && a.matches(":focus-visible");
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      touch = false;
      px = e.clientX;
      py = e.clientY;
      if (inside()) {
        if (e.movementX !== 0 || e.movementY !== 0) on();
      } else if (!keyFocus()) off();
    };
    // scroll: the section may have moved under or away from a still mouse (checked once per frame)
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (touch) return lit && !keyFocus() ? off() : undefined;
        if (Number.isNaN(px)) return;
        if (inside()) on();
        else if (!keyFocus()) off();
      });
    };
    const tap = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      touch = true;
      if (el.contains(e.target as Node)) on();
      else off();
    };
    const leaveWindow = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !e.relatedTarget) {
        px = Number.NaN;
        if (!keyFocus()) off();
      }
    };
    const focusIn = () => keyFocus() && on();
    const focusOut = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node) && !inside()) off();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && off();

    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerout", leaveWindow);
    window.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    document.addEventListener("pointerdown", tap);
    document.addEventListener("keydown", esc);
    return () => {
      cancelAnimationFrame(raf);
      off();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", leaveWindow);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
      document.removeEventListener("pointerdown", tap);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  return (
    <section ref={ref} aria-label={label} data-spotlight-target className={cn("relative", className)}>
      {children}
    </section>
  );
}
