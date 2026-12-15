/**
 * Appearance: light/dark theme and the squares backdrop each student can pick.
 *
 * Shared by client and server (no secrets, no database here). The server-side
 * read lives in appearance-server.ts; the save is src/app/actions/appearance.ts.
 *
 * Every value is a closed list. The zod schema below checks the list in the app,
 * and the same lists are Postgres enums (prisma/schema.prisma), so the database
 * refuses anything else too.
 */
import { z } from "zod";

export const THEMES = ["SYSTEM", "LIGHT", "DARK"] as const;
export const BACKDROPS = ["NIGHT_SKY", "MAZE", "SAND", "STILL"] as const;
export const PALETTES = ["INK", "OCEAN", "MINT", "SUNSET", "ORCHID", "MONO"] as const;

export type ThemePref = (typeof THEMES)[number];
export type Backdrop = (typeof BACKDROPS)[number];
export type PaletteName = (typeof PALETTES)[number];

export type Appearance = {
  theme: ThemePref;
  backdrop: Backdrop;
  palette: PaletteName;
  pulses: boolean;
};

export const DEFAULT_APPEARANCE: Appearance = { theme: "SYSTEM", backdrop: "NIGHT_SKY", palette: "INK", pulses: true };

/** What the browser may send. `.strict()`: unknown keys are refused, not silently dropped. */
export const AppearanceInput = z
  .object({
    theme: z.enum(THEMES),
    backdrop: z.enum(BACKDROPS),
    palette: z.enum(PALETTES),
    pulses: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to save");
export type AppearanceInput = z.infer<typeof AppearanceInput>;

/**
 * Who is looking. Themes (background scene, colours, pulses) belong to students only;
 * staff get one fixed look, and signed-out visitors the same. Everyone can pick light/dark.
 */
export type Audience = "student" | "staff" | "guest";

/** Light/dark for people without a student profile (teachers, admin, signed out), on that device.
 *  Students' choices live on their account instead. */
export const THEME_COOKIE = "ll_theme";

/** The fixed staff look: the calm "drift" scene in the ink colours, pulses on. Not stored anywhere. */
export const STAFF_PALETTE: PaletteName = "INK";

/* ───────────── backdrop palettes ─────────────
 * Three colours each: [main, second, highlight]. Separate light and dark sets,
 * because a colour that glows on dark paper can vanish on light paper.
 * The squares are decoration (drawn faintly, never behind card text), so the
 * text-contrast rules apply to the page tokens, not to these. */
type Trio = readonly [string, string, string];
export const PALETTE_COLORS: Record<PaletteName, { label: string; light: Trio; dark: Trio }> = {
  INK: { label: "Ink", light: ["#2a4778", "#4d7a45", "#c98a1f"], dark: ["#8fa9df", "#6aa05f", "#d9b24a"] },
  OCEAN: { label: "Ocean", light: ["#1f6f8b", "#2a4778", "#2f9c94"], dark: ["#5fb4d0", "#7f9be0", "#5fd0c4"] },
  MINT: { label: "Mint", light: ["#2f8f6b", "#5f9a48", "#1f6f8b"], dark: ["#5fd0a0", "#9ccf6a", "#6fc0d8"] },
  SUNSET: { label: "Sunset", light: ["#d9762f", "#c4472f", "#c9952a"], dark: ["#f09a55", "#e0705a", "#f0c860"] },
  ORCHID: { label: "Orchid", light: ["#7a4fa8", "#b04f86", "#4f6fc0"], dark: ["#b08ae0", "#e08ab8", "#8aa8f0"] },
  MONO: { label: "Graphite", light: ["#4a443b", "#6f675b", "#1c1914"], dark: ["#bdb5a6", "#948b7c", "#ede7da"] },
};

/** Event pulse colours are fixed (they mean something): green = checked in, blue = new QR code. */
export const PULSE_COLORS = {
  light: { checkin: "#4d7a45", qr: "#2a4778" },
  dark: { checkin: "#6aa05f", qr: "#8fa9df" },
} as const;

export const BACKDROP_INFO: Record<Backdrop, { label: string; blurb: string }> = {
  NIGHT_SKY: { label: "Night sky", blurb: "Twinkling squares and the odd shooting star. Sunlit dust in light mode." },
  MAZE: { label: "Maze + pathfinder", blurb: "A maze carves itself, a search floods it, and the shortest path lights up." },
  SAND: { label: "Pixel sand", blurb: "Coloured sand pours down, piles into dunes, then drains away." },
  STILL: { label: "Still grid", blurb: "Just the squares, no motion." },
};

/* ───────────── event pulses ─────────────
 * Any component can ask the backdrop for a pulse around an element:
 *   pulse(el, "checkin")
 * It's a DOM event, so the caller doesn't need to know whether a backdrop is mounted. */
export type PulseKind = "checkin" | "qr";
export const PULSE_EVENT = "ll:pulse";
export function pulse(el: Element | null, kind: PulseKind) {
  if (!el || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail: { rect: el.getBoundingClientRect(), kind } }));
}
