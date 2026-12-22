/**
 * Plain-words status for a student, shared by the ledger table, the sidebar
 * panels and the student sheet, so all three always agree.
 */
import type { LedgerRow } from "@/lib/batch";
import { cn } from "@/lib/utils";

/** Same line the student page warns at ("below 75%. Talk to your teacher."). */
export const LOW_ATTENDANCE = 75;

export type Flags = { help: boolean; lowAtt: boolean; top: boolean; check: boolean };

export function flagsFor(r: LedgerRow, maxMark: number): Flags {
  const avg = r.summary.average;
  return {
    help: r.summary.hazard,
    lowAtt: r.summary.attendance.held > 0 && r.summary.attendance.pct < LOW_ATTENDANCE,
    top: r.summary.star || (avg != null && avg >= maxMark * 0.9),
    check: Object.values(r.cells).some((c) => c.reviews.length > 0),
  };
}

const PILL = {
  help: {
    label: "Needs help",
    cls: "bg-[color-mix(in_oklab,var(--tier-poor)_16%,var(--paper-light))] text-redpen",
    dot: "var(--tier-poor)",
  },
  lowAtt: {
    label: "Low attendance",
    cls: "bg-[color-mix(in_oklab,var(--tier-avg)_24%,var(--paper-light))] text-ink",
    dot: "var(--tier-avg)",
  },
  top: { label: "Excellent", cls: "bg-[color-mix(in_oklab,var(--tier-great)_16%,var(--paper-light))] text-moss", dot: "var(--tier-great)" },
  check: { label: "Marks to check", cls: "bg-marker text-[#1c1914]", dot: "#1c1914" }, // yellow stays yellow in dark mode, so the ink is fixed
  ok: { label: "On track", cls: "pl-0 text-ink-2", dot: "var(--ink-3)" },
} as const;

function Pill({ kind }: { kind: keyof typeof PILL }) {
  const p = PILL[kind];
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.8125em] font-medium", p.cls)}
    >
      <i aria-hidden className="size-2 shrink-0" style={{ background: p.dot }} />
      {p.label}
    </span>
  );
}

/**
 * `withOk` (the student sheet): every status, and "On track" when nothing else applies.
 * Without it (the busy ledger table): only what needs the teacher to act, marks to check
 * and needs help. Low attendance is already the red percentage in its own column, and
 * "Excellent" is already the green cells, so repeating them on every row was noise.
 */
export function StatusPills({ flags, withOk = false }: { flags: Flags; withOk?: boolean }) {
  const any = flags.help || flags.lowAtt || flags.check;
  return (
    <>
      {flags.check && <Pill kind="check" />}
      {flags.help && <Pill kind="help" />}
      {withOk && flags.lowAtt && <Pill kind="lowAtt" />}
      {withOk && !flags.help && !flags.lowAtt && flags.top && <Pill kind="top" />}
      {withOk && !any && !flags.top && <Pill kind="ok" />}
    </>
  );
}
