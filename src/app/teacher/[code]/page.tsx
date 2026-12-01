import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { PageFrame } from "@/components/shell/page-frame";
import { YEAR_LABEL, YEAR_WORD } from "@/lib/college";
import { db } from "@/lib/db";
import { requireTeacherSubject } from "@/lib/teacher";
import { cn } from "@/lib/utils";

export default async function ChooseYear({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { session, subject, subjects } = await requireTeacherSubject(code, `/teacher/${code}`);
  const studentsByYear = await db.section.findMany({
    select: { year: true, batches: { select: { _count: { select: { students: true } } } } },
  });
  const total = (y: number) =>
    studentsByYear.filter((s) => s.year === y).reduce((a, s) => a + s.batches.reduce((b, x) => b + x._count.students, 0), 0);

  return (
    <PageFrame
      session={session}
      trail={[...(subjects.length > 1 ? [{ label: "Subjects", href: "/teacher" }] : []), { label: subject.name }]}
      eyebrow={subject.code}
      title="Which year?"
      lead={`${subject.name} is taught in ${YEAR_LABEL(subject.year)}. Years that don't take it are greyed out.`}
    >
      <Reveal className="mx-auto grid w-full max-w-4xl grid-cols-2 gap-5 md:grid-cols-4">
        {[1, 2, 3, 4].map((y) => {
          const offered = y === subject.year;
          const inner = (
            <>
              <span className="eyebrow text-pen">{YEAR_WORD(y).toLowerCase()}</span>
              <span className="mt-auto font-display text-7xl font-semibold leading-none">{y}</span>
              <span className="mt-2 text-sm text-ink-2">{offered ? `${total(y)} students` : "not offered"}</span>
            </>
          );
          const cls = cn(
            "flex aspect-[3/4] flex-col rounded-2xl border border-ink/15 bg-paper-light p-5 shadow-card",
            offered
              ? "transition-[transform,box-shadow] duration-300 ease-[var(--ease-spring)] hover:-translate-y-2 hover:shadow-card-hover"
              : "cursor-not-allowed border-dashed opacity-45 shadow-none",
          );
          return offered ? (
            <Link key={y} href={`/teacher/${code}/${y}`} className={cls}>
              {inner}
            </Link>
          ) : (
            <div key={y} aria-disabled className={cls}>
              {inner}
            </div>
          );
        })}
      </Reveal>
    </PageFrame>
  );
}
