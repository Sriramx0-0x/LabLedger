import "server-only";
import { db } from "./db";
import { getSession } from "./session";

/** The signed-in student plus their entry for a lab session (if they've scanned in). */
export async function studentForSession(sessionId: string) {
  const auth = await getSession();
  if (!auth || auth.role !== "STUDENT") return { error: "auth" as const };
  const student = await db.student.findUnique({ where: { userId: auth.userId } });
  if (!student) return { error: "auth" as const };
  const lab = await db.labSession.findUnique({
    where: { id: sessionId },
    include: { subject: true, batch: { include: { section: true } } },
  });
  if (!lab) return { error: "missing" as const };
  if (lab.batchId !== student.batchId) return { error: "batch" as const, lab, student };
  const entry = await db.labEntry.findUnique({
    where: { sessionId_studentId: { sessionId, studentId: student.id } },
    include: { sheets: { orderBy: { createdAt: "desc" } } },
  });
  return { auth, student, lab, entry };
}
