"use client";
/**
 * Shown while the sandbox compiles and runs a program: a slanted terminal tile
 * (our own drawing, in the site's pen blue) whose ">" prompt draws itself while
 * the "_" caret blinks, and a line of text that steps through what's happening.
 *
 * Animations are CSS keyframes in src/styles/animations.css (transform and opacity
 * only, so they stay smooth even while the page waits on the server); all of them
 * stop under prefers-reduced-motion. Screen readers hear one message, not every step.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useState } from "react";

const STEPS = {
  run: ["Compiling your program", "Running the examples", "Comparing the output"],
  custom: ["Compiling your program", "Running it with your input"],
  submit: ["Compiling your program", "Running the hidden tests", "Working out your mark"],
} as const;

export type LoaderMode = keyof typeof STEPS;

export function TerminalTile({ size = 72 }: { size?: number }) {
  const clip = useId();
  return (
    <div className="relative" style={{ width: size, height: size * 0.95 }} aria-hidden>
      <svg viewBox="0 0 72 68" width={size} height={size * 0.95} className="term-tile block overflow-visible">
        <defs>
          <clipPath id={clip}>
            <path d="M19 6h46a4 4 0 0 1 3.9 4.9l-9.4 40.2A4 4 0 0 1 55.6 54H7a4 4 0 0 1-3.9-4.9l9.4-40.2A4 4 0 0 1 16.4 6z" />
          </clipPath>
        </defs>
        {/* tile */}
        <path
          d="M19 6h46a4 4 0 0 1 3.9 4.9l-9.4 40.2A4 4 0 0 1 55.6 54H7a4 4 0 0 1-3.9-4.9l9.4-40.2A4 4 0 0 1 16.4 6z"
          fill="#2f62a8" /* fixed in every theme: white on it is 5.9:1 */
        />
        {/* a lighter top edge so it reads as a solid object, not a flat shape */}
        <path d="M17 8.5h47" stroke="color-mix(in oklab, white 35%, transparent)" strokeWidth="2" strokeLinecap="round" />
        <g clipPath={`url(#${clip})`}>
          <rect
            className="term-shine"
            x="0"
            y="0"
            width="16"
            height="60"
            fill="color-mix(in oklab, white 22%, transparent)"
            style={{ transformBox: "fill-box" }}
          />
        </g>
        {/* the prompt: > draws in, _ blinks */}
        <path
          className="term-chevron"
          d="M21 19l12 11-16 11"
          fill="none"
          stroke="#ffffff"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect className="term-caret" x="33" y="38" width="15" height="4.5" rx="2.25" fill="#ffffff" />
      </svg>
      {/* soft shadow that breathes with the float */}
      <span className="term-shadow absolute -bottom-2 left-[18%] block h-2 w-[64%] rounded-full bg-ink/60 blur-[3px]" />
    </div>
  );
}

export function TerminalLoader({ mode }: { mode: LoaderMode }) {
  const steps = STEPS[mode];
  const [i, setI] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    setI(0);
    const id = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 1300);
    return () => clearInterval(id);
  }, [steps]);

  return (
    <motion.div
      role="status"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, y: -6 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center gap-5 rounded-lg border border-rule bg-paper-light px-6 py-8"
    >
      <span className="sr-only">{mode === "submit" ? "Checking your submit" : "Running your program"}</span>
      <TerminalTile />
      <div className="relative h-6 w-full overflow-hidden text-center" aria-hidden>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={i}
            initial={reduced ? false : { y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? undefined : { y: -18, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="font-semibold text-ink-2"
          >
            {steps[i]}…
          </motion.p>
        </AnimatePresence>
      </div>
      <ol className="flex gap-1.5" aria-hidden>
        {steps.map((s, n) => (
          <li
            key={s}
            className="h-1.5 rounded-full bg-pen transition-all duration-300"
            style={{ width: n === i ? 22 : 8, opacity: n <= i ? 1 : 0.25 }}
          />
        ))}
      </ol>
    </motion.div>
  );
}
