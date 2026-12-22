"use client";
/**
 * Right-hand sidebar of the ledger: who needs the teacher's attention, in words.
 *   - Needs help with marks: the hazard rule from src/lib/marks.ts
 *   - Attendance below 75%: one square per lab, green present, red absent
 * Every name opens that student's graph.
 */
import type { LedgerRow } from "@/lib/batch";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { flagsFor, LOW_ATTENDANCE } from "./ledger-flags";

export function AttentionPanels({ rows, maxMark, onOpen }: { rows: LedgerRow[]; maxMark: number; onOpen: (id: string) => void }) {
  const help = rows.filter((r) => flagsFor(r, maxMark).help).sort((a, b) => (a.summary.average ?? 0) - (b.summary.average ?? 0));
  const low = rows
    .filter((r) => flagsFor(r, maxMark).lowAtt)
    .sort((a, b) => a.summary.attendance.pct - b.summary.attendance.pct || (a.summary.average ?? 0) - (b.summary.average ?? 0));
  const threshold = fmt((maxMark * 2) / 5);

  return (
    <aside
      aria-label="Students who need attention"
      className="grid content-start gap-4 sm:grid-cols-2 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:grid-cols-1 lg:overflow-y-auto lg:overscroll-contain"
      data-lenis-prevent
    >
      <Panel
        title={help.length === 1 ? "student needs help with marks" : "students need help with marks"}
        count={help.length}
        tone="var(--tier-poor)"
        rule={`2 of the last 3 labs at ${threshold} or below, or an average of ${threshold} or below.`}
        empty="No one right now."
      >
        {help.map((r) => {
          const last3 = r.summary.scores.filter((s) => s.score != null).slice(-3);
          return (
            <Item
              key={r.id}
              name={r.name}
              why={`Average ${fmt(r.summary.average)}. Last 3 labs: ${last3.map((s) => fmt(s.score)).join(", ")}`}
              onClick={() => onOpen(r.id)}
            >
              {last3.map((s) => (
                <i key={s.labNumber} className="size-[11px]" style={{ background: TIER_COLOR[tierFor(s.score, maxMark)] }} />
              ))}
            </Item>
          );
        })}
      </Panel>

      <Panel
        title={`${low.length === 1 ? "student is" : "students are"} below ${LOW_ATTENDANCE}% attendance`}
        count={low.length}
        tone="var(--ink)"
        rule="One square per lab: green present, red absent."
        empty={`Everyone is at ${LOW_ATTENDANCE}% or above.`}
      >
        {low.map((r) => (
          <Item
            key={r.id}
            name={r.name}
            why={`${r.summary.attendance.pct}%, came to ${r.summary.attendance.attended} of ${r.summary.attendance.held} labs`}
            onClick={() => onOpen(r.id)}
          >
            {r.summary.scores.map((s) => (
              <i key={s.labNumber} className="size-[11px]" style={{ background: s.present ? "var(--tier-great)" : "var(--tier-poor)" }} />
            ))}
          </Item>
        ))}
      </Panel>
    </aside>
  );
}

function Panel({
  title,
  count,
  tone,
  rule,
  empty,
  children,
}: {
  title: string;
  count: number;
  tone: string;
  rule: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-rule bg-paper-light px-4 pt-4 pb-2">
      {/* the count leads the heading in the panel's colour, instead of a separate bubble */}
      <h3 className="text-[1.0625em] font-bold">
        <span className="tabular-nums" style={{ color: count ? tone : undefined }}>
          {count}
        </span>{" "}
        {title}
      </h3>
      <p className="mt-0.5 mb-2 text-[0.8125em] text-ink-3">{rule}</p>
      {count === 0 ? <p className="px-1.5 pt-1 pb-3 text-[0.9375em] text-ink-2">{empty}</p> : <ul>{children}</ul>}
    </section>
  );
}

function Item({ name, why, onClick, children }: { name: string; why: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <li className="border-t border-rule first:border-t-0">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${name}: ${why}. Open marks graph`}
        className="group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg px-1.5 py-3 text-left hover:bg-paper-deep"
      >
        <span className="truncate font-semibold">{name}</span>
        <span aria-hidden className="row-span-2 flex items-center gap-[3px]">
          {children}
        </span>
        <span className="text-[0.875em] text-ink-2">{why}</span>
        <span className="col-span-2 hidden text-[0.8125em] text-pen group-hover:block group-focus-visible:block">Open marks graph</span>
      </button>
    </li>
  );
}
