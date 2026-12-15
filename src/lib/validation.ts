/**
 * Input validation: the shapes we accept from the browser.
 *
 * Everything that crosses the trust boundary (form fields, URL params, JSON,
 * CSV cells) is parsed with one of these zod schemas BEFORE it reaches the
 * database or any business logic. Anything that doesn't match is refused.
 *
 * Why a shared file: "what is a valid id / mark / date" is decided once, so no
 * route can quietly accept something looser than the rest.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

/** Database ids (cuid). Letters, digits, - and _ only; short. Blocks junk and giant strings early. */
export const Id = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Bad id");

/** A mark typed by a person: a whole number, no "1e0", "0x3", "2.5", " 3 " tricks. Range is checked per subject. */
export const MarkText = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, "Marks are whole numbers")
  .transform(Number);

/** The code mark can be fractional (4 of 6 tests passed = 3.3): up to 3 digits and one decimal place, nothing else. */
export const CodeMarkText = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d)?$/, "Use a number like 4 or 3.5")
  .transform(Number);

/** The parser for a given mark field. */
export const markTextFor = (field: string) => (field === "codeMark" ? CodeMarkText : MarkText);

/** An optional mark from a form field: "" means "no mark". */
export const OptionalMark = z.union([z.literal(""), MarkText]).transform((v) => (v === "" ? null : v));

/** A real calendar date as YYYY-MM-DD (rejects 2026-02-31). */
export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Bad date")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Bad date");

export const SheetKind = z.enum(["RECORD", "TEST"]);

/** Route params like /api/sheets/[id] */
export const IdParams = z.object({ id: Id });

/**
 * Parse input inside an API route. Returns the data, or a ready 400 response.
 *   const v = parseOr400(Schema, input); if (v instanceof NextResponse) return v;
 */
export function parseOr400<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> | NextResponse {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  return NextResponse.json({ error: r.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
}

/** Only the fields we expect from a FormData: never Object.fromEntries the whole thing into the DB. */
export function formFields(form: FormData, keys: readonly string[]) {
  const out: Record<string, FormDataEntryValue | undefined> = {};
  for (const k of keys) out[k] = form.get(k) ?? undefined;
  return out;
}
