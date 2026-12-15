"use client";
import { useEffect, useState } from "react";

/** Today's date and the time, top right. Hidden on phones, where the top row is busy. */
export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const date = now?.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) ?? "";
  const time = now?.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) ?? "";

  return (
    <time
      data-volatile
      data-calm
      dateTime={now?.toISOString()}
      aria-live="off"
      className="pointer-events-none fixed top-5 right-6 z-40 hidden text-right text-sm leading-tight whitespace-nowrap text-ink-2 tabular-nums select-none lg:block"
    >
      <span className="block font-semibold text-ink">{date}</span>
      <span className="block text-ink-3">{time}</span>
    </time>
  );
}
