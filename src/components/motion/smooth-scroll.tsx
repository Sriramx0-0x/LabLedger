"use client";
/**
 * Lenis smooth scrolling synced to GSAP's ticker so ScrollTrigger stays in step.
 *
 * Uses Lenis's lerp mode (not duration + easing): every wheel tick just moves the
 * target, and the page keeps gliding toward it with its current speed. In
 * duration mode each tick restarted a fresh easing curve, so reversing the
 * wheel mid-glide snapped the speed: that was the jitter.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useEffect } from "react";

gsap.registerPlugin(ScrollTrigger);

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, touchMultiplier: 1.4, autoRaf: false });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);
  return null;
}
