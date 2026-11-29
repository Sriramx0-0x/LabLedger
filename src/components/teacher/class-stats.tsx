"use client";
import { Star, TrendDown, UsersThree, Warning } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import type { LedgerRow } from "@/lib/batch";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";

export function ClassStats({ rows, maxMark }: { rows: LedgerRow[]; maxMark: number }) {
  const avgs = rows.map((r) => r.summary.average).filter((v): v is number => v != null);
  const classAvg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  const att = rows.length ? Math.round(rows.reduce((a, r) => a + r.summary.attendance.pct, 0) / rows.length) : 0;
  const hazards = rows.filter((r) => r.summary.hazard);
  const stars = rows.filter((r) => r.summary.star);
  const slipping = rows.filter((r) => (r.summary.trend ?? 0) <= -0.75);

  const stats = [
    { label: "Class average", value: fmt(classAvg), unit: `/ ${maxMark}`, color: TIER_COLOR[tierFor(classAvg, maxMark)], Icon: UsersThree },
    {
      label: "Attendance",
      value: `${att}`,
      unit: "%",
      color: att >= 85 ? "var(--tier-great)" : att >= 70 ? "var(--tier-avg)" : "var(--tier-poor)",
      Icon: UsersThree,
    },
    { label: "Need attention", value: String(hazards.length), unit: "students", color: "var(--tier-poor)", Icon: Warning, names: hazards },
    { label: "All fives", value: String(stars.length), unit: "students", color: "var(--marker)", Icon: Star, names: stars },
    {
      label: "Slipping lately",
      value: String(slipping.length),
      unit: "students",
      color: "var(--tier-low)",
      Icon: TrendDown,
      names: slipping,
    },
  ];

  return (
    <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-5">
      {stats.map((s, i) => (
        <motion.div
          key={s.label}
          initial={{ opacity: 0, y: 16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 22, delay: 0.25 + i * 0.06 }}
          whileHover={{ y: -4, rotate: i % 2 ? 0.8 : -0.8 }}
          className="group relative overflow-hidden rounded-2xl border-2 border-ink bg-paper-light p-4 shadow-[3px_3px_0_var(--ink)]"
          tabIndex={0}
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: s.color }} />
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
            <s.Icon weight="bold" /> {s.label}
          </p>
          <p className="mt-2 font-display text-4xl font-semibold leading-none">
            {s.value} <span className="font-sans text-sm font-medium text-ink-3">{s.unit}</span>
          </p>
          {s.names && s.names.length > 0 && (
            <p className="mt-2 line-clamp-2 font-hand text-lg leading-tight text-ink-2">
              {s.names
                .slice(0, 3)
                .map((r) => r.name.split(" ")[0])
                .join(", ")}
              {s.names.length > 3 ? ` +${s.names.length - 3}` : ""}
            </p>
          )}
        </motion.div>
      ))}
    </div>
  );
}
