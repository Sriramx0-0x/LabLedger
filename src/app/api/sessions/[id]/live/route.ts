import { NextResponse } from "next/server";
import { authzResponse, teacherLab } from "@/lib/authz";
import { db } from "@/lib/db";
import { tokenFor } from "@/lib/qr-token";
import { IdParams, parseOr400 } from "@/lib/validation";

/**
 * Teacher QR screen polls this every few seconds for the roster. The QR token
 * is fixed for the whole session; only End lab closes the lab.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = parseOr400(IdParams, await params);
  if (p instanceof NextResponse) return p;
  const { id } = p;
  // Any teacher of this lab's subject (same rule as End lab). Not yours → 404.
  let s: Awaited<ReturnType<typeof teacherLab>>["lab"];
  try {
    s = (await teacherLab(id)).lab;
  } catch (e) {
    return authzResponse(e);
  }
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

  const { token, changesAt } = tokenFor(s.secret); // the code changes every 60 s
  // "ms until it changes", not a timestamp: the projector PC's clock may not match the server's
  const changesInMs = changesAt - Date.now();
  return NextResponse.json({ status: "OPEN", token, changesInMs, roster }, { headers: { "Cache-Control": "no-store" } });
}
