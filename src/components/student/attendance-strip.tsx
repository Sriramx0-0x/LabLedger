"use client";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/** One stamp per lab: filled = attended, crossed = missed, dashed = not held yet. */
export function AttendanceStrip({
  scores,
  attendance,
  total,
  live,
  className,
}: {
  scores: { labNumber: number; present: boolean }[];
  attendance: { attended: number; held: number; pct: number };
  total: number;
  live: number | null;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="att-h"
      className={cn("flex flex-col rounded-2xl border-2 border-ink bg-paper-light p-5 shadow-[4px_4px_0_var(--ink)]", className)}
    >
      <div className="flex items-end justify-between">
        <h2 id="att-h" className="font-display text-xl font-semibold">
          Attendance
        </h2>
        <p className={cn("font-display text-3xl font-semibold", attendance.pct < 75 ? "text-redpen" : "text-moss")}>{attendance.pct}%</p>
      </div>
      {attendance.pct < 75 && attendance.held > 0 && <p className="font-hand text-lg text-redpen">below 75%. Talk to your teacher.</p>}
      <ol className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-12 lg:grid-cols-6 lg:gap-3">
        {Array.from({ length: total }, (_, i) => i + 1).map((n, i) => {
          const s = scores.find((x) => x.labNumber === n);
          const state = n === live ? "live" : !s ? "future" : s.present ? "in" : "out";
          return (
            <motion.li
              key={n}
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: state === "in" ? (i % 2 ? 4 : -4) : 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 14, delay: 0.4 + i * 0.035 }}
              className={cn(
                "relative flex aspect-square items-center justify-center rounded-lg border-2 font-mono text-xs font-bold",
                state === "in" && "border-moss bg-moss text-primary-foreground",
                state === "out" && "border-redpen text-redpen",
                state === "future" && "border-dashed border-ink-3/60 text-ink-3",
                state === "live" && "border-pen bg-pen text-primary-foreground motion-safe:animate-pulse",
              )}
              title={`Lab ${n}: ${{ in: "attended", out: "missed", future: "not held yet", live: "happening now" }[state]}`}
            >
              {n}
              {state === "out" && (
                <svg aria-hidden viewBox="0 0 10 10" className="absolute inset-1 text-redpen">
                  <path d="M1 1L9 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              )}
            </motion.li>
          );
        })}
      </ol>
      <ul aria-hidden className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-4 text-xs text-ink-3">
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] bg-moss" /> attended
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] border-2 border-redpen" /> missed
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] border-2 border-dashed border-ink-3/60" /> not held yet
        </li>
      </ul>
      <span className="sr-only">
        Attended {attendance.attended} of {attendance.held} labs held.
      </span>
    </section>
  );
}
