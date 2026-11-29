import type { Stream } from "@prisma/client";

export const STREAM_LABEL: Record<Stream, string> = { CSE: "CSE", CSE_AIML: "CSE · AI & ML" };
export const STREAM_SLUG: Record<Stream, string> = { CSE: "cse", CSE_AIML: "aiml" };

export const YEAR_LABEL = (y: number) => ["", "1st year", "2nd year", "3rd year", "4th year"][y] ?? `Year ${y}`;
export const YEAR_WORD = (y: number) => ["", "First", "Second", "Third", "Fourth"][y] ?? String(y);

export function batchLabel(b: { number: number; section: { name: string; stream: Stream; year: number } }) {
  return `${STREAM_LABEL[b.section.stream]} ${b.section.name} · Batch ${b.number}`;
}
