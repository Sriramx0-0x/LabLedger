import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { type Appearance, type Audience, DEFAULT_APPEARANCE, STAFF_PALETTE, THEME_COOKIE, THEMES } from "./appearance";
import { asStudent } from "./db";
import { getSession } from "./session";

/** audience decides what can be changed: students everything, everyone else light/dark only. */
export type AppearanceState = Appearance & { audience: Audience };

/**
 * The look for this request, read on the server so the very first paint is
 * already right (no flash of the wrong theme or colours).
 *
 *   student    → their StudentPreference row, read through the student database
 *                login, so row-level security only ever returns their own row
 *   staff      → the fixed staff look; only light/dark comes from a cookie
 *   signed out → the same, as a guest
 *
 * Old teacher cookies for background/colours (from before themes were
 * student-only) are simply never read again.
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
          select: { theme: true, backdrop: true, palette: true, pulses: true },
        }),
      );
      return { ...DEFAULT_APPEARANCE, ...row, audience: "student" };
    }
    // a cookie is user input like any other: only a value from the closed list is used
    const raw = (await cookies()).get(THEME_COOKIE)?.value;
    const theme = z.enum(THEMES).safeParse(raw);
    return {
      ...DEFAULT_APPEARANCE,
      palette: STAFF_PALETTE,
      pulses: true,
      theme: theme.success ? theme.data : "SYSTEM",
      audience: session ? "staff" : "guest",
    };
  } catch (e) {
    console.error("appearance: falling back to defaults", e);
    return { ...DEFAULT_APPEARANCE, palette: STAFF_PALETTE, audience: "guest" };
  }
}
