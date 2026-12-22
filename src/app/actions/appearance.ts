"use server";
import { cookies } from "next/headers";
import { AppearanceInput, DEVICE_KEYS, PALETTE_COOKIE, THEME_COOKIE } from "@/lib/appearance";
import { asStudent } from "@/lib/db";
import { hit, RULES } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";

export type SaveResult = { ok: true } | { ok: false; error: string };

/**
 * Save appearance settings.
 *
 * A server action is a public HTTP endpoint (anyone can POST to it, not just our
 * button), so nothing the browser sends is trusted:
 *   - the input must match the closed lists in AppearanceInput, or it's refused
 *   - WHO is saving comes from the session cookie, never from the request body,
 *     so there is no student id a caller could swap for a classmate's (IDOR)
 *   - who may change what is checked HERE on the server, so hiding the controls
 *     in the UI isn't the only guard:
 *       students everything; staff and signed-out visitors only DEVICE_KEYS
 *   - students write through the student database login: RLS lets the upsert
 *     touch only their own row
 *   - staff and guests: kept in httpOnly cookies on their own device
 */
export async function saveAppearance(raw: unknown): Promise<SaveResult> {
  const parsed = AppearanceInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That setting isn't one of the choices." };
  const input = parsed.data;
  const session = await getSession();

  if (session?.role !== "STUDENT") {
    const allowed: readonly string[] = DEVICE_KEYS[session ? "staff" : "guest"];
    if (Object.keys(input).some((k) => !allowed.includes(k))) {
      return { ok: false, error: session ? "Only student accounts can change that." : "Sign in to change that." };
    }
    if (session && !hit(`appearance:${session.userId}`, RULES.appearance).ok) {
      return { ok: false, error: "Too many changes at once. Wait a moment and try again." };
    }
    const jar = await cookies();
    const opts = {
      httpOnly: true, // only the server reads it; page scripts can't
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    };
    if (input.theme) jar.set(THEME_COOKIE, input.theme, opts);
    if (input.palette) jar.set(PALETTE_COOKIE, input.palette, opts);
    return { ok: true };
  }

  if (!hit(`appearance:${session.userId}`, RULES.appearance).ok) {
    return { ok: false, error: "Too many changes at once. Wait a moment and try again." };
  }
  await asStudent(session.userId, async (tx) => {
    const student = await tx.student.findUnique({ where: { userId: session.userId }, select: { id: true } });
    if (!student) throw new Error("No student profile");
    await tx.studentPreference.upsert({
      where: { studentId: student.id },
      create: { studentId: student.id, ...input },
      update: input,
    });
  });
  return { ok: true };
}
