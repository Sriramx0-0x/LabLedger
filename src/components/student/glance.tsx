/**
 * The student's headline figures: average, against the class, attendance, and
 * the next lab. One strip, no animation: the chart below is the moving thing.
 * "row" lays them side by side (two per row on phones).
 */
import { ArrowDown, ArrowUp } from "@phosphor-icons/react/dist/ssr";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type GlanceItem = {
  key: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** CSS colour for the value. */
  color?: string;
  icon?: "up" | "down";
};

export function Glance({ items, className, layout = "list" }: { items: GlanceItem[]; className?: string; layout?: "list" | "row" }) {
  const row = layout === "row";
  return (
    <dl
      className={cn(
        "grid overflow-hidden rounded-lg border border-rule bg-paper-light",
        row ? "grid-cols-2 gap-px bg-rule lg:grid-cols-4" : "divide-y divide-rule",
        className,
      )}
    >
      {items.map((it) => (
        <div key={it.key} className={cn("px-4 py-3", row && "bg-paper-light sm:px-5 sm:py-4")}>
          <dt className="text-sm text-ink-2">{it.label}</dt>
          <dd className="mt-0.5">
            <span className="flex items-center gap-1.5 text-2xl leading-tight font-bold tabular-nums" style={{ color: it.color }}>
              {it.icon === "up" && <ArrowUp weight="bold" aria-label="above" className="size-5 shrink-0 text-moss" />}
              {it.icon === "down" && <ArrowDown weight="bold" aria-label="below" className="size-5 shrink-0 text-redpen" />}
              {it.value}
            </span>
            {it.note && <span className="mt-0.5 block text-sm leading-snug text-ink-2">{it.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
