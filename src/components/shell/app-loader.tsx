"use client";
/** First-load overlay: book opens, flips while fonts/assets load, then closes and lifts away. */
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Book, type BookPhase } from "./book-loader";

const MIN_FLIP_MS = 1100;

/** Runs before paint: skip the loader if the book already opened this tab session, and on sign-in, which is a desk with its own entrance. */
export const loaderSeenScript = `try{if(location.pathname==="/login"||sessionStorage.getItem("ll-opened"))document.documentElement.setAttribute("data-ledger-opened","")}catch(e){}`;

export function AppLoader() {
  const [phase, setPhase] = useState<BookPhase>("closed");
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = document.documentElement.hasAttribute("data-ledger-opened");
    if (reduced || seen) {
      setVisible(false);
      return;
    }
    let cancelled = false;
    const t0 = performance.now();
    setPhase("opening");
    const flip = setTimeout(() => setPhase("flipping"), 750);

    const loaded = new Promise<void>((res) => {
      if (document.readyState === "complete") res();
      else window.addEventListener("load", () => res(), { once: true });
    });
    Promise.all([loaded, document.fonts.ready]).then(() => {
      const wait = Math.max(0, 750 + MIN_FLIP_MS - (performance.now() - t0));
      setTimeout(() => {
        if (cancelled) return;
        setPhase("closing");
        try {
          sessionStorage.setItem("ll-opened", "1");
        } catch {}
        setTimeout(() => !cancelled && setVisible(false), 1250);
      }, wait);
    });
    return () => {
      cancelled = true;
      clearTimeout(flip);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="loader"
          role="status"
          aria-label="Loading LabLedger"
          className="app-loader fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 leather"
          exit={{ opacity: 0, scale: 1.04, filter: "blur(6px)" }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <motion.div exit={{ y: -30, scale: 0.85 }} transition={{ duration: 0.5 }}>
            <Book phase={phase} size={1.25} />
          </motion.div>
          <motion.p
            key={phase === "closing" ? "done" : "wait"}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm font-semibold text-ink-2"
          >
            {phase === "closing" ? "All set." : "Opening the ledger…"}
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
