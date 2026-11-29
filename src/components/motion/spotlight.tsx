"use client";
/**
 * Spotlight: while the pointer is over (or focus is inside) this section, the
 * rest of the page and the doodle wallpaper blur back so it's the only thing in
 * focus. Mouse: moving over it (not the page scrolling under the pointer).
 * Touch: tap inside to focus, tap outside to release. Scrolling releases it.
 * Styles live in globals.css (html[data-spotlight]).
 */
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function Spotlight({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el) return;
    const on = () => {
      root.dataset.spotlight = "on";
      el.dataset.lit = "";
    };
    const off = () => {
      delete root.dataset.spotlight;
      delete el.dataset.lit;
    };
    // Only a real hand on the mouse lights it up: the page scrolling under a
    // still pointer also fires enter/leave, and must never trigger a full-page blur.
    let lastScroll = 0;
    const scrolling = () => performance.now() - lastScroll < 300;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || scrolling()) return;
      if (e.movementX === 0 && e.movementY === 0) return;
      if (!root.dataset.spotlight) on();
    };
    const leave = (e: PointerEvent) => e.pointerType === "mouse" && !el.contains(document.activeElement) && off();
    const onScroll = () => {
      lastScroll = performance.now();
      if (root.dataset.spotlight && !el.contains(document.activeElement)) off();
    };
    const tap = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      if (el.contains(e.target as Node)) on();
      else off();
    };
    const focusIn = () => on();
    const focusOut = (e: FocusEvent) => !el.contains(e.relatedTarget as Node) && off();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && off();

    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    window.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    document.addEventListener("pointerdown", tap);
    document.addEventListener("keydown", esc);
    return () => {
      off();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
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
