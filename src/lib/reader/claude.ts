import "server-only";
/**
 * Claude vision as the independent second reader. It never decides anything:
 * it reports exactly what is written, and decide.ts compares it with Document AI.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { parseMark } from "./decide";
import type { Field, Reading, SheetKind } from "./types";

export const claudeConfigured = Boolean(process.env.ANTHROPIC_API_KEY);

const RecordOut = z.object({
  table_found: z.boolean().describe("True if the photo shows the index table of a lab record book"),
  rows: z
    .array(
      z.object({
        lab_number_text: z.string().describe("Exactly what is written in the Lab no column of this row"),
        mark_text: z.string().describe("Exactly what is written in the Marks column of this row; empty string if blank"),
        confidence: z.number().min(0).max(1).describe("How sure you are of BOTH values in this row"),
        overwrite: z
          .boolean()
          .describe("True if the mark shows any overwriting, correction, strike-through or a digit written over another"),
      }),
    )
    .describe("Every row of the table, top to bottom"),
});

const TestOut = z.object({
  lab_number_text: z.string().describe("The lab number written at the top middle of the sheet, exactly as written; empty if none"),
  lab_confidence: z.number().min(0).max(1),
  usn_text: z.string().describe("The USN written at the top right, exactly as written; empty if none"),
  usn_confidence: z.number().min(0).max(1),
  mark_text: z.string().describe("The number written inside the circle at the top right, exactly as written; empty if none"),
  mark_confidence: z.number().min(0).max(1),
  mark_overwrite: z.boolean().describe("True if the circled mark shows any overwriting, correction or a digit written over another"),
});

const SYSTEM =
  "You transcribe handwritten marks from photos of college lab sheets for a grading system where mistakes affect students. " +
  "Report exactly what is written. Never infer, round, correct or guess a value you cannot see clearly. " +
  "If anything about a value is unclear, give a low confidence. If a digit may have been changed after it was written, mark it as overwritten.";

const PROMPT: Record<SheetKind, string> = {
  RECORD:
    "This is the INDEX page of a lab record book: a table with columns Lab no, Lab name, Start date, End date, Marks, Signature. " +
    "For every row, transcribe only the Lab no and the Marks cell. Marks are whole numbers from 0 to 5.",
  TEST:
    "This is an A4 lab test sheet. The lab number is written at the top middle. At the top right, the student's USN (like 1LL26CS001) " +
    "and the mark, a whole number from 0 to 5 written inside a drawn circle. Transcribe those three values.",
};

let client: Anthropic | null = null;

export async function readWithClaude(
  image: Buffer,
  mediaType: "image/jpeg" | "image/png",
  kind: SheetKind,
  maxMark: number,
): Promise<Reading> {
  client ??= new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    { type: "image", source: { type: "base64", media_type: mediaType, data: image.toString("base64") } },
    { type: "text", text: PROMPT[kind] },
  ];
  const common = {
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default" as const,
    system: SYSTEM,
    messages: [{ role: "user" as const, content }],
  };

  if (kind === "RECORD") {
    const res = await client.beta.messages.parse({ ...common, output_config: { effort: "high", format: zodOutputFormat(RecordOut) } });
    if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error("no structured reading");
    const out = res.parsed_output;
    return {
      reader: "claude",
      kind: "RECORD",
      tableFound: out.table_found,
      rows: out.rows.map((r) => {
        const lab = /^\D*(\d{1,2})\D*$/.exec(r.lab_number_text.trim());
        return {
          lab: { value: lab ? Number(lab[1]) : null, raw: r.lab_number_text, confidence: r.confidence },
          mark: { value: parseMark(r.mark_text, maxMark), raw: r.mark_text, confidence: r.confidence, overwrite: r.overwrite },
        };
      }),
    };
  }

  const res = await client.beta.messages.parse({ ...common, output_config: { effort: "high", format: zodOutputFormat(TestOut) } });
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error("no structured reading");
  const o = res.parsed_output;
  const labNum = /^\D*(\d{1,2})\D*$/.exec(o.lab_number_text.trim());
  const usn: Field<string> = {
    value: o.usn_text.trim() ? o.usn_text.toUpperCase().replace(/\s/g, "") : null,
    raw: o.usn_text,
    confidence: o.usn_confidence,
  };
  return {
    reader: "claude",
    kind: "TEST",
    lab: { value: labNum ? Number(labNum[1]) : null, raw: o.lab_number_text, confidence: o.lab_confidence },
    usn,
    mark: { value: parseMark(o.mark_text, maxMark), raw: o.mark_text, confidence: o.mark_confidence, overwrite: o.mark_overwrite },
  };
}
