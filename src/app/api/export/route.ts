import { type NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { ledgerFor } from "@/lib/batch";
import { STREAM_LABEL } from "@/lib/college";
import { db } from "@/lib/db";
import { MARK_FIELDS, MARK_LABELS } from "@/lib/marks";
import { getSession } from "@/lib/session";

/**
 * CSV layout (also accepted by /api/import):
 *   USN, Name, Lab 1 Record, Lab 1 Test, Lab 1 Observation, Lab 1 Viva, Lab 1 Present, ..., Attendance %, Average
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role === "STUDENT") return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const subjectId = req.nextUrl.searchParams.get("subject") ?? "";
  const batchId = req.nextUrl.searchParams.get("batch") ?? "";
  const [subject, batch, teacher] = await Promise.all([
    db.subject.findUnique({ where: { id: subjectId } }),
    db.batch.findUnique({ where: { id: batchId }, include: { section: true } }),
    db.teacher.findUnique({ where: { userId: session.userId }, include: { subjects: true } }),
  ]);
  if (!subject || !batch || batch.section.year !== subject.year) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (session.role !== "ADMIN" && !teacher?.subjects.some((s) => s.subjectId === subjectId))
    return NextResponse.json({ error: "Not your subject" }, { status: 403 });

  const { rows, labs } = await ledgerFor(batchId, subjectId, subject.maxMark);
  const short = (f: (typeof MARK_FIELDS)[number]) => MARK_LABELS[f].long.replace(/ \(portal\)/, "");

  const data = rows.map((r) => {
    const out: Record<string, string | number> = { USN: r.usn, Name: r.name };
    for (const l of labs) {
      const c = r.cells[l.labNumber];
      for (const f of MARK_FIELDS) out[`Lab ${l.labNumber} ${short(f)}`] = c?.[f] ?? "";
      out[`Lab ${l.labNumber} Present`] = c?.present ? "Y" : "N";
    }
    out["Attendance %"] = r.summary.attendance.pct;
    out.Average = r.summary.average == null ? "" : Number(r.summary.average.toFixed(2));
    return out;
  });

  const csv = Papa.unparse(data);
  const name = `${subject.code}_${STREAM_LABEL[batch.section.stream].replace(/\W+/g, "")}-${batch.section.name}_B${batch.number}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
