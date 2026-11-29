"use client";
/** Scroll-linked reveals: children rise in with a stagger as they enter the viewport (GSAP ScrollTrigger). */
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type ReactNode, useRef } from "react";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export function Reveal({
  children,
  className,
  stagger = 0.08,
  y = 36,
  selector = ":scope > *",
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
  y?: number;
  selector?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const items = ref.current?.querySelectorAll(selector);
      if (!items?.length) return;
      gsap.from(items, {
        y,
        opacity: 0,
        rotate: () => gsap.utils.random(-1.5, 1.5),
        duration: 0.9,
        ease: "expo.out",
        stagger,
        scrollTrigger: { trigger: ref.current, start: "top 88%", once: true },
      });
    },
    { scope: ref },
  );
  return (
    <div ref={ref} className={cn(className)}>
      {children}
    </div>
  );
}
