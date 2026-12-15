"use client";
/**
 * One student's marks, in a sheet that slides in from the left:
 * the same "X vs class average" graph students see on their own page, a
 * lab-by-lab table in words, and Previous / Next to walk the list in the
 * ledger's current order. Esc closes it and focus goes back to the name.
 */
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ArrowLeft, ArrowRight, X } from "@phosphor-icons/react";
import { useRef } from "react";
import { ProgressChart } from "@/components/student/progress-chart";
import { Button } from "@/components/ui/button";
import type { LedgerRow } from "@/lib/batch";
import { fmt } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { flagsFor, StatusPills } from "./ledger-flags";

export type ClassAvg = { labNumber: number; avg: number | null; live: boolean }[];

export function StudentSheet({
  row: openRow,
  order,
  classAvg,
  maxMark,
  subject,
  onGo,
  onClose,
}: {
  row: LedgerRow | null;
  order: LedgerRow[];
  classAvg: ClassAvg;
  maxMark: number;
  subject: string;
  onGo: (id: string) => void;
  onClose: () => void;
}) {
  // keep showing the last student while the sheet slides out
  const last = useRef(openRow);
  if (openRow) last.current = openRow;
  const row = openRow ?? last.current;
  const pos = row ? order.findIndex((r) => r.id === row.id) : -1;
  const step = (k: number) => {
    if (!order.length) return;
    const p = pos < 0 ? 0 : (pos + k + order.length) % order.length;
    const next = order[p];
    if (next) onGo(next.id);
  };
  const att = row?.summary.attendance;

  return (
    <DialogPrimitive.Root open={!!openRow} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px] duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-[min(680px,100vw)] flex-col border-r border-ink/12 bg-paper-light text-[17px] text-ink shadow-[24px_0_60px_-30px_rgb(var(--shadow-rgb)/0.5)] outline-none duration-300 ease-[var(--ease-out)] data-open:animate-in data-open:slide-in-from-left-10 data-open:fade-in-0 data-closed:animate-out data-closed:slide-out-to-left-10 data-closed:fade-out-0">
          {row && att && (
            <>
              <header className="flex items-start justify-between gap-3 border-b border-rule px-6 pt-5 pb-4">
                <div className="min-w-0">
                  <DialogPrimitive.Title className="font-display text-[clamp(1.5rem,3vw,1.9rem)] font-semibold tracking-tight">
                    {row.name}
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-1 text-[0.9375em] text-ink-2">
                    <span className="font-mono">{row.usn}</span>. Came to {att.attended} of {att.held} labs ({att.pct}%).
                  </DialogPrimitive.Description>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StatusPills flags={flagsFor(row, maxMark)} withOk />
                  </div>
                </div>
                <DialogPrimitive.Close render={<Button variant="outline" className="h-11 shrink-0 px-4" />}>
                  <X weight="bold" /> Close
                </DialogPrimitive.Close>
              </header>

              <div className="flex-1 overflow-y-auto overscroll-contain px-6 pt-5 pb-2" data-lenis-prevent>
                <ProgressChart
                  key={row.id}
                  embedded
                  who={row.name}
                  subject={subject}
                  mine={row.summary.scores}
                  classAvg={classAvg}
                  maxMark={maxMark}
                  yourAverage={row.summary.average}
                />

                <h3 className="mt-8 mb-2 text-[1.0625em] font-semibold">Lab by lab</h3>
                <table className="mb-4 w-full text-[1em] tabular-nums">
                  <thead>
                    <tr className="border-b border-rule text-[0.875em] text-ink-2">
                      <th scope="col" className="py-2.5 pr-2 text-left font-medium">
                        Lab
                      </th>
                      <th scope="col" className="px-2 py-2.5 text-right font-medium">
                        Mark
                      </th>
                      <th scope="col" className="px-2 py-2.5 text-right font-medium">
                        Class average
                      </th>
                      <th scope="col" className="py-2.5 pl-2 text-right font-medium">
                        Difference
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {classAvg.map((c) => {
                      const s = row.summary.scores.find((x) => x.labNumber === c.labNumber);
                      const v = s?.present ? s.score : null;
                      const d = v != null && c.avg != null ? v - c.avg : null;
                      return (
                        <tr key={c.labNumber} className="border-b border-rule">
                          <th scope="row" className="py-2.5 pr-2 text-left font-normal">
                            Lab {c.labNumber}
                          </th>
                          <td className="px-2 py-2.5 text-right">
                            {c.live && !s?.present ? (
                              <span className="text-pen">Happening now</span>
                            ) : !s?.present ? (
                              <span className="font-semibold text-redpen">Absent</span>
                            ) : v == null ? (
                              <span className="text-ink-3">Not marked yet</span>
                            ) : (
                              `${fmt(v)} / ${maxMark}`
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-right">{fmt(c.avg)}</td>
                          <td className={cn("py-2.5 pl-2 text-right", d == null ? "text-ink-3" : d >= 0 ? "text-moss" : "text-redpen")}>
                            {d == null ? "–" : `${d >= 0 ? "+" : "−"}${fmt(Math.abs(d))}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="flex items-center justify-between gap-2.5 border-t border-rule px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
                <Button variant="outline" className="h-11 px-4" onClick={() => step(-1)} disabled={order.length < 2}>
                  <ArrowLeft weight="bold" /> Previous student
                </Button>
                <span className="text-center text-[0.875em] text-ink-3" aria-live="polite">
                  {pos >= 0 ? `${pos + 1} of ${order.length}` : ""}
                </span>
                <Button variant="outline" className="h-11 px-4" onClick={() => step(1)} disabled={order.length < 2}>
                  Next student <ArrowRight weight="bold" />
                </Button>
              </footer>
            </>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
