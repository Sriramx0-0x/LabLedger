import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLive } from "@/lib/qr-token";
import { hit, RULES, waitText } from "@/lib/rate-limit";
import { type DevHint, readSheet } from "@/lib/reader";
import { studentForSession } from "@/lib/scan";
import { cleanJpeg, readFormLimited, UploadError } from "@/lib/uploads";
import { IdParams, parseOr400, SheetKind } from "@/lib/validation";

export const maxDuration = 60;

const MAX_BYTES = 6 * 1024 * 1024;

/**
 * Receives one camera capture (record or test paper), reads the mark, and
 * stores it. Rules enforced server-side:
 *  - lab must be live and the student checked in
 *  - JPEG only (the in-app camera produces JPEG; no gallery picker exists in the UI)
 *  - the exact same photo can never be submitted twice (sha256)
 *  - once a sheet is ACCEPTED for a kind it is locked; only the teacher can change it
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = parseOr400(IdParams, await params);
  if (p instanceof NextResponse) return p;
  const { id } = p;
  const ctx = await studentForSession(id);
  if (ctx.error) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { lab, entry } = ctx;
  if (!isLive(lab)) return NextResponse.json({ error: "The lab is closed. Submissions are locked.", locked: true }, { status: 409 });
  if (!entry?.present) return NextResponse.json({ error: "Scan the lab QR first." }, { status: 409 });

  // Each photo costs a paid OCR call: cap uploads per student BEFORE reading the body.
  const rl = hit(`sheet:${ctx.student.id}`, RULES.sheetUpload);
  if (!rl.ok)
    return NextResponse.json(
      { error: `Too many photos. Try again in ${waitText(rl.retryAfterSec)}.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );

  let form: FormData;
  try {
    form = await readFormLimited(req, MAX_BYTES + 64 * 1024); // the photo + a little for the form fields
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const kindParsed = SheetKind.safeParse(form.get("kind"));
  const image = form.get("image");
  if (!kindParsed.success) return NextResponse.json({ error: "Unknown sheet type" }, { status: 400 });
  const kind = kindParsed.data;
  if (!(image instanceof Blob) || image.size === 0 || image.size > MAX_BYTES)
    return NextResponse.json({ error: "Photo missing or too large" }, { status: 400 });

  if (entry.sheets.some((s) => s.kind === kind && s.status === "ACCEPTED"))
    return NextResponse.json({ error: "This sheet is already recorded. Ask your teacher if it needs changing." }, { status: 409 });
  if (entry.sheets.some((s) => s.kind === kind && s.status === "NEEDS_REVIEW"))
    return NextResponse.json({ error: "Your teacher is already checking this sheet." }, { status: 409 });

  const original = Buffer.from(await image.arrayBuffer());
  // The duplicate check uses the bytes the phone sent (same photo twice = same hash)...
  const hash = createHash("sha256").update(original).digest("hex");
  if (await db.sheet.findUnique({ where: { imageHash: hash } }))
    return NextResponse.json({ error: "This exact photo was already submitted. Take a new one." }, { status: 409 });

  // ...but what we STORE and READ is a clean re-encoded copy (decoded for real, no metadata).
  let buf: Buffer;
  try {
    buf = (await cleanJpeg(original)).data;
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }

  const dir = path.join(process.cwd(), "uploads", lab.id);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${entry.id}-${kind.toLowerCase()}-${Date.now()}.jpg`);
  await writeFile(file, buf);

  const sheet = await db.sheet.create({
    data: { entryId: entry.id, kind, imagePath: path.relative(process.cwd(), file), imageHash: hash },
  });

  // What the photo must agree with: today's lab, this student's USN, and (for the
  // record index) every mark we already hold for this student's earlier labs.
  const earlier = await db.labEntry.findMany({
    where: { studentId: entry.studentId, session: { subjectId: lab.subjectId, labNumber: { lt: lab.labNumber } } },
    include: { session: { select: { labNumber: true } } },
  });
  const history = new Map<number, number>();
  for (const e of earlier) if (e.recordMark != null) history.set(e.session.labNumber, e.recordMark);
  const student = await db.student.findUniqueOrThrow({ where: { id: entry.studentId } });

  try {
    const r = await readSheet(
      buf,
      "image/jpeg",
      {
        kind,
        labNumber: lab.labNumber,
        usn: student.usn,
        maxMark: lab.subject.maxMark,
        history,
      },
      (req.headers.get("x-dev-reader") as DevHint | null) ?? undefined,
    );

    // A retake that keeps getting refused may be a misread: the 3rd refusal goes to the teacher instead.
    let outcome = r.outcome;
    const reasons = [...r.reasons];
    if (outcome === "RETAKE") {
      const refused = entry.sheets.filter((s) => s.kind === kind && s.status === "REJECTED").length;
      if (refused >= 2) {
        outcome = "REVIEW";
        reasons.unshift(`Refused ${refused + 1} times in a row (“${r.message}”). Sent to you in case the reader is wrong.`);
      }
    }

    const common = {
      readMark: r.mark,
      reasons,
      readings: JSON.parse(JSON.stringify({ readings: r.readings, failures: r.failures })) as Prisma.InputJsonValue,
      focus: r.focus ? (r.focus as unknown as Prisma.InputJsonValue) : undefined,
    };

    if (outcome === "ACCEPT" && r.mark != null) {
      await db.$transaction([
        db.sheet.update({ where: { id: sheet.id }, data: { ...common, status: "ACCEPTED", decidedBy: "auto", decidedAt: new Date() } }),
        db.labEntry.update({ where: { id: entry.id }, data: kind === "RECORD" ? { recordMark: r.mark } : { testMark: r.mark } }),
      ]);
      return NextResponse.json({ status: "ACCEPTED", mark: r.mark });
    }
    if (outcome === "REVIEW") {
      await db.sheet.update({ where: { id: sheet.id }, data: { ...common, status: "NEEDS_REVIEW" } });
      return NextResponse.json({ status: "NEEDS_REVIEW", reason: "Sent to your teacher for a quick check. Nothing more to do." });
    }
    await db.sheet.update({ where: { id: sheet.id }, data: { ...common, status: "REJECTED", reason: r.message } });
    return NextResponse.json({ status: "REJECTED", reason: r.message });
  } catch (e) {
    console.error("mark reading failed", e);
    // Never lose the photo: an unexpected failure goes to the teacher, not back to the student.
    await db.sheet.update({
      where: { id: sheet.id },
      data: { status: "NEEDS_REVIEW", reasons: ["The reading service failed. Please check this photo yourself."] },
    });
    return NextResponse.json({ status: "NEEDS_REVIEW", reason: "Sent to your teacher for a quick check. Nothing more to do." });
  }
}
