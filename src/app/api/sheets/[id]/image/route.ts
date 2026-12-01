import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { authzResponse, viewableSheet } from "@/lib/authz";
import { IdParams, parseOr400 } from "@/lib/validation";

/** A sheet photo, for the teacher's review screen. Only the subject's teacher, an admin, or the student who took it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = parseOr400(IdParams, await params);
  if (p instanceof NextResponse) return p;
  const { id } = p;
  let sheet: Awaited<ReturnType<typeof viewableSheet>>;
  try {
    sheet = await viewableSheet(id);
  } catch (e) {
    return authzResponse(e);
  }

  // imagePath is always written by our upload route; still refuse anything outside ./uploads
  const file = path.resolve(process.cwd(), sheet.imagePath);
  if (!file.startsWith(path.resolve(process.cwd(), "uploads") + path.sep))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await readFile(file).catch(() => null);
  if (!buf) return NextResponse.json({ error: "Photo missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
