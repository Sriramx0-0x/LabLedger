import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/shell/page-frame";
import { ProblemImport } from "@/components/teacher/problem-import";
import { db } from "@/lib/db";
import { requireTeacherSubject } from "@/lib/teacher";

export const metadata: Metadata = { title: "Lab programs" };

export default async function ProblemsPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { session, subject, subjects } = await requireTeacherSubject(code, `/teacher/${code}/problems`);

  const problems = await db.labProblem.findMany({
    where: { subjectId: subject.id },
    select: {
      labNumber: true,
      title: true,
      published: true,
      _count: { select: { submissions: true } },
      tests: { select: { visible: true } },
    },
  });
  const byLab = new Map(problems.map((p) => [p.labNumber, p]));

  return (
    <PageFrame
      session={session}
      trail={[
        ...(subjects.length > 1 ? [{ label: "Subjects", href: "/teacher" }] : []),
        { label: subject.name, href: `/teacher/${code}` },
        { label: "Lab programs" },
      ]}
      title="Lab programs"
      lead={`The C problem for each lab of ${subject.name}. Students see one only after you publish it.`}
      actions={<ProblemImport subjectId={subject.id} />}
    >
      <ul className="max-w-4xl divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-paper-light">
        {Array.from({ length: subject.labCount }, (_, i) => i + 1).map((lab) => {
          const p = byLab.get(lab);
          const hidden = p?.tests.filter((t) => !t.visible).length ?? 0;
          const shown = (p?.tests.length ?? 0) - hidden;
          return (
            <li key={lab}>
              <Link
                href={`/teacher/${code}/problems/${lab}`}
                className="group flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-4 transition-colors hover:bg-paper-deep/60"
              >
                <span className="w-14 shrink-0 font-semibold text-ink-2">Lab {lab}</span>
                <span
                  className={
                    p ? "min-w-0 flex-1 font-semibold text-ink group-hover:text-pen" : "min-w-0 flex-1 text-ink-3 group-hover:text-pen"
                  }
                >
                  {p ? p.title : "No program yet. Add one"}
                </span>
                {p && (
                  <>
                    <span className="text-sm text-ink-2">
                      {shown} {shown === 1 ? "example" : "examples"}, {hidden} hidden
                    </span>
                    <span className="text-sm text-ink-2">{p._count.submissions} submits</span>
                    <span
                      className={
                        p.published
                          ? "rounded-md bg-moss/15 px-2 py-0.5 text-sm font-semibold text-moss"
                          : "rounded-md bg-paper-deep px-2 py-0.5 text-sm font-semibold text-ink-2"
                      }
                    >
                      {p.published ? "Published" : "Draft"}
                    </span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <details className="mt-8 max-w-4xl rounded-lg border border-rule bg-paper-light p-5">
        <summary className="cursor-pointer font-semibold">What the import file looks like</summary>
        <p className="mt-2 text-ink-2">
          A JSON file for one subject. Importing replaces the problems for the labs it lists and leaves the others alone. If anything in it
          is wrong, nothing is imported.
        </p>
        <pre className="mt-3 overflow-auto rounded-md bg-paper p-3 font-mono text-sm">{`{
  "subject": "${subject.code}",
  "problems": [
    {
      "labNumber": 8,
      "title": "Sum of digits",
      "statement": "Read a whole number n and print the sum of its digits.",
      "starterCode": "#include <stdio.h>\\n\\nint main(void) {\\n    return 0;\\n}\\n",
      "timeLimitMs": 2000,
      "published": true,
      "tests": [
        { "input": "1234", "expected": "10", "visible": true },
        { "input": "0", "expected": "0" },
        { "input": "99999", "expected": "45" }
      ]
    }
  ]
}`}</pre>
        <p className="mt-2 text-sm text-ink-2">
          Tests without "visible": true are hidden: students never see them, and they decide the mark.
        </p>
      </details>
    </PageFrame>
  );
}
