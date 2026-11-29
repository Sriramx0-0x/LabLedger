import { type EntryLike, fmt, labScore, MARK_FIELDS, MARK_LABELS, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";

export function LabTable({ rows, maxMark }: { rows: (EntryLike & { live: boolean })[]; maxMark: number }) {
  return (
    <section aria-labelledby="labs-h">
      <div className="mb-4 flex items-baseline gap-3">
        <h2 id="labs-h" className="font-display text-3xl font-semibold">
          Lab by lab
        </h2>
        <span className="h-px flex-1 bg-rule" />
        <span className="font-hand text-xl text-ink-3">every mark, out of {maxMark}</span>
      </div>
      <div className="overflow-hidden rounded-2xl border-2 border-ink bg-paper-light shadow-[5px_5px_0_var(--ink)]">
        <div className="overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-paper-deep">
              <tr className="border-b-2 border-ink text-left text-xs font-bold uppercase tracking-wider text-ink-2">
                <th scope="col" className="py-3 pl-5">
                  Lab
                </th>
                <th scope="col">Status</th>
                {MARK_FIELDS.map((f) => (
                  <th key={f} scope="col" className="text-center">
                    {MARK_LABELS[f].short}
                  </th>
                ))}
                <th scope="col" className="pr-5 text-center">
                  Score
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-10 text-center font-hand text-2xl text-ink-3">
                    No labs yet. Scan the QR in your first lab.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const score = r.present ? labScore(r) : null;
                const color = TIER_COLOR[tierFor(score, maxMark)];
                return (
                  <tr key={r.labNumber} className="border-b border-rule last:border-0">
                    <td className="py-3 pl-5 font-display text-lg font-semibold">Lab {r.labNumber}</td>
                    <td>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-semibold",
                          r.live ? "bg-pen text-primary-foreground" : r.present ? "bg-moss/15 text-moss" : "bg-redpen/10 text-redpen",
                        )}
                      >
                        {r.live ? (r.present ? "in progress" : "live now") : r.present ? "present" : "absent"}
                      </span>
                    </td>
                    {MARK_FIELDS.map((f) => (
                      <td key={f} className="text-center font-mono">
                        {r.present ? fmt(r[f]) : "—"}
                      </td>
                    ))}
                    <td className="pr-5 text-center">
                      <span
                        className="inline-flex min-w-12 justify-center rounded-md px-2 py-1 font-display font-semibold"
                        style={{ background: `color-mix(in oklab, ${color} 35%, transparent)` }}
                      >
                        {fmt(score)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
