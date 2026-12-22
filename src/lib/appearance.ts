/**
 * Appearance: everything a person can change about how LabLedger looks.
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
export const BACKDROPS = ["FIELD", "MARBLE", "FIGURES", "RIPPLE", "STILL"] as const;
export const PALETTES = ["INK", "OCEAN", "MINT", "SUNSET", "ORCHID", "MONO"] as const;
export const FONTS = ["ENGINEERED", "BOOKISH", "FRIENDLY", "READABLE"] as const;
export const CORNERS = ["SHARP", "SOFT", "ROUND"] as const;
export const STRENGTHS = ["QUIET", "NORMAL", "VIVID"] as const;
export const TEXT_SIZES = ["NORMAL", "LARGE"] as const;

const Choices = z.object({
  theme: z.enum(THEMES),
  backdrop: z.enum(BACKDROPS),
  palette: z.enum(PALETTES),
  font: z.enum(FONTS),
  corners: z.enum(CORNERS),
  strength: z.enum(STRENGTHS), // how strongly the background shows
  textSize: z.enum(TEXT_SIZES),
  pulses: z.boolean(),
});
export type Appearance = z.infer<typeof Choices>;
export type ThemePref = Appearance["theme"];
export type Backdrop = Appearance["backdrop"];
export type PaletteName = Appearance["palette"];
export type FontName = Appearance["font"];
export type Corners = Appearance["corners"];
export type Strength = Appearance["strength"];
export type TextSize = Appearance["textSize"];

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "DARK",
  backdrop: "FIELD",
  palette: "INK",
  font: "BOOKISH",
  corners: "SOFT",
  strength: "NORMAL",
  textSize: "NORMAL",
  pulses: true,
};

/** What the browser may send. `.strict()`: unknown keys are refused, not silently dropped. */
export const AppearanceInput = Choices.partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to save");
export type AppearanceInput = z.infer<typeof AppearanceInput>;

/**
 * Who is looking.
 *   student → everything (saved on their account)
 *   staff   → colours and light/dark only (saved on their device); the background stays calm
 *   guest   → light/dark only
 */
export type Audience = "student" | "staff" | "guest";

/** What saveAppearance accepts from people who aren't students. */
export const DEVICE_KEYS: Record<Exclude<Audience, "student">, readonly (keyof Appearance)[]> = {
  staff: ["theme", "palette"],
  guest: ["theme"],
};

/** Light/dark for people without a student profile (teachers, admin, signed out), on that device.
 *  Students' choices live on their account instead. */
export const THEME_COOKIE = "ll_theme";

/** Teachers' and admins' colour choice, on their own device (they have no preference row). */
export const PALETTE_COOKIE = "ll_palette";

/** Staff colours until they pick their own; signed-out visitors always get these. */
export const STAFF_PALETTE: PaletteName = "INK";

/**
 * The palette to tint the page with (`<html data-palette>`), or undefined for the
 * neutral staff look. Students always tint. Staff tint only once they've picked a
 * set other than the default, so a teacher who never opens Settings sees exactly
 * the look they had before.
 */
export function pageTint(a: { audience: Audience; palette: PaletteName }): PaletteName | undefined {
  if (a.audience === "student") return a.palette;
  if (a.audience === "staff" && a.palette !== STAFF_PALETTE) return a.palette;
  return undefined;
}

/**
 * Every attribute the look puts on <html>; the stylesheets key off these.
 * Used by the server for the first paint and by AppearanceProvider when a choice changes.
 * "System" can only be resolved in the browser, so the server leaves data-theme out and
 * theme.ts fills it in before the first paint.
 */
export function htmlAttrs(a: Appearance & { audience: Audience }, resolved?: "light" | "dark") {
  return {
    "data-audience": a.audience,
    "data-theme-pref": a.theme,
    "data-theme": a.theme === "SYSTEM" ? resolved : a.theme.toLowerCase(),
    "data-palette": pageTint(a),
    "data-font": a.font,
    "data-corners": a.corners,
    "data-text": a.textSize,
  };
}

/* ───────────── backdrop palettes ─────────────
 * Three colours each: [main, second, highlight]. Separate light and dark sets,
 * because a colour that glows on dark paper can vanish on light paper.
 * The background is decoration (drawn faintly, never behind card text), so the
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

/** Event pulse colours are fixed (they mean something): green = checked in, blue = new QR code, gold = a book opened. */
export const PULSE_COLORS = {
  light: { checkin: "#4d7a45", qr: "#2a4778", open: "#a8741f" },
  dark: { checkin: "#6aa05f", qr: "#8fa9df", open: "#e0ac60" },
} as const;

/* ───────────── what the settings screen says about each choice ───────────── */
type Info<K extends string> = Record<K, { label: string; blurb: string }>;

export const FONT_INFO: Info<FontName> = {
  ENGINEERED: { label: "Engineered", blurb: "Wide, precise letters, like the labels on lab equipment." },
  BOOKISH: { label: "Classic", blurb: "Roman letters, like words carved in stone." },
  FRIENDLY: { label: "Playful", blurb: "Bouncy letters, like an old record cover." },
  READABLE: { label: "Easy reading", blurb: "Letters drawn so that similar ones, like I, l and 1, are hard to mix up." },
};
export const CORNERS_INFO: Info<Corners> = {
  SHARP: { label: "Sharp", blurb: "Square corners on cards and buttons." },
  SOFT: { label: "Soft", blurb: "Slightly rounded corners." },
  ROUND: { label: "Round", blurb: "Very rounded corners." },
};
export const TEXT_SIZE_INFO: Info<TextSize> = {
  NORMAL: { label: "Normal", blurb: "The standard text size." },
  LARGE: { label: "Large", blurb: "Bigger text on every page." },
};

/* ───────────── event pulses ─────────────
 * Any component can ask the backdrop for a pulse around an element:
 *   pulse(el, "checkin")
 * It's a DOM event, so the caller doesn't need to know whether a backdrop is mounted. */
export type PulseKind = keyof typeof PULSE_COLORS.dark;
export const PULSE_EVENT = "ll:pulse";
export function pulse(el: Element | null, kind: PulseKind) {
  if (!el || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail: { rect: el.getBoundingClientRect(), kind } }));
}
