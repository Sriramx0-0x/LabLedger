"use client";
import type { CalendarLab, CalendarNote } from "@/lib/calendar";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { longDate, MONTHS, monthGrid, monthOf, WEEKDAYS } from "./dates";
import { Pin } from "./pin";

export type Planned = { labNumber: number; subject: string; start: string; end: string; room: string | null };

export type DayInfo = { labs: CalendarLab[]; planned: Planned[]; notes: CalendarNote[] };

/**
 * One printed month sheet of the desk calendar.
 * `printed` is the plate the 3D calendar photographs: no selection and no pins,
 * because those are real objects on the 3D page.
 */
export function MonthPage({
  month,
  today,
  dayInfo,
  selected,
  onSelect,
  compact,
  printed = false,
}: {
  month: string;
  today: string;
  dayInfo: (key: string) => DayInfo;
  selected: string | null;
  onSelect: (key: string) => void;
  compact: boolean;
  printed?: boolean;
}) {
  const [y, m] = month.split("-").map(Number);
  const days = monthGrid(month);
  const rows = days.slice(35).every((d) => monthOf(d) !== month) ? 5 : 6;

  return (
    <div className="flex size-full flex-col px-[4%] pb-[3%] pt-[7%]">
      <header className="flex items-end justify-between border-b-2 border-ink pb-1.5">
        <h3 className="font-display text-[clamp(1.5rem,1rem+2.2vw,2.4rem)] font-semibold leading-none">{MONTHS[(m ?? 1) - 1]}</h3>
        <span className="font-hand text-[clamp(1.1rem,.8rem+1vw,1.5rem)] leading-none text-redpen">{y}</span>
      </header>
      <div className="mt-1.5 grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-wider text-ink-3">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={cn(i > 4 && "text-redpen/70")}>
            {compact ? w[0] : w}
          </span>
        ))}
      </div>
      <div
        role="grid"
        aria-label={`${MONTHS[(m ?? 1) - 1]} ${y}`}
        className="mt-1 grid flex-1 grid-cols-7"
        style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {days.slice(0, rows * 7).map((d) => {
          const inMonth = monthOf(d) === month;
          const info = dayInfo(d);
          const isToday = d === today;
          const lab = info.labs[0];
          const plan = info.planned[0];
          const label = [
            longDate(d),
            ...info.labs.map((l) =>
              l.state === "live"
                ? `Lab ${l.labNumber} happening now`
                : l.state === "absent"
                  ? `Lab ${l.labNumber}, absent`
                  : `Lab ${l.labNumber}, ${fmt(l.score)} out of ${l.maxMark}`,
            ),
            ...info.planned.map((p) => `Lab ${p.labNumber} planned`),
            info.notes.length ? `${info.notes.length} note${info.notes.length > 1 ? "s" : ""}` : "",
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={selected === d}
              aria-label={label}
              data-date={d}
              onClick={() => onSelect(d)}
              className={cn(
                "group relative flex flex-col items-start border-b border-r border-rule/80 p-1 text-left transition-colors duration-150 focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:p-1.5",
                !inMonth && "text-ink-3/50",
                inMonth && !printed && "hover:bg-accent/50",
                !printed && selected === d && "bg-marker/45 hover:bg-marker/55",
              )}
            >
              <span
                className={cn(
                  "relative z-[1] font-display text-[clamp(.8rem,.6rem+.8vw,1.05rem)] font-semibold leading-none",
                  isToday && "text-redpen",
                )}
              >
                {Number(d.slice(8))}
                {isToday && (
                  <svg
                    aria-hidden
                    viewBox="0 0 40 30"
                    className="pointer-events-none absolute -inset-x-[9px] -inset-y-[7px] h-[calc(100%+14px)] w-[calc(100%+18px)] text-redpen"
                  >
                    <path
                      d="M8 16C6 6 30 2 35 11c4 8-6 16-17 15C8 25 2 18 9 10"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </span>

              {inMonth && lab && <LabChip lab={lab} compact={compact} />}
              {inMonth && !lab && plan && (
                <span className="mt-auto w-full truncate rounded-[4px] border border-dashed border-pen px-1 font-mono text-[9px] font-semibold leading-[14px] text-pen sm:text-[10px]">
                  {compact ? `L${plan.labNumber}` : `L${plan.labNumber} · ${clock(plan.start)}`}
                </span>
              )}
              {inMonth && !printed && info.notes.length > 0 && (
                <span key={`${d}-${info.notes.length}`} className="absolute -top-1.5 right-0.5 z-[2]">
                  <Pin count={info.notes.length} className="relative" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LabChip({ lab, compact }: { lab: CalendarLab; compact: boolean }) {
  if (lab.state === "live")
    return (
      <span className="mt-auto w-full truncate rounded-[4px] bg-pen px-1 font-mono text-[9px] font-bold leading-[14px] text-primary-foreground motion-safe:animate-pulse sm:text-[10px]">
        L{lab.labNumber} {compact ? "" : "now"}
      </span>
    );
  if (lab.state === "absent")
    return (
      <span className="mt-auto w-full truncate rounded-[4px] border border-redpen bg-redpen/10 px-1 font-mono text-[9px] font-semibold leading-[14px] text-redpen line-through decoration-1 sm:text-[10px]">
        L{lab.labNumber}
      </span>
    );
  return (
    <span
      className="mt-auto w-full truncate rounded-[4px] border border-ink/60 px-1 font-mono text-[9px] font-semibold leading-[14px] text-ink sm:text-[10px]"
      style={{ background: `color-mix(in oklab, ${TIER_COLOR[tierFor(lab.score, lab.maxMark)]} 55%, var(--paper-light))` }}
    >
      L{lab.labNumber}
      {!compact && ` · ${fmt(lab.score)}`}
    </span>
  );
}

/** "14:00" → "2 pm", "09:30" → "9:30 am" */
export function clock(hhmm: string) {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const hr = ((h + 11) % 12) + 1;
  return `${hr}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
