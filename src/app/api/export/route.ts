import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { authzResponse, teacherSubjectBatch } from "@/lib/authz";
import { ledgerFor } from "@/lib/batch";
import { STREAM_LABEL } from "@/lib/college";
import type { MarkField } from "@/lib/marks";
import { Id, parseOr400 } from "@/lib/validation";
import { type Cell, type CellStyle, workbook } from "@/lib/xlsx";

const Query = z.object({ subject: Id, batch: Id });

/** The four columns under every lab, in this order. */
const LAB_COLUMNS: { field: MarkField; label: string }[] = [
  { field: "testMark", label: "Theory / Written Test" },
  { field: "recordMark", label: "Lab Record" },
  { field: "portalMark1", label: "CodeChef Execution" },
  { field: "portalMark2", label: "CodeChef Assessment" },
];

const MARK_WIDTH = 13; // every mark column the same width; headings wrap to fit
const HEAD_FILL = "EDEDED";

/**
 * Excel layout (.xlsx):
 *   row 1: USN | Name | Lab 1 (merged over 4) | Lab 2 … | Attendance % | Average
 *   row 2:            | Theory / Written Test | Lab Record | CodeChef Execution | CodeChef Assessment | …
 * Each lab's 4 columns are boxed with a medium (bold) border; thin lines inside.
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
  const { session, subject, batch } = ctx;
  // From here on the class list is a file on someone's laptop: keep a record of who took it.
  await audit({ actorUserId: session.userId, action: "EXPORT", targetType: "Batch", targetId: batchId, reason: subject.code });
  const { rows, labs } = await ledgerFor(batchId, subjectId, subject.maxMark);

  const nCols = 2 + labs.length * 4 + 2;
  const lastRow = rows.length + 1; // 0-based index of the last body row
  // Medium on: the sheet's outer edge, both sides of every lab block, and under the header.
  const isBlockEdgeLeft = (c: number) => c === 0 || (c >= 2 && c < 2 + labs.length * 4 && (c - 2) % 4 === 0) || c === 2 + labs.length * 4;
  const isBlockEdgeRight = (c: number) => isBlockEdgeLeft(c + 1) || c === nCols - 1;
  const border = (r: number, c: number): CellStyle["border"] => ({
    left: isBlockEdgeLeft(c) ? "medium" : "thin",
    right: isBlockEdgeRight(c) ? "medium" : "thin",
    top: r === 0 || r === 2 ? "medium" : "thin",
    bottom: r === 1 || r === lastRow ? "medium" : "thin",
  });
  const head = (r: number, c: number, v: string | null): Cell => ({
    v,
    s: { bold: true, fill: HEAD_FILL, align: "center", wrap: true, border: border(r, c) },
  });

  const top: Cell[] = [head(0, 0, "USN"), head(0, 1, "Name")];
  const sub: Cell[] = [head(1, 0, null), head(1, 1, null)];
  for (const [i, l] of labs.entries()) {
    LAB_COLUMNS.forEach((col, j) => {
      const c = 2 + i * 4 + j;
      top.push(head(0, c, j === 0 ? `Lab ${l.labNumber}` : null));
      sub.push(head(1, c, col.label));
    });
  }
  const tail = 2 + labs.length * 4;
  top.push(head(0, tail, "Attendance %"), head(0, tail + 1, "Average"));
  sub.push(head(1, tail, null), head(1, tail + 1, null));

  const body: Cell[][] = rows.map((r, i) => {
    const rr = i + 2;
    const cell = (c: number, v: string | number | null, extra: CellStyle = {}): Cell => ({
      v,
      s: { align: "center", ...extra, border: border(rr, c) },
    });
    const out: Cell[] = [cell(0, r.usn), cell(1, r.name, { align: "left" })];
    for (const [li, l] of labs.entries()) {
      const marks = r.cells[l.labNumber];
      LAB_COLUMNS.forEach((col, j) => {
        out.push(cell(2 + li * 4 + j, marks?.[col.field] ?? null));
      });
    }
    out.push(cell(tail, r.summary.attendance.pct), cell(tail + 1, r.summary.average ?? null, { numFmt: "0.00" }));
    return out;
  });

  const merges: [number, number, number, number][] = [
    [0, 0, 1, 0],
    [0, 1, 1, 1],
    [0, tail, 1, tail],
    [0, tail + 1, 1, tail + 1],
    ...labs.map((_, i): [number, number, number, number] => [0, 2 + i * 4, 0, 2 + i * 4 + 3]),
  ];

  const file = workbook({
    name: subject.code,
    rows: [top, sub, ...body],
    colWidths: [14, 26, ...labs.flatMap(() => Array(4).fill(MARK_WIDTH)), MARK_WIDTH, MARK_WIDTH],
    rowHeights: { 0: 20, 1: 48 }, // row 2 fits three wrapped lines
    merges,
    freeze: { rows: 2, cols: 2 }, // USN/Name and the headings stay put while scrolling
  });

  const name = `${subject.code}_${STREAM_LABEL[batch.section.stream].replace(/\W+/g, "")}-${batch.section.name}_B${batch.number}.xlsx`;
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
