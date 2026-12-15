"use server";
import { cookies } from "next/headers";
import { AppearanceInput, THEME_COOKIE } from "@/lib/appearance";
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
 *   - themes (background, colours, pulses) are for students only: the role check
 *     is HERE on the server, so hiding the controls in the UI isn't the only guard
 *   - students write through the student database login: RLS lets the upsert
 *     touch only their own row
 *   - everyone else: light/dark only, kept in a cookie on their own device
 */
export async function saveAppearance(raw: unknown): Promise<SaveResult> {
  const parsed = AppearanceInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That setting isn't one of the choices." };
  const input = parsed.data;
  const session = await getSession();

  if (session?.role !== "STUDENT") {
    if (Object.keys(input).some((k) => k !== "theme")) {
      return { ok: false, error: "Backgrounds and colours are for student accounts." };
    }
    if (input.theme) {
      (await cookies()).set(THEME_COOKIE, input.theme, {
        httpOnly: true, // only the server reads it; page scripts can't
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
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
