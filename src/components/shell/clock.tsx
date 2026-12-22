"use client";
import { useEffect, useState } from "react";

/**
 * Today's date and the time, top right, on the same kind of small surface as the account
 * menu top left, so the two read as a pair. Its own surface keeps it legible over any
 * background, so it doesn't need a calm patch painted behind it. Hidden on phones.
 */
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
      dateTime={now?.toISOString()}
      aria-live="off"
      className="pointer-events-none fixed top-4 right-5 z-40 hidden rounded-lg border border-rule bg-paper-light/95 px-3 py-1.5 text-right text-sm leading-tight whitespace-nowrap text-ink-2 tabular-nums shadow-card backdrop-blur-sm select-none lg:block"
    >
      <span className="block font-semibold text-ink">{date}</span>
      <span className="block text-ink-3">{time}</span>
    </time>
  );
}
