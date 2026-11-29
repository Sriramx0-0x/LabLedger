"use client";
import { motion } from "framer-motion";
import { useRef, useState } from "react";
import type { CalendarData, CalendarNote } from "@/lib/calendar";
import { MONTHS, parse } from "./dates";
import { DeskCalendar } from "./desk-calendar";

/** A little folded desk calendar that opens the full one. Notes live here so they survive open/close. */
export function CalendarLauncher({ data }: { data: CalendarData }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<CalendarNote[]>(data.notes);
  const trigger = useRef<HTMLButtonElement>(null);
  const today = parse(data.today);
  const upcoming = notes.filter((n) => n.date >= data.today).length;

  return (
    <>
      <motion.button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        whileHover={{ y: -3, rotate: -1.5 }}
        whileTap={{ scale: 0.96 }}
        className="group flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-ink bg-paper-light py-2 pl-2 pr-4 shadow-[3px_3px_0_var(--ink)]"
      >
        {/* mini folded calendar */}
        <span aria-hidden className="relative flex h-12 w-11 flex-col overflow-visible rounded-md border-2 border-ink bg-paper-light">
          <span className="absolute -top-[5px] inset-x-1 flex justify-between">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-2 w-[3px] rounded-full bg-ink-2" />
            ))}
          </span>
          <span className="rounded-t-[3px] bg-redpen py-[1px] text-center font-mono text-[8px] font-bold uppercase leading-tight text-primary-foreground">
            {MONTHS[today.getUTCMonth()]?.slice(0, 3)}
          </span>
          <span className="flex flex-1 items-center justify-center font-display text-lg font-semibold leading-none">
            {today.getUTCDate()}
          </span>
        </span>
        <span className="text-left leading-tight">
          <span className="block text-sm font-semibold">My calendar</span>
          <span className="block text-xs text-ink-3">
            {upcoming ? `${upcoming} upcoming note${upcoming > 1 ? "s" : ""}` : "labs & notes"}
          </span>
        </span>
      </motion.button>

      {open && (
        <DeskCalendar
          data={data}
          notes={notes}
          setNotes={setNotes}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
