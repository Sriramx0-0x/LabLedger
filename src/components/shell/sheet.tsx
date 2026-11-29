import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A sheet of paper laid on a small stack: the base surface of every panel. */
export function Sheet({ className, children, stack = true, ...props }: ComponentProps<"section"> & { stack?: boolean }) {
  return (
    <section className={cn("relative", className)} {...props}>
      {stack && (
        <>
          <div
            aria-hidden
            className="absolute inset-0 translate-x-1.5 translate-y-2 rotate-[0.8deg] rounded-[22px] border-2 border-ink/70 bg-paper-deep"
          />
          <div
            aria-hidden
            className="absolute inset-0 -translate-x-1 translate-y-1 -rotate-[0.6deg] rounded-[22px] border-2 border-ink/80 bg-paper"
          />
        </>
      )}
      <div className="relative rounded-[22px] border-2 border-ink bg-paper-light shadow-[var(--shadow-sheet)]">{children}</div>
    </section>
  );
}

/** Small tile used for choices, stats and list items; pops on hover/focus. */
export function Tile({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative rounded-2xl border-2 border-ink bg-paper-light shadow-[3px_3px_0_var(--ink)] transition-[transform,box-shadow] duration-200 ease-[var(--ease-spring)]",
        className,
      )}
      {...props}
    />
  );
}
