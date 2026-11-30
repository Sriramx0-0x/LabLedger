import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLive } from "@/lib/qr-token";
import { getSession } from "@/lib/session";

/**
 * Is a lab open for the signed-in student's batch right now? The student page
 * polls this (only while lab reminders are switched on) to notify them when
 * their lab opens. Returns nothing about other students.
 */
export async function GET() {
  const s = await getSession();
  if (s?.role !== "STUDENT") return NextResponse.json({ lab: null }, { status: 401 });
  const student = await db.student.findUnique({ where: { userId: s.userId }, select: { batchId: true } });
  if (!student) return NextResponse.json({ lab: null }, { status: 404 });
  const open = await db.labSession.findMany({
    where: { batchId: student.batchId, status: "OPEN" },
    select: { id: true, labNumber: true, status: true, lastHeartbeat: true, subject: { select: { name: true } } },
  });
  const lab = open.find(isLive);
  return NextResponse.json(
    { lab: lab ? { sessionId: lab.id, labNumber: lab.labNumber, subject: lab.subject.name } : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
