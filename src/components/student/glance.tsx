/**
 * The figures beside the hanging ID card: average, against the class,
 * attendance, and the next lab. One list, no animation: the ID card is the
 * moving thing on this screen.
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

export function Glance({ items, className }: { items: GlanceItem[]; className?: string }) {
  return (
    <dl className={cn("grid divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-paper-light", className)}>
      {items.map((it) => (
        <div key={it.key} className="px-4 py-3">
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
