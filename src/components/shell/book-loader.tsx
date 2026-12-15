"use client";
/**
 * The loader is a book: it opens when loading starts, flips pages while we
 * wait, then closes when loading is done.
 *
 *   phase: closed → opening → flipping → closing → (done)
 */
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export type BookPhase = "closed" | "opening" | "flipping" | "closing";

const EASE = [0.65, 0, 0.35, 1] as const;

export function Book({ phase, size = 1, className }: { phase: BookPhase; size?: number; className?: string }) {
  const open = phase === "opening" || phase === "flipping";
  const W = 92 * size;
  const H = 124 * size;

  return (
    <div className={cn("book-paper relative", className)} style={{ perspective: 1400 * size, width: W * 2, height: H }}>
      <motion.div
        className="absolute left-1/2 top-0"
        style={{ width: W, height: H, transformStyle: "preserve-3d" }}
        initial={false}
        animate={{ x: open ? 0 : -W / 2, rotateX: open ? 18 : 10, rotateZ: open ? 0 : -4 }}
        transition={{ duration: 0.8, ease: EASE }}
      >
        {/* back cover + right page block */}
        <div className="absolute inset-0 rounded-r-md" style={{ background: "var(--pen-blue-deep)", transform: "translateZ(-2px)" }} />
        <div className="ruled absolute inset-y-[4%] left-0 right-[4%] rounded-r-sm bg-paper-light shadow-[inset_6px_0_10px_-6px_rgb(0_0_0/0.25)]" />

        {/* flipping leaves */}
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="absolute inset-y-[4%] left-0 right-[4%] origin-left rounded-r-sm border border-rule bg-paper-light"
            style={{
              transformStyle: "preserve-3d",
              backfaceVisibility: "visible",
              animation: phase === "flipping" ? `page-flip 1.6s ${i * 0.32}s cubic-bezier(.45,.05,.35,1) infinite` : "none",
              transform: "rotateY(0deg)",
              backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 9px, rgb(191 169 127 / .5) 9px 10px)",
            }}
          >
            <span className="absolute left-[12%] top-[14%] h-[3px] w-[48%] rounded bg-ink/60" />
            <span className="absolute left-[12%] top-[22%] h-[2px] w-[64%] rounded bg-ink/25" />
          </div>
        ))}

        {/* front cover: rotates around the spine */}
        <motion.div
          className="absolute inset-0 origin-left"
          style={{ transformStyle: "preserve-3d" }}
          initial={false}
          animate={{ rotateY: open ? -178 : 0 }}
          transition={{ duration: 0.8, ease: EASE, delay: open ? 0.05 : 0.2 }}
        >
          <div
            className="absolute inset-0 flex flex-col justify-between rounded-r-md p-[10%] text-primary-foreground"
            style={{
              backfaceVisibility: "hidden",
              background: "var(--grad-ink)",
              boxShadow: "inset 4px 0 0 rgb(0 0 0 / .25), var(--shadow-sheet)",
            }}
          >
            <span className="font-hand leading-none" style={{ fontSize: 13 * size }}>
              lab
            </span>
            <span className="font-display font-semibold leading-none" style={{ fontSize: 17 * size }}>
              Ledger
            </span>
            <span className="h-px w-2/3 bg-marker/70" />
          </div>
          {/* inside of the cover = the left page once open */}
          <div
            className="ruled absolute inset-0 rounded-l-md bg-paper-light"
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)", boxShadow: "inset -6px 0 10px -6px rgb(0 0 0/.25)" }}
          />
        </motion.div>
      </motion.div>
    </div>
  );
}

export function InlineBookLoader({ label = "Turning pages…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[50vh] flex-col items-center justify-center gap-6">
      <Book phase="flipping" size={0.8} />
      <p className="font-hand text-2xl text-ink-2">{label}</p>
    </div>
  );
}
