import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A sheet of paper with one faint sheet beneath: the base surface of every panel. */
export function Sheet({ className, children, stack = true, ...props }: ComponentProps<"section"> & { stack?: boolean }) {
  return (
    <section className={cn("relative", className)} {...props}>
      {stack && (
        <>
          <div aria-hidden className="absolute inset-x-3 -bottom-2 top-2 rounded-[20px] border border-ink/10 bg-paper-deep/70" />
        </>
      )}
      <div className="relative rounded-[20px] border border-ink/12 bg-paper-light shadow-card">{children}</div>
    </section>
  );
}

/** Small tile used for choices, stats and list items; pops on hover/focus. */
export function Tile({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative rounded-xl border border-ink/12 bg-paper-light shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-[var(--ease-out)]",
        className,
      )}
      {...props}
    />
  );
}
