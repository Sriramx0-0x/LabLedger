"use client";
/**
 * The ledger: one row per student, one heat cell per lab.
 * Red → yellow → green by score; ⚠ for consistently ≤ 2/5, ★ for all fives.
 * Sort by USN, name, average, attendance or trend. Click any cell to edit.
 */
import { ArrowDown, ArrowUp, Eye, LockSimple, MagnifyingGlass, Star, TrendDown, TrendUp, Warning } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { LedgerCell, LedgerRow } from "@/lib/batch";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { EntryDialog } from "./entry-dialog";
import { LabDialog, type LabInfo } from "./lab-dialog";
import { type QueueItem, ReviewDialog } from "./review-dialog";

type SortKey = "usn" | "name" | "average" | "attendance" | "trend";
type Filter = "all" | "review" | "hazard" | "star" | "slipping";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Everyone" },
  { key: "hazard", label: "⚠ Need attention" },
  { key: "star", label: "★ All fives" },
  { key: "slipping", label: "↘ Slipping" },
  { key: "review", label: "👁 Needs your check" },
];

export function ClassLedger({
  rows,
  labs,
  maxMark,
  canUnlock = false,
}: {
  rows: LedgerRow[];
  labs: LabInfo[];
  maxMark: number;
  canUnlock?: boolean;
}) {
  const [labOpen, setLabOpen] = useState<LabInfo | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "usn", dir: 1 });
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [reviewing, setReviewing] = useState<QueueItem[] | null>(null);
  const queue = useMemo(() => buildQueue(rows, labs), [rows, labs]);
  const [editing, setEditing] = useState<{ row: LedgerRow; lab: LabInfo; cell?: LedgerCell } | null>(null);

  const view = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (needle && !r.usn.toLowerCase().includes(needle) && !r.name.toLowerCase().includes(needle)) return false;
      if (filter === "hazard") return r.summary.hazard;
      if (filter === "star") return r.summary.star;
      if (filter === "slipping") return (r.summary.trend ?? 0) <= -0.75;
      if (filter === "review") return needsCheck(r);
      return true;
    });
    const val = (r: LedgerRow): string | number => {
      switch (sort.key) {
        case "usn":
          return r.usn;
        case "name":
          return r.name;
        case "average":
          return r.summary.average ?? -1;
        case "attendance":
          return r.summary.attendance.pct;
        case "trend":
          return r.summary.trend ?? 0;
      }
    };
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * sort.dir;
    });
  }, [rows, sort, filter, q]);

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "usn" || key === "name" ? 1 : -1 }));

  return (
    <section aria-label="Class ledger" className="relative">
      <AnimatePresence>
        {queue.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            className="mb-5 flex flex-col gap-3 rounded-2xl border border-ink/15 bg-marker px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <p className="flex items-center gap-3">
              <Eye size={28} weight="duotone" className="shrink-0" />
              <span>
                <span className="block font-display text-xl font-semibold leading-tight">
                  {queue.length} {queue.length === 1 ? "mark needs" : "marks need"} your check
                </span>
                <span className="text-sm text-ink-2">
                  The readers weren&apos;t certain, so these marks aren&apos;t saved until you decide.
                </span>
              </span>
            </p>
            <button
              type="button"
              onClick={() => setReviewing(queue)}
              className="h-11 shrink-0 cursor-pointer rounded-xl border border-ink/15 bg-ink px-5 font-semibold text-paper-light shadow-card transition-transform hover:-translate-y-0.5"
            >
              Review now
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter students" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "relative cursor-pointer rounded-full border border-ink/15 px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 ease-[var(--ease-spring)] hover:-translate-y-0.5",
                filter === f.key ? "bg-ink text-paper-light" : "bg-paper-light",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="relative flex items-center" data-focus-zone>
          <span className="sr-only">Search by USN or name</span>
          <MagnifyingGlass className="pointer-events-none absolute left-3 text-ink-3" weight="bold" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="USN or name"
            className="h-10 w-full rounded-full border border-ink/15 bg-paper-light pl-9 pr-4 text-sm outline-none transition-shadow focus-visible:shadow-card sm:w-64"
          />
        </label>
      </div>

      <div className="overflow-hidden rounded-2xl border border-ink/15 bg-paper-light shadow-card">
        <div className="overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead className="bg-paper-deep">
              <tr className="border-b border-ink/15 text-left">
                <SortHead sort={sort} onToggle={toggle} k="usn" className="sticky left-0 z-10 bg-paper-deep py-2.5 pl-4 pr-2">
                  USN
                </SortHead>
                <SortHead sort={sort} onToggle={toggle} k="name" className="py-2.5 pr-2">
                  Name
                </SortHead>
                {labs.map((l) => (
                  <th key={l.id} scope="col" className="px-1 py-2.5 text-center text-xs font-bold text-ink-2">
                    <button
                      type="button"
                      onClick={() => setLabOpen(l)}
                      aria-label={`Lab ${l.labNumber}${l.locked ? ", marks locked" : ""}: lock options`}
                      className={cn(
                        "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center gap-0.5 rounded-md px-1 hover:bg-ink/10",
                        l.live && "bg-redpen text-primary-foreground hover:bg-redpen",
                      )}
                    >
                      L{l.labNumber}
                      {l.locked && <LockSimple weight="bold" aria-hidden className="size-3" />}
                    </button>
                  </th>
                ))}
                <SortHead sort={sort} onToggle={toggle} k="average" className="px-2 py-2.5 text-center">
                  Avg
                </SortHead>
                <SortHead sort={sort} onToggle={toggle} k="attendance" className="px-2 py-2.5 text-center">
                  Att.
                </SortHead>
                <SortHead sort={sort} onToggle={toggle} k="trend" className="py-2.5 pl-2 pr-4 text-center">
                  Trend
                </SortHead>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
                {view.map((r, i) => {
                  const tier = tierFor(r.summary.average, maxMark);
                  return (
                    <motion.tr
                      key={r.id}
                      layout="position"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 20) * 0.015 }}
                      className="group border-b border-rule last:border-0 hover:bg-accent/40"
                    >
                      <td className="sticky left-0 z-10 bg-paper-light py-2 pl-4 pr-2 group-hover:bg-[color-mix(in_oklab,var(--accent)_40%,var(--paper-light))]">
                        <span className="flex items-center gap-2">
                          <span aria-hidden className="h-7 w-1.5 rounded-full" style={{ background: TIER_COLOR[tier] }} />
                          <span className="font-mono text-[13px] tracking-wide">{r.usn}</span>
                        </span>
                      </td>
                      <td className="py-2 pr-2">
                        <span className="flex items-center gap-1.5 font-medium">
                          <span className={cn(needsCheck(r) && "rounded bg-marker/70 px-1 shadow-[0_0_0_2px_var(--marker)]")}>
                            {r.name}
                          </span>
                          {needsCheck(r) && (
                            <span className="shrink-0 rounded-full border border-ink/15 bg-marker px-1.5 text-[10px] font-bold uppercase tracking-wide">
                              check
                            </span>
                          )}
                          {r.summary.hazard && (
                            <Warning
                              weight="fill"
                              className="shrink-0 text-redpen motion-safe:animate-[wobble_1.8s_ease-in-out_infinite]"
                              aria-label="Consistently scoring 2/5 or below"
                            />
                          )}
                          {r.summary.star && <Star weight="fill" className="shrink-0 text-amber" aria-label="Full marks in every lab" />}
                        </span>
                      </td>
                      {labs.map((l) => {
                        const c = r.cells[l.labNumber];
                        return (
                          <td key={l.id} className="px-1 py-1.5 text-center">
                            <HeatCell
                              cell={c}
                              live={l.live}
                              maxMark={maxMark}
                              onClick={() =>
                                c?.reviews.length
                                  ? setReviewing(c.reviews.map((it) => ({ ...it, name: r.name, usn: r.usn, labNumber: l.labNumber })))
                                  : setEditing({ row: r, lab: l, cell: c })
                              }
                              label={`${r.name}, lab ${l.labNumber}`}
                            />
                          </td>
                        );
                      })}
                      <td className="px-2 py-2 text-center">
                        <span
                          className="inline-flex min-w-12 justify-center rounded-md px-1.5 py-1 font-display text-base font-semibold"
                          style={{ background: `color-mix(in oklab, ${TIER_COLOR[tier]} 30%, transparent)` }}
                        >
                          {fmt(r.summary.average)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-[13px]">
                        <span className={cn(r.summary.attendance.pct < 75 && "font-bold text-redpen")}>{r.summary.attendance.pct}%</span>
                      </td>
                      <td className="py-2 pl-2 pr-4 text-center">
                        <Trend value={r.summary.trend} />
                      </td>
                    </motion.tr>
                  );
                })}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
        {view.length === 0 && <p className="p-10 text-center eyebrow text-ink-3">Nobody matches that. Try another filter.</p>}
      </div>

      <Legend maxMark={maxMark} />

      {reviewing && <ReviewDialog queue={reviewing} maxMark={maxMark} onClose={() => setReviewing(null)} />}
      {labOpen && <LabDialog lab={labOpen} canUnlock={canUnlock} onClose={() => setLabOpen(null)} />}
      {editing && (
        <EntryDialog key={`${editing.row.id}-${editing.lab.id}`} {...editing} maxMark={maxMark} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function SortHead({
  k,
  sort,
  onToggle,
  children,
  className,
}: {
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  onToggle: (k: SortKey) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={className}>
      <button
        type="button"
        onClick={() => onToggle(k)}
        className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-xs font-bold uppercase tracking-wider text-ink-2 hover:bg-paper-deep hover:text-ink"
      >
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp weight="bold" /> : <ArrowDown weight="bold" />)}
      </button>
    </th>
  );
}

function HeatCell({
  cell,
  live,
  maxMark,
  onClick,
  label,
}: {
  cell?: LedgerCell;
  live: boolean;
  maxMark: number;
  onClick: () => void;
  label: string;
}) {
  const absent = !cell?.present;
  if (cell?.reviews.length)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${cell.reviews.length} photo${cell.reviews.length > 1 ? "s" : ""} need your check. Review`}
        className="relative inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-ink/15 bg-marker font-display text-base font-bold transition-transform duration-150 ease-[var(--ease-spring)] hover:z-10 hover:scale-125"
      >
        <span aria-hidden className="absolute -inset-1 rounded-xl border border-marker motion-safe:animate-ping" />?
      </button>
    );
  if (live && absent)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: not scanned in yet. Edit`}
        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-dashed border-pen text-sm text-pen motion-safe:animate-pulse"
      >
        …
      </button>
    );
  const score = cell?.score ?? null;
  const color = TIER_COLOR[tierFor(score, maxMark)];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${absent ? "absent" : `${fmt(score)} out of ${maxMark}`}. Edit`}
      className={cn(
        "inline-flex size-9 cursor-pointer items-center justify-center rounded-md border text-xs font-semibold tabular-nums transition-transform duration-150 ease-[var(--ease-spring)] hover:z-10 hover:scale-125",
        absent ? "border-dashed border-ink/25 text-ink-3" : "border-transparent text-ink",
      )}
      style={absent ? undefined : { background: `color-mix(in oklab, ${color} 62%, var(--paper-light))` }}
    >
      {absent ? "ab" : fmt(score)}
    </button>
  );
}

function Trend({ value }: { value: number | null }) {
  if (value == null) return <span className="text-ink-3">—</span>;
  if (Math.abs(value) < 0.25) return <span className="text-sm text-ink-3">steady</span>;
  const up = value > 0;
  const Icon = up ? TrendUp : TrendDown;
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs font-semibold", up ? "text-moss" : "text-redpen")}>
      <Icon weight="bold" size={16} /> {up ? "+" : ""}
      {value.toFixed(1)}
    </span>
  );
}

function Legend({ maxMark }: { maxMark: number }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-ink-2">
      <span className="flex items-center gap-2">
        0 <span className="h-2.5 w-40 rounded-full border border-ink/15" style={{ background: "var(--grad-performance)" }} /> {maxMark}
      </span>
      <span className="flex items-center gap-1">
        <Warning weight="fill" className="text-redpen" /> 2 of last 3 labs ≤ {(maxMark * 2) / 5}
      </span>
      <span className="flex items-center gap-1">
        <Star weight="fill" className="text-amber" /> full marks every lab
      </span>
      <span className="flex items-center gap-1">
        <span className="inline-flex size-5 items-center justify-center rounded border border-dashed border-ink-3 font-mono text-[9px]">
          ab
        </span>{" "}
        absent
      </span>
    </div>
  );
}

function needsCheck(r: LedgerRow) {
  return Object.values(r.cells).some((c) => c.reviews.length > 0);
}

function buildQueue(rows: LedgerRow[], labs: { labNumber: number }[]): QueueItem[] {
  const out: QueueItem[] = [];
  for (const l of labs)
    for (const r of rows)
      for (const it of r.cells[l.labNumber]?.reviews ?? []) out.push({ ...it, name: r.name, usn: r.usn, labNumber: l.labNumber });
  return out;
}
