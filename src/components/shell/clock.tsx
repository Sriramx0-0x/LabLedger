"use client";
import { useEffect, useState } from "react";

/** Date and time pinned top-left, set like a diary header. */
export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const day = now?.toLocaleDateString("en-IN", { weekday: "long" }) ?? " ";
  const date = now?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) ?? " ";
  const time = now?.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) ?? "--:--:--";

  return (
    <div data-volatile className="pointer-events-none fixed left-4 top-3 z-40 w-72 select-none sm:left-6 sm:top-5 sm:w-36" aria-live="off">
      <time dateTime={now?.toISOString()} className="flex items-baseline gap-2 sm:block">
        <span className="font-hand text-xl leading-none text-pen sm:text-2xl">{day}</span>
        <span className="block font-display text-sm text-ink-2 sm:mt-0.5">{date}</span>
        <span className="font-mono text-xs tabular-nums tracking-wider text-ink-3 sm:mt-0.5 sm:block">{time}</span>
      </time>
    </div>
  );
}
