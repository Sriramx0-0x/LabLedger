import "server-only";
import type { StudentTx } from "./db";
import { labScore } from "./marks";

export const COLLEGE_TZ = "Asia/Kolkata";

/** YYYY-MM-DD for an instant, in college local time. */
export function dayKey(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: COLLEGE_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export type CalendarLab = {
  date: string;
  subject: string;
  labNumber: number;
  state: "present" | "absent" | "live";
  score: number | null;
  maxMark: number;
};
export type CalendarSlot = {
  weekday: number;
  start: string;
  end: string;
  room: string | null;
  subject: string;
  nextLab: number;
  labCount: number;
};
export type CalendarNote = { id: string; date: string; text: string };
export type CalendarData = { today: string; labs: CalendarLab[]; slots: CalendarSlot[]; notes: CalendarNote[] };

/** Everything the student's desk calendar needs. Only this student's own data. */
export async function calendarFor(tx: StudentTx, studentId: string, batchId: string, year: number): Promise<CalendarData> {
  // sequential, not Promise.all: one transaction = one connection, queries go one at a time
  const sessions = await tx.labSession.findMany({
    where: { batchId, subject: { year } },
    include: { subject: true, entries: { where: { studentId } } },
    orderBy: { labNumber: "asc" },
  });
  const slots = await tx.labSlot.findMany({ where: { batchId }, include: { subject: true } });
  const notes = await tx.studentNote.findMany({ where: { studentId }, orderBy: { createdAt: "asc" } });

  const labs: CalendarLab[] = sessions.map((s) => {
    const e = s.entries[0];
    const present = e?.present ?? false;
    return {
      date: dayKey(s.openedAt),
      subject: s.subject.name,
      labNumber: s.labNumber,
      state: s.status === "OPEN" ? "live" : present ? "present" : "absent",
      score: present && e ? labScore({ ...e, labNumber: s.labNumber }) : null,
      maxMark: s.subject.maxMark,
    };
  });

  return {
    today: dayKey(clockNow()),
    labs,
    slots: slots.map((sl) => {
      const held = sessions.filter((s) => s.subjectId === sl.subjectId);
      return {
        weekday: sl.weekday,
        start: sl.start,
        end: sl.end,
        room: sl.room,
        subject: sl.subject.name,
        nextLab: Math.max(0, ...held.map((h) => h.labNumber)) + 1,
        labCount: sl.subject.labCount,
      };
    }),
    notes: notes.map((n) => ({ id: n.id, date: n.date, text: n.text })),
  };
}

/**
 * "Now" for the calendar. Visual tests pin it with LABLEDGER_TODAY=YYYY-MM-DD so
 * screenshots don't change every day. Ignored in production: real users always
 * get the real date.
 */
function clockNow() {
  const pinned = process.env.LABLEDGER_TODAY;
  if (process.env.NODE_ENV !== "production" && pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return new Date(`${pinned}T12:00:00+05:30`);
  return new Date();
}
