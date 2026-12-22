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
import { useEffect, useState } from "react";
import { TerminalTile } from "@/components/shell/terminal-tile";

const STEPS = {
  run: ["Compiling your program", "Running the examples", "Comparing the output"],
  custom: ["Compiling your program", "Running it with your input"],
  submit: ["Compiling your program", "Running the hidden tests", "Working out your mark"],
} as const;

export type LoaderMode = keyof typeof STEPS;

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
