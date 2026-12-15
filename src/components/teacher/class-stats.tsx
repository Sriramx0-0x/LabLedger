import type { LedgerRow } from "@/lib/batch";
import { fmt } from "@/lib/marks";

/**
 * The class in five figures, one row: what a teacher checks before reading the table.
 * Only "need help" is coloured, because it is the one that asks for action.
 */
export function ClassStats({ rows, maxMark }: { rows: LedgerRow[]; maxMark: number }) {
  const avgs = rows.map((r) => r.summary.average).filter((v): v is number => v != null);
  const classAvg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  const att = rows.length ? Math.round(rows.reduce((a, r) => a + r.summary.attendance.pct, 0) / rows.length) : 0;
  const hazards = rows.filter((r) => r.summary.hazard);
  const stars = rows.filter((r) => r.summary.star);
  const slipping = rows.filter((r) => (r.summary.trend ?? 0) <= -0.75);
  const names = (list: LedgerRow[]) =>
    list.length === 0
      ? null
      : list
          .slice(0, 3)
          .map((r) => r.name.split(" ")[0])
          .join(", ") + (list.length > 3 ? ` and ${list.length - 3} more` : "");

  const stats = [
    { label: "Class average", value: fmt(classAvg), unit: `out of ${maxMark}` },
    { label: "Attendance", value: `${att}%` },
    { label: "Need help with marks", value: String(hazards.length), who: names(hazards), alert: hazards.length > 0 },
    { label: `${maxMark} in every lab`, value: String(stars.length), who: names(stars) },
    { label: "Dropped lately", value: String(slipping.length), who: names(slipping) },
  ];

  return (
    <dl className="mb-8 grid grid-cols-2 overflow-hidden rounded-lg border border-rule bg-paper-light sm:grid-cols-3 lg:grid-cols-5">
      {stats.map((s) => (
        <div key={s.label} className="border-rule px-5 py-4 not-last:border-b sm:not-last:border-r lg:border-b-0">
          <dt className="text-sm text-ink-2">{s.label}</dt>
          <dd className="mt-1">
            <span className={`text-3xl font-bold tabular-nums ${s.alert ? "text-redpen" : "text-ink"}`}>{s.value}</span>
            {s.unit && <span className="ml-1.5 text-sm text-ink-3">{s.unit}</span>}
            {s.who && <span className="mt-1 block text-sm leading-snug text-ink-2">{s.who}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
