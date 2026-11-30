"use client";
/**
 * The at-a-glance cards beside the hanging ID card: index cards laid on the
 * page with a slight hand-placed tilt, dealt in one after another.
 */
import { ArrowDown, ArrowUp, CalendarCheck, Flask, Minus } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type GlanceItem = {
  key: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** CSS colour for the value. */
  color?: string;
  icon?: "up" | "down" | "level" | "lab" | "live";
};

const TILT = [-1.2, 0.9, -0.6, 1.1];

export function Glance({ items, className }: { items: GlanceItem[]; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <ul className={cn("grid gap-3", className)} aria-label="At a glance">
      {items.map((it, i) => (
        <motion.li
          key={it.key}
          initial={reduced ? false : { opacity: 0, x: 28, rotate: TILT[i % 4]! * 4 }}
          animate={{ opacity: 1, x: 0, rotate: TILT[i % 4] }}
          transition={{ type: "spring", stiffness: 170, damping: 18, delay: 0.55 + i * 0.09 }}
          whileHover={reduced ? undefined : { rotate: 0, y: -3 }}
          className="rounded-2xl border-2 border-ink bg-paper-light px-4 py-3 shadow-[3px_3px_0_var(--ink)]"
        >
          <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-ink-3">{it.label}</p>
          <p className="mt-1 flex items-center gap-1.5 font-display text-[1.7rem] font-semibold leading-none" style={{ color: it.color }}>
            {it.icon && <Icon kind={it.icon} />}
            {it.value}
          </p>
          {it.note && <p className="mt-1.5 text-xs leading-snug text-ink-2">{it.note}</p>}
        </motion.li>
      ))}
    </ul>
  );
}

function Icon({ kind }: { kind: NonNullable<GlanceItem["icon"]> }) {
  const c = "size-5 shrink-0";
  if (kind === "up") return <ArrowUp weight="bold" className={cn(c, "text-moss")} />;
  if (kind === "down") return <ArrowDown weight="bold" className={cn(c, "text-redpen")} />;
  if (kind === "level") return <Minus weight="bold" className={c} />;
  if (kind === "live") return <Flask weight="fill" className={cn(c, "text-pen motion-safe:animate-pulse")} />;
  return <CalendarCheck weight="duotone" className={cn(c, "text-pen")} />;
}
