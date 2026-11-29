import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

/** A sheet photo, for the teacher's review screen. Only the subject's teacher, an admin, or the student who took it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getSession();
  if (!auth) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const sheet = await db.sheet.findUnique({
    where: { id },
    include: { entry: { include: { student: true, session: { select: { subjectId: true } } } } },
  });
  if (!sheet) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let allowed = auth.role === "ADMIN";
  if (auth.role === "STUDENT") allowed = sheet.entry.student.userId === auth.userId;
  if (auth.role === "TEACHER") {
    const t = await db.teacher.findUnique({ where: { userId: auth.userId }, include: { subjects: true } });
    allowed = Boolean(t?.subjects.some((s) => s.subjectId === sheet.entry.session.subjectId));
  }
  if (!allowed) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  // imagePath is always written by our upload route; still refuse anything outside ./uploads
  const file = path.resolve(process.cwd(), sheet.imagePath);
  if (!file.startsWith(path.resolve(process.cwd(), "uploads") + path.sep))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await readFile(file).catch(() => null);
  if (!buf) return NextResponse.json({ error: "Photo missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
