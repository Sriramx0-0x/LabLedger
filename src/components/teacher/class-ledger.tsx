"use client";
/**
 * The ledger, written for teachers who don't live in spreadsheets:
 *   - one row per student: name, USN and plain-word status pills under it
 *   - every lab mark on a soft colour band; "Absent" in words, never "ab"
 *   - search, and sort buttons that say what they do
 *   - a sidebar of who needs attention (marks, attendance)
 *   - click a name (or the row) for that student's graph; click a mark to edit it
 *   - "Larger text" for anyone who wants it (remembered on this device)
 */
import { ArrowRight, Eye, LockSimple, MagnifyingGlass, TextAa } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import type { LedgerCell, LedgerRow } from "@/lib/batch";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { AttentionPanels } from "./attention-panels";
import { EntryDialog } from "./entry-dialog";
import { LabDialog, type LabInfo } from "./lab-dialog";
import { flagsFor, StatusPills } from "./ledger-flags";
import { type QueueItem, ReviewDialog } from "./review-dialog";
import { type ClassAvg, StudentSheet } from "./student-sheet";

type Order = "roll" | "marks" | "attendance";
const ORDERS: { key: Order; label: string }[] = [
  { key: "roll", label: "By roll number" },
  { key: "marks", label: "Lowest marks first" },
  { key: "attendance", label: "Lowest attendance first" },
];
const LARGE_KEY = "ll-ledger-large";

export function ClassLedger({
  rows,
  labs,
  maxMark,
  subject,
  canUnlock = false,
}: {
  rows: LedgerRow[];
  labs: LabInfo[];
  maxMark: number;
  subject: string;
  canUnlock?: boolean;
}) {
  const [labOpen, setLabOpen] = useState<LabInfo | null>(null);
  const [order, setOrder] = useState<Order>("roll");
  const [q, setQ] = useState("");
  const [large, setLarge] = useState(false);
  const [reviewing, setReviewing] = useState<QueueItem[] | null>(null);
  const [editing, setEditing] = useState<{ row: LedgerRow; lab: LabInfo; cell?: LedgerCell } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const queue = useMemo(() => buildQueue(rows, labs), [rows, labs]);

  useEffect(() => {
    try {
      setLarge(localStorage.getItem(LARGE_KEY) === "1");
    } catch {
      /* storage blocked: normal size */
    }
  }, []);
  const toggleLarge = () =>
    setLarge((v) => {
      try {
        localStorage.setItem(LARGE_KEY, v ? "0" : "1");
      } catch {
        /* not remembered, still applied */
      }
      return !v;
    });

  // Class average per lab: the mean score of the students who were there.
  const classAvg: ClassAvg = useMemo(
    () =>
      labs.map((l) => {
        const vals = rows.map((r) => r.cells[l.labNumber]).filter((c) => c?.present && c.score != null) as (LedgerCell & {
          score: number;
        })[];
        return { labNumber: l.labNumber, live: l.live, avg: vals.length ? vals.reduce((a, c) => a + c.score, 0) / vals.length : null };
      }),
    [rows, labs],
  );

  const view = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => !needle || r.usn.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle));
    if (order === "marks") return [...list].sort((a, b) => (a.summary.average ?? Infinity) - (b.summary.average ?? Infinity));
    if (order === "attendance")
      return [...list].sort(
        (a, b) => a.summary.attendance.pct - b.summary.attendance.pct || (a.summary.average ?? 0) - (b.summary.average ?? 0),
      );
    return list; // the server already sends them in USN order
  }, [rows, order, q]);

  const openRow = openId ? (rows.find((r) => r.id === openId) ?? null) : null;

  return (
    <section aria-label="Class ledger" className={cn("relative", large ? "text-[19.5px]" : "text-[17px]")}>
      <AnimatePresence>
        {queue.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            className="mb-5 flex flex-col gap-3 rounded-2xl border border-ink/15 bg-marker px-5 py-4 text-[#1c1914] shadow-card sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <p className="flex items-center gap-3">
              <Eye size={28} weight="duotone" className="shrink-0" />
              <span>
                <span className="block font-display text-xl font-semibold leading-tight">
                  {queue.length} {queue.length === 1 ? "mark needs" : "marks need"} your check
                </span>
                <span className="text-sm opacity-80">
                  The readers weren&apos;t certain, so these marks aren&apos;t saved until you decide.
                </span>
              </span>
            </p>
            <button
              type="button"
              onClick={() => setReviewing(queue)}
              className="h-11 shrink-0 cursor-pointer rounded-xl bg-[#1c1914] px-5 font-semibold text-[#fcfbf8] shadow-card transition-transform hover:-translate-y-0.5"
            >
              Review now
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 rounded-2xl border border-ink/12 bg-paper-light p-4 shadow-card sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="font-display text-[1.35em] font-semibold">Marks for every lab</h2>
              <p className="text-[0.875em] text-ink-2">
                Marks out of {maxMark}. Click a name to see that student&apos;s graph, or a mark to change it.
              </p>
            </div>
            <button
              type="button"
              aria-pressed={large}
              onClick={toggleLarge}
              className={cn(
                "inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 self-start rounded-lg border px-3 text-[0.875em] font-medium xl:self-auto",
                large ? "border-pen bg-pen/10 text-ink" : "border-ink/15 text-ink-2 hover:text-ink",
              )}
            >
              <TextAa weight="bold" size={18} /> Larger text
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
            <label className="flex flex-col gap-1 text-[0.875em] font-medium" data-focus-zone>
              Find a student
              <span className="relative flex items-center">
                <MagnifyingGlass className="pointer-events-none absolute left-3 text-ink-3" weight="bold" aria-hidden />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Name or USN"
                  autoComplete="off"
                  className="h-11 w-full rounded-lg border border-ink/20 bg-paper pr-3 pl-9 text-[1em] font-normal outline-none focus-visible:border-pen md:w-64"
                />
              </span>
            </label>
            <div className="flex flex-col gap-1">
              <span id="ledger-order" className="text-[0.875em] font-medium">
                Order
              </span>
              <div role="group" aria-labelledby="ledger-order" className="flex flex-wrap gap-1.5">
                {ORDERS.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    aria-pressed={order === o.key}
                    onClick={() => setOrder(o.key)}
                    className={cn(
                      "h-11 cursor-pointer rounded-lg border px-3.5 text-[0.875em] font-medium transition-colors",
                      order === o.key ? "border-ink bg-ink text-paper-light" : "border-ink/15 bg-paper-light hover:border-ink/40",
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-3 text-[0.875em] text-ink-3" aria-live="polite">
            {q.trim() ? `${view.length} of ${rows.length} students match` : `All ${rows.length} students`}
          </p>

          <div className="mt-2 overflow-x-auto rounded-xl border border-rule" data-lenis-prevent>
            <table className="w-full border-collapse text-[1em]">
              <thead className="bg-paper-deep">
                <tr className="text-left">
                  <th scope="col" className="sticky left-0 z-10 bg-paper-deep py-2.5 pr-3 pl-4 text-[0.875em] font-medium text-ink-2">
                    Student
                  </th>
                  {labs.map((l) => (
                    <th key={l.id} scope="col" className="px-1 py-2 text-center text-[0.875em] font-medium text-ink-2">
                      <button
                        type="button"
                        onClick={() => setLabOpen(l)}
                        aria-label={`Lab ${l.labNumber}${l.live ? ", happening now" : ""}${l.locked ? ", marks locked" : ""}: lock options`}
                        className={cn(
                          "inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 hover:bg-ink/10",
                          l.live && "bg-redpen text-primary-foreground hover:bg-redpen",
                        )}
                      >
                        Lab {l.labNumber}
                        {l.locked && <LockSimple weight="bold" aria-hidden className="size-3.5" />}
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 text-center text-[0.875em] font-medium text-ink-2">
                    Average
                  </th>
                  <th scope="col" className="py-2.5 pr-4 pl-3 text-center text-[0.875em] font-medium text-ink-2">
                    Attendance
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.length === 0 && (
                  <tr>
                    <td colSpan={labs.length + 3} className="px-4 py-8 text-ink-2">
                      No student matches “{q}”.
                      <button
                        type="button"
                        onClick={() => setQ("")}
                        className="ml-2 cursor-pointer rounded-md border border-ink/15 px-2.5 py-1 text-[0.875em] font-medium hover:border-ink/40"
                      >
                        Clear search
                      </button>
                    </td>
                  </tr>
                )}
                {view.map((r) => {
                  const flags = flagsFor(r, maxMark);
                  const att = r.summary.attendance;
                  return (
                    <tr
                      key={r.id}
                      // the whole row opens the graph; marks are their own buttons (edit), so clicks on them don't bubble here
                      onClick={(e) => {
                        if (!(e.target as Element).closest("button")) setOpenId(r.id);
                      }}
                      className="group cursor-pointer border-t border-rule hover:bg-paper-deep/60"
                    >
                      <th
                        scope="row"
                        className="sticky left-0 z-10 min-w-[13.5em] bg-paper-light py-2.5 pr-3 pl-4 text-left font-normal group-hover:bg-[color-mix(in_oklab,var(--paper-deep)_60%,var(--paper-light))]"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenId(r.id)}
                          aria-label={`Open marks graph for ${r.name}`}
                          className="flex cursor-pointer items-center gap-1.5 text-left text-[1em] font-semibold group-hover:text-pen"
                        >
                          {r.name}
                          <ArrowRight
                            weight="bold"
                            aria-hidden
                            className="size-3.5 -translate-x-1 text-pen opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100"
                          />
                        </button>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-[0.8125em] text-ink-3">{r.usn}</span>
                          <StatusPills flags={flags} />
                        </span>
                      </th>
                      {labs.map((l) => {
                        const c = r.cells[l.labNumber];
                        return (
                          <td key={l.id} className="px-[3px] py-[5px] text-center">
                            <MarkCell
                              cell={c}
                              live={l.live}
                              maxMark={maxMark}
                              label={`${r.name}, lab ${l.labNumber}`}
                              onClick={() =>
                                c?.reviews.length
                                  ? setReviewing(c.reviews.map((it) => ({ ...it, name: r.name, usn: r.usn, labNumber: l.labNumber })))
                                  : setEditing({ row: r, lab: l, cell: c })
                              }
                            />
                          </td>
                        );
                      })}
                      <td className="px-3 text-center font-semibold whitespace-nowrap tabular-nums" title={`Average out of ${maxMark}`}>
                        {fmt(r.summary.average)} <small className="text-[0.8125em] font-normal text-ink-3">/ {maxMark}</small>
                      </td>
                      <td
                        className={cn("pr-4 pl-3 text-center whitespace-nowrap tabular-nums", flags.lowAtt && "font-semibold text-redpen")}
                        title={`Came to ${att.attended} of ${att.held} labs`}
                      >
                        {att.held ? `${att.pct}%` : "–"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Legend maxMark={maxMark} />
        </div>

        <AttentionPanels rows={rows} maxMark={maxMark} onOpen={setOpenId} />
      </div>

      <StudentSheet
        row={openRow}
        order={view.length ? view : rows}
        classAvg={classAvg}
        maxMark={maxMark}
        subject={subject}
        onGo={setOpenId}
        onClose={() => setOpenId(null)}
      />
      {reviewing && <ReviewDialog queue={reviewing} maxMark={maxMark} onClose={() => setReviewing(null)} />}
      {labOpen && <LabDialog lab={labOpen} canUnlock={canUnlock} onClose={() => setLabOpen(null)} />}
      {editing && (
        <EntryDialog key={`${editing.row.id}-${editing.lab.id}`} {...editing} maxMark={maxMark} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

const TIER_WORD = { poor: "needs help", low: "below average", avg: "average", good: "good", great: "excellent", none: "" } as const;

function MarkCell({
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
  const base =
    "inline-grid h-[2.5em] min-w-[3.1em] cursor-pointer place-items-center rounded-[7px] px-1.5 tabular-nums transition-[box-shadow] hover:shadow-[0_0_0_2px_var(--pen-blue)]";
  if (cell?.reviews.length)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${cell.reviews.length} photo${cell.reviews.length > 1 ? "s" : ""} need your check. Review`}
        className={cn(base, "relative bg-marker text-[0.8125em] font-semibold text-[#1c1914]")}
      >
        <span aria-hidden className="absolute -inset-0.5 rounded-[9px] border-2 border-marker motion-safe:animate-ping" />
        Check
      </button>
    );
  const absent = !cell?.present;
  if (live && absent)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: not scanned in yet. Edit`}
        className={cn(base, "border border-dashed border-pen text-[0.8125em] text-pen")}
      >
        Not yet
      </button>
    );
  if (absent)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: absent. Edit`}
        className={cn(base, "bg-paper-deep text-[0.8125em] font-semibold text-redpen")}
      >
        Absent
      </button>
    );
  const score = cell?.score ?? null;
  const tier = tierFor(score, maxMark);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${score == null ? "not marked yet" : `${fmt(score)} out of ${maxMark}, ${TIER_WORD[tier]}`}. Edit`}
      title={score == null ? undefined : `${fmt(score)} out of ${maxMark}, ${TIER_WORD[tier]}`}
      className={cn(base, "font-medium")}
      style={{ background: score == null ? "transparent" : `color-mix(in oklab, ${TIER_COLOR[tier]} 26%, var(--paper-light))` }}
    >
      {score == null ? <span className="text-ink-3">–</span> : fmt(score)}
    </button>
  );
}

function Legend({ maxMark }: { maxMark: number }) {
  const bands = [
    ["poor", "Needs help"],
    ["low", "Below average"],
    ["avg", "Average"],
    ["good", "Good"],
    ["great", "Excellent"],
  ] as const;
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[0.875em] text-ink-2">
      {bands.map(([t, word]) => (
        <span key={t} className="flex items-center gap-1.5">
          <i
            aria-hidden
            className="size-3.5 rounded-[3px]"
            style={{ background: `color-mix(in oklab, ${TIER_COLOR[t]} 26%, var(--paper-light))`, outline: `1px solid ${TIER_COLOR[t]}` }}
          />
          {word}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <i aria-hidden className="h-3.5 w-7 rounded-[3px] bg-paper-deep" /> Absent
      </span>
      <span className="text-ink-3">Marks out of {maxMark}</span>
    </div>
  );
}

function buildQueue(rows: LedgerRow[], labs: { labNumber: number }[]): QueueItem[] {
  const out: QueueItem[] = [];
  for (const l of labs)
    for (const r of rows)
      for (const it of r.cells[l.labNumber]?.reviews ?? []) out.push({ ...it, name: r.name, usn: r.usn, labNumber: l.labNumber });
  return out;
}
