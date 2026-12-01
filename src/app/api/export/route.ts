import { type NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { z } from "zod";
import { authzResponse, teacherSubjectBatch } from "@/lib/authz";
import { ledgerFor } from "@/lib/batch";
import { STREAM_LABEL } from "@/lib/college";
import { MARK_FIELDS, MARK_LABELS } from "@/lib/marks";
import { Id, parseOr400 } from "@/lib/validation";

const Query = z.object({ subject: Id, batch: Id });

/**
 * CSV layout (also accepted by /api/import):
 *   USN, Name, Lab 1 Record, Lab 1 Test, Lab 1 Observation, Lab 1 Viva, Lab 1 Present, ..., Attendance %, Average
 */
export async function GET(req: NextRequest) {
  const q = parseOr400(Query, { subject: req.nextUrl.searchParams.get("subject"), batch: req.nextUrl.searchParams.get("batch") });
  if (q instanceof NextResponse) return q;
  const { subject: subjectId, batch: batchId } = q;
  let ctx: Awaited<ReturnType<typeof teacherSubjectBatch>>;
  try {
    ctx = await teacherSubjectBatch(subjectId, batchId);
  } catch (e) {
    return authzResponse(e);
  }
  const { subject, batch } = ctx;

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

  // escapeFormulae: a cell starting with = + - @ would run as a FORMULA when the
  // teacher opens the file in Excel (CSV injection); Papa prefixes it with ' instead.
  const csv = Papa.unparse(data, { escapeFormulae: true });
  const name = `${subject.code}_${STREAM_LABEL[batch.section.stream].replace(/\W+/g, "")}-${batch.section.name}_B${batch.number}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
