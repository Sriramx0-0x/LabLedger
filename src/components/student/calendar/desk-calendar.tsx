"use client";
/**
 * Desk tent calendar.
 *
 *   closed  ─ lying flat on the desk, the two boards folded together
 *   opening ─ lifts up and unfolds into an A-shape (triangle seen from the side)
 *   months  ─ each page flips over the spiral binding: forward = up and over to
 *             the back, backward = down from the back onto the front
 *   closing ─ folds flat and lies back down
 *
 * The tent itself comes in two builds with the same choreography: a WebGL one
 * (tent-3d.tsx: real paper, double-sided, turn it round to see the back, 3D pins)
 * and the CSS one below, used with reduced motion or without WebGL.
 * Everything around the tent (backdrop, controls, day panel) is shared.
 */
import { ArrowLeft, ArrowRight, ArrowsClockwise, CalendarBlank, X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useAnimate, useReducedMotion } from "framer-motion";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCan3D } from "@/components/three/use-3d";
import type { CalendarData, CalendarNote } from "@/lib/calendar";
import { addMonths, isoWeekday, MONTHS, monthOf, parse } from "./dates";
import { DayPanel } from "./day-panel";
import { type DayInfo, MonthPage, type Planned } from "./month-page";
import { Binding, Holes, tentSize } from "./sheet";

const LEAN = 22; // degrees each board leans from vertical
const FLIP = 180 + LEAN * 2; // a page travelling from the front board, over the top, onto the back board
const EASE = [0.45, 0.05, 0.25, 1] as const;

/** What every tent build gets from the calendar. */
export type TentProps = {
  month: string;
  dir: number;
  today: string;
  dayInfo: (key: string) => DayInfo;
  selected: string | null;
  onSelect: (key: string) => void;
  compact: boolean;
  closing: boolean;
  /** 3D only: bumps each time the reader asks to turn the calendar round. */
  turns: number;
  onFacing?: (back: boolean) => void;
  onOpened: () => void;
  onFolded: () => void;
  onClosed: () => void;
};

const Tent3D = dynamic(() => import("./tent-3d").then((m) => m.Tent3D), { ssr: false, loading: () => <TentReserve /> });

export function DeskCalendar({
  data,
  notes,
  setNotes,
  onClose,
}: {
  data: CalendarData;
  notes: CalendarNote[];
  setNotes: (fn: (n: CalendarNote[]) => CalendarNote[]) => void;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const mode = useCan3D();
  const [scope, animate] = useAnimate();
  const [month, setMonth] = useState(monthOf(data.today));
  const [dir, setDir] = useState(1);
  const [selected, setSelected] = useState<string | null>(data.today);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 640px)").matches);
  const [closing, setClosing] = useState(false);
  const [turns, setTurns] = useState(0);
  const [back, setBack] = useState(false);
  const busy = useRef(false);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  /* ---------------- open / close: backdrop + chrome here, the tent does its own part ---------------- */
  useEffect(() => {
    animate(".backdrop", { opacity: [0, 1] }, { duration: reduced ? 0 : 0.35 });
    closeBtn.current?.focus();
  }, [animate, reduced]);

  const opened = useCallback(() => {
    animate(".chrome", { opacity: [0, 1], y: [10, 0] }, { duration: reduced ? 0 : 0.3 });
  }, [animate, reduced]);

  const folded = useCallback(() => {
    animate(".backdrop", { opacity: 0 }, { duration: 0.45 });
  }, [animate]);

  const close = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    if (reduced) return onClose();
    animate(".chrome", { opacity: 0 }, { duration: 0.15 });
    setClosing(true);
  }, [animate, onClose, reduced]);

  const go = useCallback((n: number) => {
    setDir(n);
    setMonth((m) => addMonths(m, n));
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if ((e.target as HTMLElement).closest("textarea, input")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close, go]);

  /* ---------------- data per day ---------------- */
  const byDate = useMemo(() => {
    const labs = new Map<string, CalendarData["labs"]>();
    for (const l of data.labs) labs.set(l.date, [...(labs.get(l.date) ?? []), l]);
    return labs;
  }, [data.labs]);

  const notesByDate = useMemo(() => {
    const m = new Map<string, CalendarNote[]>();
    for (const n of notes) m.set(n.date, [...(m.get(n.date) ?? []), n]);
    return m;
  }, [notes]);

  /** Planned labs: future dates on the batch's weekly slot, numbered on from the last held lab. */
  const planned = useCallback(
    (key: string): Planned[] => {
      if (key <= data.today || byDate.has(key)) return [];
      return data.slots.flatMap((s) => {
        if (isoWeekday(key) !== s.weekday) return [];
        // first slot day strictly after today, then one lab per week after that
        const ahead = (s.weekday - isoWeekday(data.today) + 7) % 7 || 7;
        const first = parse(data.today).getTime() + ahead * 86_400_000;
        const labNumber = s.nextLab + Math.round((parse(key).getTime() - first) / (7 * 86_400_000));
        return labNumber > s.labCount ? [] : [{ labNumber, subject: s.subject, start: s.start, end: s.end, room: s.room }];
      });
    },
    [byDate, data.slots, data.today],
  );

  const dayInfo = useCallback(
    (key: string): DayInfo => ({ labs: byDate.get(key) ?? [], planned: planned(key), notes: notesByDate.get(key) ?? [] }),
    [byDate, notesByDate, planned],
  );

  const [, m] = month.split("-").map(Number);
  const tent: TentProps = {
    month,
    dir,
    today: data.today,
    dayInfo,
    selected,
    onSelect: setSelected,
    compact,
    closing,
    turns,
    onFacing: setBack,
    onOpened: opened,
    onFolded: folded,
    onClosed: onClose,
  };

  return createPortal(
    <div
      ref={scope}
      role="dialog"
      aria-modal
      aria-label="Your lab calendar"
      data-open
      className="fixed inset-0 z-[80] overflow-y-auto overflow-x-hidden"
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: click-outside is a mouse shortcut; Esc and the close button cover keyboard */}
      <div className="backdrop fixed inset-0 bg-[rgb(42_30_14/0.28)] backdrop-blur-[6px]" style={{ opacity: 0 }} onClick={close} />

      <div className="relative flex min-h-full flex-col items-center justify-center gap-8 px-3 py-16 lg:flex-row lg:items-center lg:gap-12">
        {/* ---------- the tent ---------- */}
        <div className="flex flex-col items-center">
          {mode === "3d" ? <Tent3D {...tent} /> : mode === "flat" ? <FlatTent {...tent} /> : <TentReserve />}

          {/* controls */}
          <div className="chrome mt-16 flex items-center gap-3" style={{ opacity: 0 }}>
            <button type="button" onClick={() => go(-1)} className={CONTROL}>
              <ArrowLeft weight="bold" /> {MONTHS[((m ?? 1) + 10) % 12]?.slice(0, 3)}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = monthOf(data.today);
                if (target !== month) {
                  setDir(target > month ? 1 : -1);
                  setMonth(target);
                }
                setSelected(data.today);
              }}
              className={`${CONTROL} bg-marker`}
            >
              <CalendarBlank weight="bold" /> Today
            </button>
            <button type="button" onClick={() => go(1)} className={CONTROL}>
              {MONTHS[(m ?? 1) % 12]?.slice(0, 3)} <ArrowRight weight="bold" />
            </button>
            {mode === "3d" && (
              <button
                type="button"
                onClick={() => setTurns((t) => t + 1)}
                aria-pressed={back}
                aria-label={back ? "Turn the calendar to the front" : "Turn the calendar round to see the back"}
                title={back ? "Turn to the front" : "Turn round"}
                className={`${CONTROL} px-3`}
              >
                <ArrowsClockwise weight="bold" />
              </button>
            )}
          </div>
        </div>

        {/* ---------- the selected day ---------- */}
        <div className="chrome w-full max-w-sm" style={{ opacity: 0 }}>
          <DayPanel
            date={selected}
            info={selected ? dayInfo(selected) : null}
            onAdded={(n) => setNotes((all) => [...all, n])}
            onDeleted={(id) => setNotes((all) => all.filter((x) => x.id !== id))}
          />
        </div>
      </div>

      <button
        ref={closeBtn}
        type="button"
        onClick={close}
        aria-label="Close calendar"
        className="chrome fixed right-4 top-4 z-10 flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-paper-light shadow-[3px_3px_0_var(--ink)] sm:right-8 sm:top-6"
        style={{ opacity: 0 }}
      >
        <X weight="bold" size={20} />
      </button>
    </div>,
    document.body,
  );
}

const CONTROL =
  "flex h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-paper-light px-4 text-sm font-semibold shadow-[3px_3px_0_var(--ink)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none";

/** Holds the tent's place while the right build loads. */
export function TentReserve() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => setSize(tentSize(window.matchMedia("(max-width: 640px)").matches)), []);
  return <div aria-hidden style={size ? { width: size.w, height: size.h } : { width: "min(640px, 90vw)", aspectRatio: "1 / 0.8" }} />;
}

/* =================================================================== CSS tent */

function FlatTent({ month, dir, today, dayInfo, selected, onSelect, compact, closing, onOpened, onFolded, onClosed }: TentProps) {
  const reduced = useReducedMotion();
  const [scope, animate] = useAnimate();

  useEffect(() => {
    // how far it stays turned once facing the reader (less on narrow screens)
    const face = window.matchMedia("(max-width: 640px)").matches ? -4 : -10;
    const run = async () => {
      if (reduced) {
        animate(".tent", { opacity: 1, rotateX: -4, rotateY: face, y: 0, scale: 1 }, { duration: 0 });
        animate(".board-front", { rotateX: LEAN }, { duration: 0 });
        animate(".board-back", { rotateX: -LEAN }, { duration: 0 });
        onOpened();
        return;
      }
      // 1. lift off the desk, turned side-on so the fold is visible
      await animate(
        ".tent",
        { opacity: [0, 1], rotateX: [74, -4], rotateY: [-62, -52], y: [180, 0], scale: [0.78, 0.94] },
        { duration: 0.7, ease: EASE },
      );
      // 2. unfold into the A-frame (the triangle opens up on the near side)
      const spring = { type: "spring", stiffness: 120, damping: 15 } as const;
      animate(".board-front", { rotateX: [0, LEAN] }, spring);
      await animate(".board-back", { rotateX: [0, -LEAN] }, spring);
      // 3. turn to face the reader
      await animate(".tent", { rotateY: face, scale: 1 }, { duration: 0.65, ease: EASE });
      onOpened();
    };
    void run();
  }, [animate, reduced, onOpened]);

  useEffect(() => {
    if (!closing) return;
    void (async () => {
      await animate(".tent", { rotateY: -52, scale: 0.94 }, { duration: 0.4, ease: EASE });
      animate(".board-front", { rotateX: 0 }, { duration: 0.35, ease: EASE });
      await animate(".board-back", { rotateX: 0 }, { duration: 0.35, ease: EASE });
      onFolded();
      await animate(".tent", { rotateX: 74, rotateY: -62, y: 180, scale: 0.78, opacity: 0 }, { duration: 0.5, ease: EASE });
      onClosed();
    })();
  }, [closing, animate, onFolded, onClosed]);

  const [y] = month.split("-").map(Number);
  const W = compact ? "88vw" : "min(640px, 90vw)";

  return (
    <div ref={scope} style={{ perspective: 1700, perspectiveOrigin: "50% 0%" }}>
      <div
        className="tent relative"
        style={{
          ["--w" as string]: W,
          width: "var(--w)",
          aspectRatio: compact ? "1 / 1.08" : "1 / 0.8",
          transformStyle: "preserve-3d",
          transformOrigin: "50% 100%",
          opacity: 0,
        }}
      >
        {/* back board (seen through the side gap, makes the triangle) */}
        <div
          className="board-back absolute inset-x-[2%] top-0 h-full origin-top rounded-b-xl border-2 border-ink [outline:1px_solid_transparent]"
          style={{
            transformStyle: "preserve-3d",
            background: "linear-gradient(180deg, #a88456, #8a6a40)",
            transform: "translateZ(-1px)",
          }}
        >
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 font-display text-sm text-paper-light/60">LabLedger · {y}</span>
        </div>

        {/* front board with the page pad */}
        <div className="board-front absolute inset-0 origin-top" style={{ transformStyle: "preserve-3d" }}>
          <div
            className="absolute inset-0 rounded-b-xl border-2 border-ink [outline:1px_solid_transparent]"
            style={{ background: "linear-gradient(180deg,#c5a576,#a8865a)", transform: "translateZ(0px)" }}
          />
          {/* pad edge: a few sheets peeking below */}
          <div
            className="absolute inset-x-[3%] bottom-[1.4%] top-[3%] rounded-b-md border border-ink/40 bg-[#efe6d2] [outline:1px_solid_transparent]"
            style={{ transform: "translateZ(1px)" }}
          />
          <div
            className="absolute inset-x-[3%] bottom-[2.2%] top-[3%] rounded-b-md border border-ink/40 bg-[#f4ecda] [outline:1px_solid_transparent]"
            style={{ transform: "translateZ(1.5px)" }}
          />

          {/* month sheets */}
          <div
            className="absolute inset-x-[3%] bottom-[3%] top-[3%]"
            style={{ transformStyle: "preserve-3d", transform: "translateZ(2px)" }}
          >
            <AnimatePresence initial={false} custom={dir}>
              <motion.div
                key={month}
                custom={dir}
                variants={sheet}
                initial="enter"
                animate="center"
                exit="exit"
                className="absolute inset-0 origin-top"
                style={{ transformStyle: "preserve-3d" }}
              >
                <div
                  className="absolute inset-0 overflow-hidden rounded-b-md border border-ink/50 bg-paper-light [outline:1px_solid_transparent]"
                  style={{ backfaceVisibility: "hidden" }}
                >
                  <div className="ruled absolute inset-0 opacity-40" aria-hidden />
                  <Holes />
                  <MonthPage month={month} today={today} dayInfo={dayInfo} selected={selected} onSelect={onSelect} compact={compact} />
                </div>
                {/* back of the sheet: blank paper, seen while it goes over the top */}
                <div
                  aria-hidden
                  className="absolute inset-0 rounded-t-md border border-ink/40 [outline:1px_solid_transparent]"
                  style={{
                    backfaceVisibility: "hidden",
                    transform: "rotateX(180deg)",
                    background: "linear-gradient(180deg,#f3ebd8,#e3d6bb)",
                  }}
                >
                  <Holes flipped />
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* spiral binding along the top hinge */}
        <Binding />
      </div>
    </div>
  );
}

/* page flip variants: custom = direction (+1 next month, -1 previous) */
const sheet = {
  enter: (d: number) => (d > 0 ? { rotateX: 0, z: 0 } : { rotateX: FLIP, z: 3 }),
  center: (d: number) => ({
    rotateX: 0,
    z: d > 0 ? 1 : 3,
    transition: { rotateX: { duration: 0.85, ease: EASE }, z: { duration: 0 } },
  }),
  exit: (d: number) =>
    d > 0 ? { rotateX: FLIP, z: 3, transition: { duration: 0.85, ease: EASE } } : { rotateX: 0, z: 0, transition: { duration: 0.85 } }, // stays put underneath while the new one lands
};
