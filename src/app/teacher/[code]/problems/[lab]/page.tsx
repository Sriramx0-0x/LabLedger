import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/shell/page-frame";
import { ProblemEditor } from "@/components/teacher/problem-editor";
import { db } from "@/lib/db";
import { requireTeacherSubject } from "@/lib/teacher";

export const metadata: Metadata = { title: "Edit lab program" };

export default async function EditProblemPage({ params }: { params: Promise<{ code: string; lab: string }> }) {
  const { code, lab } = await params;
  const labNumber = Number(lab);
  const { session, subject, subjects } = await requireTeacherSubject(code, `/teacher/${code}/problems/${lab}`);
  if (!Number.isInteger(labNumber) || labNumber < 1 || labNumber > subject.labCount) notFound();

  // teacher of this subject (checked above): the app role sees every test, hidden ones included
  const problem = await db.labProblem.findUnique({
    where: { subjectId_labNumber: { subjectId: subject.id, labNumber } },
    include: { tests: { orderBy: { position: "asc" } }, _count: { select: { submissions: true } } },
  });

  return (
    <PageFrame
      session={session}
      wide
      trail={[
        ...(subjects.length > 1 ? [{ label: "Subjects", href: "/teacher" }] : []),
        { label: subject.name, href: `/teacher/${code}` },
        { label: "Lab programs", href: `/teacher/${code}/problems` },
        { label: `Lab ${labNumber}` },
      ]}
      title={problem ? `Lab ${labNumber}: ${problem.title}` : `Lab ${labNumber}: new program`}
      lead={
        problem && problem._count.submissions > 0
          ? `${problem._count.submissions} submits so far. If you change the tests or marking now, marks already given stay as they were.`
          : "Write the task, give students a few examples, and add hidden tests: those decide the mark."
      }
    >
      <ProblemEditor
        subjectId={subject.id}
        labNumber={labNumber}
        maxMark={subject.maxMark}
        initial={
          problem
            ? {
                title: problem.title,
                statement: problem.statement,
                starterCode: problem.starterCode,
                timeLimitMs: problem.timeLimitMs,
                formatCredit: problem.formatCredit,
                partialCredit: problem.partialCredit,
                warningPenalty: problem.warningPenalty,
                published: problem.published,
                tests: problem.tests.map((t) => ({ input: t.input, expected: t.expected, visible: t.visible, weight: t.weight })),
              }
            : null
        }
      />
    </PageFrame>
  );
}
