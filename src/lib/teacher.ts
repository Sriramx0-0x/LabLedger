import "server-only";
import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { requireRole } from "./session";

/** Current teacher + the subjects they're allowed to see. ADMIN sees all subjects. */
export async function requireTeacher(next?: string) {
  const session = await requireRole("TEACHER", next);
  const teacher = await db.teacher.findUnique({
    where: { userId: session.userId },
    include: { subjects: { include: { subject: true } } },
  });
  if (!teacher) redirect("/login");
  const subjects = teacher.subjects.map((s) => s.subject).sort((a, b) => a.year - b.year);
  return { session, teacher, subjects };
}

/**
 * Never trust a batchId sent by the browser: confirm the batch exists and that it
 * is the year that takes this subject (a 1st-year lab can't be run for 3rd years).
 * Returns the batch, or null if the pair doesn't make sense.
 */
export async function batchForSubject(batchId: string, subject: { year: number }) {
  const batch = await db.batch.findUnique({ where: { id: batchId }, include: { section: true } });
  return batch && batch.section.year === subject.year ? batch : null;
}

export async function requireTeacherSubject(code: string, next?: string) {
  const ctx = await requireTeacher(next);
  const subject = ctx.subjects.find((s) => s.code.toLowerCase() === code.toLowerCase());
  if (!subject) notFound();
  return { ...ctx, subject };
}
