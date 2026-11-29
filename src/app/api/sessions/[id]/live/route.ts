import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { msUntilNextWindow, tokenFor } from "@/lib/qr-token";
import { getSession } from "@/lib/session";

/**
 * Teacher QR screen polls this every few seconds. Each call is also the
 * heartbeat that keeps the lab open; if polling stops (tab closed, laptop
 * asleep) the lab locks for students within 15 s.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getSession();
  if (!auth || auth.role === "STUDENT") return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const teacher = await db.teacher.findUnique({ where: { userId: auth.userId } });
  const s = await db.labSession.findUnique({ where: { id } });
  if (!s || (auth.role !== "ADMIN" && s.teacherId !== teacher?.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (s.status !== "OPEN") return NextResponse.json({ status: "CLOSED" });

  await db.labSession.update({ where: { id }, data: { lastHeartbeat: new Date() } });

  const [students, entries] = await Promise.all([
    db.student.findMany({ where: { batchId: s.batchId }, orderBy: { usn: "asc" }, select: { id: true, usn: true, name: true } }),
    db.labEntry.findMany({
      where: { sessionId: id },
      include: { sheets: { orderBy: { createdAt: "desc" }, select: { kind: true, status: true, readMark: true, reason: true } } },
    }),
  ]);

  const roster = students.map((st) => {
    const e = entries.find((x) => x.studentId === st.id);
    const latest = (kind: "RECORD" | "TEST") => e?.sheets.find((sh) => sh.kind === kind) ?? null;
    return {
      ...st,
      present: e?.present ?? false,
      scannedAt: e?.scannedAt?.toISOString() ?? null,
      record: latest("RECORD"),
      test: latest("TEST"),
    };
  });

  return NextResponse.json({ status: "OPEN", token: tokenFor(s.secret), refreshIn: msUntilNextWindow(), roster });
}
