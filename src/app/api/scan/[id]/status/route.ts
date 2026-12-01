import { NextResponse } from "next/server";
import { isLive } from "@/lib/qr-token";
import { studentForSession } from "@/lib/scan";
import { IdParams, parseOr400 } from "@/lib/validation";

/** Student page polls this so it can lock the moment the teacher's QR screen closes. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = parseOr400(IdParams, await params);
  if (p instanceof NextResponse) return p;
  const { id } = p;
  const ctx = await studentForSession(id);
  if (ctx.error) return NextResponse.json({ live: false }, { status: ctx.error === "auth" ? 401 : 404 });
  return NextResponse.json({ live: isLive(ctx.lab) && Boolean(ctx.entry?.present) });
}
