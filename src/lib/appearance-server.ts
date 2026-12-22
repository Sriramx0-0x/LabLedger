import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { type Appearance, type Audience, DEFAULT_APPEARANCE, PALETTE_COOKIE, PALETTES, THEME_COOKIE, THEMES } from "./appearance";
import { asStudent } from "./db";
import { getSession } from "./session";

export type AppearanceState = Appearance & { audience: Audience };

/**
 * The look for this request, read on the server so the very first paint is
 * already right (no flash of the wrong theme or colours).
 *
 *   student    → their StudentPreference row, read through the student database
 *                login, so row-level security only ever returns their own row
 *   staff      → light/dark and colours from cookies on their device
 *   signed out → light/dark only
 *   (everything they can't change stays at its default)
 *
 * Appearance is cosmetic: if the read fails we log it and fall back to the
 * defaults rather than break every page.
 */
export async function getAppearance(): Promise<AppearanceState> {
  try {
    const session = await getSession();
    if (session?.role === "STUDENT") {
      const row = await asStudent(session.userId, (tx) =>
        tx.studentPreference.findFirst({
          where: { student: { userId: session.userId } }, // scoped here AND by RLS
          omit: { studentId: true, updatedAt: true },
        }),
      );
      return { ...DEFAULT_APPEARANCE, ...row, audience: "student" };
    }
    // a cookie is user input like any other: only a value from the closed list is used
    const jar = await cookies();
    const theme = z.enum(THEMES).safeParse(jar.get(THEME_COOKIE)?.value);
    const palette = z.enum(PALETTES).safeParse(jar.get(PALETTE_COOKIE)?.value);
    return {
      ...DEFAULT_APPEARANCE,
      ...(theme.success && { theme: theme.data }),
      ...(session && palette.success && { palette: palette.data }),
      audience: session ? "staff" : "guest",
    };
  } catch (e) {
    console.error("appearance: falling back to defaults", e);
    return { ...DEFAULT_APPEARANCE, audience: "guest" };
  }
}
