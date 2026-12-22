import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { requireRole } from "./session";

/** Current teacher + the subjects they're allowed to see. ADMIN sees all subjects. */
export async function requireTeacher(next?: string) {
  const session = await requireRole("TEACHER", next);
  const teacher = await db.teacher.findUnique({
    where: { userId: session.userId },
    include: { subjects: { include: { subject: true } } },
  });
  if (!teacher) notFound(); // not /login: it sends a signed-in person straight back here, forever
  const subjects =
    session.role === "ADMIN"
      ? await db.subject.findMany({ orderBy: { year: "asc" } })
      : teacher.subjects.map((s) => s.subject).sort((a, b) => a.year - b.year);
  return { session, teacher, subjects };
}

export async function requireTeacherSubject(code: string, next?: string) {
  const ctx = await requireTeacher(next);
  const subject = ctx.subjects.find((s) => s.code.toLowerCase() === code.toLowerCase());
  if (!subject) notFound();
  return { ...ctx, subject };
}
