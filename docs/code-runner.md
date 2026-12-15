# The C program runner

Each lab can have a C problem. Students write code in the app, **Run** it against
the visible examples as often as they like, and **Submit** it for the code mark
out of 5, judged on hidden tests with the marking rubric below. They get **3 submits
per lab, and the best one counts**. A submit that doesn't compile isn't counted. The code mark is a
third component beside the record and test-paper marks, so it's part of each lab's
average.

Teachers write problems under **Subject → Lab programs**, or import a JSON file
(the format is shown on that page). "Check the tests with your own answer" runs a
model solution against every test before students see it.

## How a submit is marked (the rubric)

Each hidden test is judged by how serious the mistake was (`gradeTest` in
`src/lib/runner/judge.ts`). The percentages are set per problem by the teacher;
defaults in brackets.

| Mistake | Example | Keeps of that test |
| --- | --- | --- |
| None | output matches (trailing spaces and blank lines forgiven) | 100% |
| Formatting only | `sum=6` for `Sum = 6`; `6` without the label; an extra `Enter a number:` prompt; `3.140000` for `3.14` | format credit (75%) |
| Partly right | 2 of 4 expected lines right, in order | partial credit × lines right (50% × 2/4 = 25%) |
| Wrong answer | `7` for `6`; `NO` for `YES` | 0 |
| Crash / time-out | segfault, divide by zero, endless loop | 0 |

"Formatting only" needs the numbers to match exactly, in order, and the words to
differ only by being added or left out, never swapped (so `NO 3` for `YES 3` is
wrong, not formatting). Extra text is treated like a prompt and forgiven at the
format rate: the teacher can adjust if it was junk.

Mark = 5 × (Σ weight × kept) / (Σ weight), then the warning penalty (10%) comes off
if gcc printed warnings, rounded to one decimal. Each test has a weight from 1 to 10.

**Teacher review.** From a student's lab cell, *See their C program* opens
`/teacher/session/[id]/code/[studentId]`: every submit's code, each hidden test's
mistake with the input, expected output and what the program printed. The teacher
can set the mark by hand (reason required, saved in the audit log). A hand-set mark
isn't replaced by later submits (`LabEntry.codeMarkByTeacher`). *Go back to the
automatic mark* restores the best submit. What the program printed on hidden tests
is stored for this review, capped at 2 KB a test, and never sent to the student.

## Where the pieces are

| Piece | File |
| --- | --- |
| Sandbox image (gcc on Alpine) | `runner/Containerfile`, `runner/run.sh` |
| Starting a container, limits, queue | `src/lib/runner/podman.ts` |
| Parsing output, comparing, marks | `src/lib/runner/judge.ts` |
| Student Run / Submit | `src/app/actions/code.ts` |
| Teacher save / import / check | `src/app/actions/problems.ts` |
| Tables, RLS, triggers | `prisma/schema.prisma`, `prisma/sql/rls.sql`, `prisma/sql/audit.sql` |

## Security model

Students' code is untrusted. Each run gets a throwaway container with no network,
a read-only filesystem, a non-root user with no capabilities, and caps on memory
(256 MB), processes (64), CPU, file size and run time. The run sees only its own
`main.c` and inputs, mounted read-only. Expected outputs never enter the container.

Hidden tests are readable only by the app's database role, and only the Submit
action reads them. Row-level security stops the student role from reading them at
all. Replies say which tests passed, never what they contain. Attempts are
insert-only and capped at 5 in the database itself.

Covered by `tests/unit/judge.test.ts` and `tests/integration/code.test.ts`.

## Setting it up on a server

1. Install rootless **podman** for the user that runs the app (Fedora, RHEL and
   Ubuntu 22.04+ ship it).
2. Build the image once on that server: `pnpm runner:build`.
3. Optional settings in `.env`:
   - `RUNNER_CONCURRENCY` (default `2`): runs at the same time. Each one uses up to
     one CPU core and 256 MB, so allow about 1 per spare core.
   - `RUNNER_IMAGE` (default `localhost/labledger-c-runner:1`).
   - `RUNNER_PODMAN` (default `podman`): path to the binary.
4. Check it: sign in as a teacher, open a lab program and press "Run my answer
   on all tests".

If podman is missing or the image isn't built, students see "The code runner isn't
available right now". Nothing is graded, and no attempt is used.
