"use server";
import { z } from "zod";
import { asStudent, type StudentTx } from "@/lib/db";
import { hit, RULES } from "@/lib/rate-limit";
import { requireRole } from "@/lib/session";
import { Id, IsoDate } from "@/lib/validation";

const NoteInput = z.object({
  date: IsoDate,
  text: z.string().trim().min(1, "Write something first").max(280, "Keep it under 280 characters"),
});

/** Run as the signed-in student's database role: RLS limits every query to their own rows. */
async function withStudent<T>(fn: (tx: StudentTx, student: { id: string }) => Promise<T>) {
  const session = await requireRole("STUDENT");
  return asStudent(session.userId, async (tx) => {
    const student = await tx.student.findUnique({ where: { userId: session.userId }, select: { id: true } });
    if (!student) throw new Error("No student profile");
    return fn(tx, student);
  });
}

export type NoteResult = { ok: true; note: { id: string; date: string; text: string } } | { ok: false; error: string };

export async function addNote(date: string, text: string): Promise<NoteResult> {
  const parsed = NoteInput.safeParse({ date, text });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid note" };
  return withStudent(async (tx, student) => {
    if (!hit(`notes:${student.id}`, RULES.notes).ok) return { ok: false, error: "Slow down a little, then try again." };
    const count = await tx.studentNote.count({ where: { studentId: student.id, date: parsed.data.date } });
    if (count >= 10) return { ok: false, error: "That day already has 10 notes" };
    const note = await tx.studentNote.create({ data: { studentId: student.id, ...parsed.data } });
    return { ok: true, note: { id: note.id, date: note.date, text: note.text } };
  });
}

export async function deleteNote(rawId: string): Promise<{ ok: boolean }> {
  const id = Id.safeParse(rawId);
  if (!id.success) return { ok: false };
  return withStudent(async (tx, student) => {
    // Scoped to the owner twice: here, and by RLS in the database.
    const r = await tx.studentNote.deleteMany({ where: { id: id.data, studentId: student.id } });
    return { ok: r.count === 1 };
  });
}
