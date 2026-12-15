"use client";
/**
 * Time left in the lab and submits left, above the code editor (and compact, top
 * right, in full screen).
 *
 * The end time comes from the batch's timetable (LabSlot) for today. A lab has no
 * end of its own (it's open until the teacher ends it), so without a timetable slot
 * the clock counts how long the lab has been open instead of inventing a deadline.
 *
 * Motion: the bar shrinks with transform (no layout work each second), digits slide
 * as they change, a used submit dot fills with a small spring, and the clock pulses
 * twice when it turns yellow (10 min) and red (5 min). Reduced motion: none of it.
 * Screen readers get the time once a minute, never every second.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Tone = "calm" | "soon" | "urgent" | "over";

export type LabClockProps = {
  /** ISO time the timetable slot ends today; null = no slot */
  endsAt: string | null;
  /** ISO time the slot (or, without one, the lab) started */
  startsAt: string;
  attemptsLeft: number;
  maxAttempts: number;
  /** compact one-line form for the full-screen header */
  compact?: boolean;
  /** the lab is open (false: show the submits only) */
  live: boolean;
};

function useNow(active: boolean) {
  const [now, setNow] = useState<number | null>(null); // null until mounted: no server/client mismatch
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const two = (n: number) => String(n).padStart(2, "0");

export function LabClock({ endsAt, startsAt, attemptsLeft, maxAttempts, compact = false, live }: LabClockProps) {
  const now = useNow(live);
  const reduced = useReducedMotion();
  const end = endsAt ? Date.parse(endsAt) : null;
  const start = Date.parse(startsAt);

  let tone: Tone = "calm";
  let main = "";
  let sub = "";
  let spoken = "";
  let fraction = 0; // share of the lab time still left, for the bar

  if (live && now != null) {
    if (end != null) {
      const left = Math.max(0, end - now);
      const s = Math.floor(left / 1000);
      fraction = end > start ? Math.min(1, left / (end - start)) : 0;
      tone = left === 0 ? "over" : s < 5 * 60 ? "urgent" : s < 10 * 60 ? "soon" : "calm";
      if (left === 0) {
        main = "Time's up";
        sub = "Your teacher hasn't closed the lab yet, so you can still submit.";
        spoken = "Lab time is over.";
      } else {
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        main = h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
        sub = `left, until ${new Date(end).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}`;
        spoken = `${h > 0 ? `${h} hours ` : ""}${m} minutes left in the lab.`;
      }
    } else {
      const s = Math.max(0, Math.floor((now - start) / 1000));
      main = `${Math.floor(s / 60)}:${two(s % 60)}`;
      sub = "since the lab opened";
      spoken = `The lab has been open for ${Math.floor(s / 60)} minutes.`;
    }
  }

  // announce once a minute and on each change of tone, not every tick
  const [announce, setAnnounce] = useState("");
  const minuteKey = spoken; // in whole minutes, so it changes once a minute
  useEffect(() => {
    if (minuteKey) setAnnounce(minuteKey);
  }, [minuteKey]);

  // pulse when the tone gets more urgent
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    if (tone === "soon" || tone === "urgent" || tone === "over") setPulse((p) => p + 1);
  }, [tone]);

  const toneVar = tone === "urgent" || tone === "over" ? "var(--pen-red)" : tone === "soon" ? "var(--amber)" : "var(--pen-blue)";
  const used = maxAttempts - attemptsLeft;

  const dots = (
    <span className="flex items-center gap-1.5" aria-hidden>
      {Array.from({ length: maxAttempts }, (_, i) => {
        const spent = i < used;
        return (
          <span key={i} className="relative grid size-4 place-items-center rounded-full border-2 border-pen">
            <motion.span
              className="absolute inset-[1px] rounded-full bg-pen"
              initial={false}
              animate={{ scale: spent ? 1 : 0 }}
              transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 18 }}
            />
          </span>
        );
      })}
    </span>
  );
  const attemptsText = attemptsLeft <= 0 ? "No submits left" : `${attemptsLeft} ${attemptsLeft === 1 ? "submit" : "submits"} left`;

  const digits = (
    <span className="inline-flex overflow-hidden font-bold tabular-nums" aria-hidden>
      {main.split("").map((c, i) => (
        <span key={i} className="relative inline-block">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={c}
              className="inline-block"
              initial={reduced ? false : { y: "-70%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduced ? undefined : { y: "70%", opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );

  const toneText = tone === "calm" ? "text-ink" : tone === "soon" ? "text-ink" : "text-redpen";

  if (compact) {
    return (
      <div
        key={pulse}
        className={cn(
          "flex items-center gap-3 rounded-full border border-rule bg-paper-light px-3.5 py-1.5 text-sm",
          pulse > 0 && "clock-alert",
        )}
        style={{ ["--clock-tone" as string]: toneVar }}
      >
        {live && main && (
          <span className={cn("flex items-center gap-1.5", toneText)}>
            <ClockIcon color={toneVar} />
            <span className="text-base">{digits}</span>
            {end == null && <span className="text-ink-2">open</span>}
          </span>
        )}
        {live && main && <span className="h-4 w-px bg-rule" aria-hidden />}
        <span className="flex items-center gap-2">
          {dots}
          <span className="text-ink-2">{attemptsText}</span>
        </span>
        <span className="sr-only" aria-live="polite">
          {announce}
        </span>
      </div>
    );
  }

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden rounded-lg border border-rule bg-paper-light"
    >
      <div
        key={pulse}
        className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3", pulse > 0 && "clock-alert")}
        style={{ ["--clock-tone" as string]: toneVar }}
      >
        {live && main ? (
          <p className={cn("flex items-baseline gap-2", toneText)}>
            <span className="self-center">
              <ClockIcon color={toneVar} />
            </span>
            <span className="text-2xl leading-none">{digits}</span>
            <span className="text-sm text-ink-2">{sub}</span>
          </p>
        ) : (
          <p className="text-sm text-ink-2">{live ? "" : "Submits open when the lab starts."}</p>
        )}
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          {dots}
          <span>
            {attemptsText}
            <span className="font-normal text-ink-2">, best one counts</span>
          </span>
        </p>
      </div>
      {live && end != null && (
        <div className="h-1.5 bg-paper-deep" aria-hidden>
          <div
            className="h-full origin-left transition-[transform,background-color] duration-1000 ease-linear"
            style={{ transform: `scaleX(${fraction})`, backgroundColor: toneVar }}
          />
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </motion.div>
  );
}

function ClockIcon({ color }: { color: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9.5 2.5h5" />
    </svg>
  );
}
