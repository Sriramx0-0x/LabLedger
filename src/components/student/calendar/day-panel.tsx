"use client";
import { CircleNotch, Flask, Trash } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useState, useTransition } from "react";
import { addNote, deleteNote } from "@/app/actions/notes";
import type { CalendarNote } from "@/lib/calendar";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { longDate } from "./dates";
import { clock, type DayInfo } from "./month-page";
import { Pin } from "./pin";

/** The selected day, on a loose sheet beside the calendar: its labs and the student's notes. */
export function DayPanel({
  date,
  info,
  onAdded,
  onDeleted,
}: {
  date: string | null;
  info: DayInfo | null;
  onAdded: (n: CalendarNote) => void;
  onDeleted: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!date || !info)
    return (
      <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center font-hand text-xl text-ink-3">
        Pick a day to see its labs and notes.
      </p>
    );

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await addNote(date, text);
      if (r.ok) {
        onAdded(r.note);
        setText("");
      } else setError(r.error);
    });

  return (
    <motion.section
      key={date}
      initial={{ opacity: 0, x: 16, rotate: 1.5 }}
      animate={{ opacity: 1, x: 0, rotate: 0.6 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      aria-label={`Details for ${longDate(date)}`}
      className="ruled relative rounded-2xl border-2 border-ink bg-paper-light py-5 pl-14 pr-5 shadow-[5px_5px_0_var(--ink)]"
      data-focus-zone
    >
      <h3 className="font-display text-2xl font-semibold leading-tight">{longDate(date)}</h3>

      <ul className="mt-3 space-y-2">
        {info.labs.map((l) => (
          <li key={`${l.subject}-${l.labNumber}`} className="flex items-center gap-2 text-sm">
            <Flask weight="duotone" className="shrink-0 text-pen" size={18} />
            <span className="font-semibold">Lab {l.labNumber}</span>
            <span className="truncate text-ink-3">{l.subject}</span>
            <span className="ml-auto shrink-0">
              {l.state === "live" ? (
                <span className="rounded bg-pen px-1.5 py-0.5 text-xs font-bold text-primary-foreground">now</span>
              ) : l.state === "absent" ? (
                <span className="text-xs font-semibold text-redpen">absent</span>
              ) : (
                <span className="font-display font-semibold" style={{ color: TIER_COLOR[tierFor(l.score, l.maxMark)] }}>
                  {fmt(l.score)}
                  <span className="text-xs text-ink-3"> / {l.maxMark}</span>
                </span>
              )}
            </span>
          </li>
        ))}
        {info.planned.map((p) => (
          <li key={`${p.subject}-${p.labNumber}`} className="flex items-center gap-2 text-sm">
            <Flask weight="duotone" className="shrink-0 text-ink-3" size={18} />
            <span className="font-semibold">Lab {p.labNumber}</span>
            <span className="text-ink-3">
              planned · {clock(p.start)}–{clock(p.end)}
              {p.room ? ` · ${p.room}` : ""}
            </span>
          </li>
        ))}
        {info.labs.length === 0 && info.planned.length === 0 && <li className="font-hand text-lg text-ink-3">no lab this day</li>}
      </ul>
      {info.planned.length > 0 && (
        <p className="mt-1 text-[11px] text-ink-3">Planned labs follow your batch&apos;s weekly slot. Holidays or events can move them.</p>
      )}

      <h4 className="mt-5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-2">Notes</h4>
      <ul className="mt-2 space-y-2">
        <AnimatePresence initial={false}>
          {info.notes.map((n) => (
            <motion.li
              key={n.id}
              layout
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 20, transition: { duration: 0.18 } }}
              className="group relative flex items-start gap-2 rounded-lg bg-marker/35 py-2 pl-7 pr-2 text-sm"
            >
              <span className="absolute -left-1 -top-2">
                <Pin />
              </span>
              <span className="flex-1 whitespace-pre-wrap break-words">{n.text}</span>
              <button
                type="button"
                aria-label="Delete note"
                onClick={() =>
                  start(async () => {
                    const r = await deleteNote(n.id);
                    if (r.ok) onDeleted(n.id);
                  })
                }
                className="cursor-pointer rounded p-1 text-ink-3 opacity-60 transition-opacity hover:text-redpen hover:opacity-100 focus-visible:opacity-100"
              >
                <Trash size={14} weight="bold" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending && text.trim()) submit();
        }}
      >
        <label htmlFor="note-text" className="sr-only">
          Add a note for {longDate(date)}
        </label>
        <textarea
          id="note-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) submit();
          }}
          maxLength={280}
          rows={2}
          placeholder="Add a note, e.g. bring record for signature"
          className="w-full resize-none rounded-xl border-2 border-ink/80 bg-paper-light px-3 py-2 text-sm outline-none transition-shadow placeholder:text-ink-3 focus-visible:shadow-[3px_3px_0_var(--pen-blue)]"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="font-mono text-[10px] text-ink-3">{text.length}/280</span>
          <button
            type="submit"
            disabled={pending || !text.trim()}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border-2 border-ink bg-pen px-3 text-sm font-semibold text-primary-foreground shadow-[2px_2px_0_var(--ink)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? <CircleNotch className="animate-spin" /> : null} Pin note
          </button>
        </div>
        {error && <p className="mt-1 font-hand text-lg text-redpen">{error}</p>}
      </form>
    </motion.section>
  );
}
