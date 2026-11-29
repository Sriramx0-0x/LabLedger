"use client";
import { ArrowUpRight, Broadcast } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import Link from "next/link";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";

type BatchInfo = {
  number: number;
  href: string;
  students: number;
  labsHeld: number;
  average: number | null;
  liveLab: number | null;
  reviews: number;
};

export function BatchPicker({
  stream,
  sections,
  maxMark,
}: {
  stream: string;
  sections: { name: string; batches: BatchInfo[] }[];
  maxMark: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
      {sections.map((s, i) => (
        <motion.div
          key={s.name}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.15 + i * 0.04 }}
          className="overflow-hidden rounded-2xl border-2 border-ink bg-paper-light shadow-[4px_4px_0_var(--ink)]"
        >
          <div className="flex items-end justify-between border-b-2 border-ink px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-ink-3">Section</span>
            <span className="font-display text-4xl font-semibold leading-none">{s.name}</span>
          </div>
          <div className="grid grid-cols-2 divide-x-2 divide-ink">
            {s.batches.map((b) => (
              <Link
                key={b.number}
                href={b.href}
                className="group relative flex flex-col gap-1 p-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-4px]"
                aria-label={`${stream} section ${s.name}, batch ${b.number}: ${b.students} students, ${b.labsHeld} labs held${b.reviews ? `, ${b.reviews} marks to check` : ""}`}
              >
                <span className="flex items-center justify-between text-xs font-semibold text-ink-2">
                  Batch {b.number}
                  <ArrowUpRight weight="bold" className="opacity-0 transition-all group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </span>
                <span className="font-display text-2xl font-semibold">{fmt(b.average)}</span>
                <span className="text-[11px] text-ink-3">
                  {b.students} students · {b.labsHeld} labs
                </span>
                {b.reviews > 0 && (
                  <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full border border-ink bg-marker px-2 py-0.5 text-[10px] font-bold uppercase">
                    👁 {b.reviews} to check
                  </span>
                )}
                {b.liveLab && (
                  <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-redpen px-2 py-0.5 text-[10px] font-bold uppercase text-primary-foreground">
                    <Broadcast weight="bold" className="animate-pulse" /> Lab {b.liveLab} live
                  </span>
                )}
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-1.5 origin-left transition-transform duration-500 group-hover:scale-y-150"
                  style={{ background: TIER_COLOR[tierFor(b.average, maxMark)] }}
                />
              </Link>
            ))}
          </div>
        </motion.div>
      ))}
    </div>
  );
}
