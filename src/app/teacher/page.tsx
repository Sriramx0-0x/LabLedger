import { ArrowRight, Flask } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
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

  const firstName = session.name.replace(/^Prof\.\s*/, "").split(" ")[0];

  return (
    <PageFrame
      session={session}
      eyebrow={`good to see you, ${firstName}`}
      title="Which lab are we opening?"
      lead="Pick a subject. You can switch any time from the trail at the top."
    >
      <Reveal className="mx-auto grid w-full max-w-3xl gap-6 sm:grid-cols-2">
        {subjects.map((s, i) => {
          const c = counts.find((x) => x.subjectId === s.id);
          return (
            <Link
              key={s.id}
              href={`/teacher/${s.code.toLowerCase()}`}
              className="group relative block rounded-r-3xl rounded-l-lg border-2 border-ink p-7 text-primary-foreground shadow-[5px_5px_0_var(--ink)] transition-[transform,box-shadow] duration-300 ease-[var(--ease-spring)] hover:-translate-y-2 hover:rotate-0 hover:shadow-[8px_10px_0_var(--ink)]"
              style={{
                background: i % 2 ? "linear-gradient(150deg,#7a3b2e,#3e1f1a)" : "linear-gradient(150deg,var(--pen-blue),#1e2a44)",
                rotate: i % 2 ? "1.2deg" : "-1.2deg",
              }}
            >
              <span aria-hidden className="absolute inset-y-0 left-0 w-4 bg-ink/30" />
              <div className="pl-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs tracking-widest text-marker">{s.code}</span>
                  <Flask size={28} weight="duotone" className="text-marker transition-transform group-hover:rotate-12" />
                </div>
                <h2 className="mt-10 font-display text-3xl font-semibold leading-tight">{s.name}</h2>
                <p className="mt-1 text-sm text-primary-foreground/75">{YEAR_LABEL(s.year)}</p>
                {(reviewsBySubject.get(s.id) ?? 0) > 0 && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-ink bg-marker px-2.5 py-0.5 text-xs font-bold text-ink">
                    👁 {reviewsBySubject.get(s.id)} {reviewsBySubject.get(s.id) === 1 ? "mark" : "marks"} to check
                  </p>
                )}
                <div className="mt-6 flex items-end justify-between border-t border-white/20 pt-4">
                  <p className="text-sm">
                    <span className="font-display text-2xl font-semibold">{c?._max.labNumber ?? 0}</span>
                    <span className="text-primary-foreground/70"> / {s.labCount} labs held</span>
                  </p>
                  <ArrowRight weight="bold" className="transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </Link>
          );
        })}
      </Reveal>
    </PageFrame>
  );
}
