import { Code } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { PageFrame } from "@/components/shell/page-frame";
import { buttonVariants } from "@/components/ui/button";
import { YEAR_LABEL } from "@/lib/college";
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
      title={subject.name}
      lead={`Taught in ${YEAR_LABEL(subject.year)}. The other years don't take this subject.`}
      actions={
        <Link href={`/teacher/${code}/problems`} className={buttonVariants({ variant: "outline", size: "lg" })}>
          <Code weight="bold" aria-hidden /> Lab programs (C)
        </Link>
      }
    >
      <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((y) => {
          const offered = y === subject.year;
          const inner = (
            <>
              <span className="text-lg font-bold">{YEAR_LABEL(y)}</span>
              <span className="mt-1 text-sm text-ink-2">{offered ? `${total(y)} students` : "Not taught"}</span>
            </>
          );
          const cls = cn(
            "flex flex-col rounded-lg border px-4 py-4",
            offered
              ? "border-pen bg-paper-light shadow-[inset_0_-3px_0_var(--pen-blue)] transition-colors hover:bg-paper-deep/60"
              : "cursor-not-allowed border-dashed border-rule-strong text-ink-3",
          );
          return offered ? (
            <Link key={y} href={`/teacher/${code}/${y}`} className={cls}>
              {inner}
            </Link>
          ) : (
            <div key={y} aria-disabled data-quiet className={cls}>
              {inner}
            </div>
          );
        })}
      </div>
    </PageFrame>
  );
}
