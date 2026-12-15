import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/shell/page-frame";
import { YEAR_LABEL } from "@/lib/college";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/teacher";

export const metadata: Metadata = { title: "Your subjects" };

export default async function TeacherHome() {
  const { session, subjects, teacher } = await requireTeacher("/teacher");
  if (subjects.length === 1 && subjects[0]) redirect(`/teacher/${subjects[0].code.toLowerCase()}`);

  const toCheck = await db.sheet.groupBy({
    by: ["entryId"],
    where: { status: "NEEDS_REVIEW", entry: { session: { teacherId: teacher.id } } },
    _count: true,
  });
  const reviewsBySubject = new Map<string, number>();
  if (toCheck.length) {
    const entries = await db.labEntry.findMany({
      where: { id: { in: toCheck.map((t) => t.entryId) } },
      select: { id: true, session: { select: { subjectId: true } } },
    });
    for (const t of toCheck) {
      const subj = entries.find((e) => e.id === t.entryId)?.session.subjectId;
      if (subj) reviewsBySubject.set(subj, (reviewsBySubject.get(subj) ?? 0) + t._count);
    }
  }

  const counts = await db.labSession.groupBy({
    by: ["subjectId"],
    where: { teacherId: teacher.id },
    _max: { labNumber: true },
    _count: true,
  });

  return (
    <PageFrame session={session} title="Your subjects" lead="Open a subject to pick the year and batch.">
      {subjects.length === 0 && (
        <p className="max-w-[60ch] rounded-lg border border-rule bg-paper-light p-5 text-ink-2">
          No subjects are assigned to you yet. Ask the admin to add you to a subject.
        </p>
      )}
      <ul
        hidden={subjects.length === 0}
        className="max-w-4xl divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-paper-light"
      >
        {subjects.map((s) => {
          const held = counts.find((x) => x.subjectId === s.id)?._max.labNumber ?? 0;
          const reviews = reviewsBySubject.get(s.id) ?? 0;
          return (
            <li key={s.id}>
              <Link
                href={`/teacher/${s.code.toLowerCase()}`}
                className="group grid grid-cols-1 items-center gap-x-8 gap-y-3 px-5 py-5 transition-colors hover:bg-paper-deep/60 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6"
              >
                <span className="min-w-0">
                  <span className="block text-xl font-bold text-ink group-hover:text-pen sm:text-2xl">{s.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.9375rem] text-ink-2">
                    <span className="font-mono text-sm">{s.code}</span>
                    <span>{YEAR_LABEL(s.year)}</span>
                    {reviews > 0 && (
                      <span className="rounded-md bg-marker/70 px-2 py-0.5 text-sm font-semibold text-ink">
                        {reviews} {reviews === 1 ? "mark" : "marks"} to check
                      </span>
                    )}
                  </span>
                </span>
                <LabsHeld held={held} total={s.labCount} />
              </Link>
            </li>
          );
        })}
      </ul>
    </PageFrame>
  );
}

/** One square per lab: filled once it has been held. Same squares as the background. */
function LabsHeld({ held, total }: { held: number; total: number }) {
  return (
    <span className="block">
      <span aria-hidden className="flex gap-[3px]">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i < held ? "size-3.5 bg-pen" : "size-3.5 border border-rule-strong"} />
        ))}
      </span>
      <span className="mt-1.5 block text-sm text-ink-2">
        {held} of {total} labs held
      </span>
    </span>
  );
}
