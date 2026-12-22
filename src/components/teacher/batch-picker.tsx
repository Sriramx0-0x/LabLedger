"use client";
import { Broadcast } from "@phosphor-icons/react";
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
      {sections.map((s) => (
        <div key={s.name} className="overflow-hidden rounded-lg border border-rule bg-paper-light">
          <h3 className="border-b border-rule px-4 py-2.5 text-lg font-bold">Section {s.name}</h3>
          <div className="grid grid-cols-2 divide-x divide-rule">
            {s.batches.map((b) => (
              <Link
                key={b.number}
                href={b.href}
                className="group relative flex min-w-0 flex-col gap-1 p-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-4px]"
                aria-label={`${stream} section ${s.name}, batch ${b.number}: ${b.students} students, ${b.labsHeld} labs held${b.reviews ? `, ${b.reviews} marks to check` : ""}`}
              >
                <span className="text-sm font-semibold text-ink-2 group-hover:text-pen">Batch {b.number}</span>
                {/* wraps "average" under the figure on narrow phones instead of spilling into the next batch */}
                <span className="flex flex-wrap items-baseline gap-x-1 text-2xl font-bold tabular-nums">
                  {/* one square of the batch's score-band colour, like the squares on the grid */}
                  <i
                    aria-hidden
                    className="mr-1 inline-block size-3 self-center rounded-[2px]"
                    style={{ background: TIER_COLOR[tierFor(b.average, maxMark)] }}
                  />
                  {fmt(b.average)}
                  <span className="text-sm font-normal text-ink-3">average</span>
                </span>
                <span className="text-sm text-ink-2">
                  {b.students} students, {b.labsHeld} labs
                </span>
                {b.reviews > 0 && (
                  <span className="mt-1 w-fit rounded-md bg-marker/70 px-2 py-0.5 text-xs font-semibold text-ink">
                    {b.reviews} to check
                  </span>
                )}
                {b.liveLab && (
                  <span className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-md bg-redpen px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                    <Broadcast weight="bold" aria-hidden /> Lab {b.liveLab} is on
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
