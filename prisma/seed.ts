import { execSync } from "node:child_process";
/**
 * DEMO SEED: every name, USN and mark here is fake.
 * Replace with the real roster before launch (see docs/product.md → "Going live").
 *
 * It deletes everything first, so it refuses to run on anything but demo data (prisma/demo.ts has
 * that check and the demo logins).
 */

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient, type Stream } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ProblemFile } from "../src/lib/problems";
import { DEMO, refuseToWipe } from "./demo";

// The seed wipes and rebuilds data, so it runs as the OWNER (the app's own role can't).
const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set (see .env.example)");
const db = new PrismaClient({ datasourceUrl: url });

const STREAMS: { stream: Stream; sections: string[]; code: string }[] = [
  { stream: "CSE", sections: ["A", "B", "C", "D", "E", "F", "G", "H"], code: "CS" },
  { stream: "CSE_AIML", sections: ["A", "B"], code: "CI" },
];
const STUDENTS_PER_BATCH = 10;
const COMPLETED_LABS = 7;

const FIRST = [
  "Aarav",
  "Diya",
  "Kabir",
  "Meera",
  "Rohan",
  "Ananya",
  "Vihaan",
  "Ishita",
  "Arjun",
  "Saanvi",
  "Nikhil",
  "Tara",
  "Dev",
  "Kavya",
  "Rahul",
  "Nisha",
  "Aditya",
  "Pooja",
  "Siddharth",
  "Riya",
  "Varun",
  "Sneha",
  "Karthik",
  "Lavanya",
  "Pranav",
  "Shreya",
  "Yash",
  "Divya",
  "Manav",
  "Harini",
];
const LAST = [
  "Rao",
  "Sharma",
  "Iyer",
  "Gowda",
  "Nair",
  "Patil",
  "Reddy",
  "Shetty",
  "Kulkarni",
  "Menon",
  "Hegde",
  "Bhat",
  "Joshi",
  "Pillai",
  "Das",
];

// Deterministic PRNG so the demo looks the same on every reset.
let seed = 42;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)] as T;

/**
 * Demo calendar: labs run weekly from the week of 28 Sep 2026, skipping two
 * holiday weeks (Dussehra, Deepavali). That is why Lab 4 isn't 4 weeks in.
 */
const TERM_WEEKS = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-26", "2026-11-02", "2026-11-16", "2026-11-23"];
function labWhen(lab: number, weekday: number) {
  const monday = new Date(`${TERM_WEEKS[lab - 1]}T00:00:00+05:30`);
  const day = new Date(monday.getTime() + (weekday - 1) * 86_400_000);
  const openedAt = new Date(day.getTime() + 14 * 3_600_000); // 2 pm IST
  return { openedAt, lastHeartbeat: openedAt, closedAt: new Date(openedAt.getTime() + 2 * 3_600_000) };
}

/** Each fake student gets a "profile" so the analytics have real shape. */
function markFor(profile: number, maxMark: number) {
  // profile 0 = struggling, 1 = average, 2 = strong, 3 = perfect
  if (profile === 3) return maxMark;
  const base = [1.6, 3.2, 4.3][profile] ?? 3;
  const v = base + (rand() - 0.5) * 1.6;
  // marks are whole numbers (same rule as src/lib/validation.ts MarkText)
  return Math.max(0, Math.min(maxMark, Math.round(v)));
}

// Tables whose rows the database protects with triggers (prisma/sql/audit.sql).
const PROTECTED = ['"MarkEdit"', '"AuditEvent"', '"LabEntry"'];

async function main(url: string) {
  await refuseToWipe(db, url);
  // Make sure the database rules exist (safe to re-run), so dev and tests always run with them.
  execSync("pnpm -s db:sql", { stdio: "inherit" });

  // Wiping demo data deletes audit rows, which the triggers rightly refuse. Only the table
  // OWNER may switch user triggers off; the app's own DB role can't (see step 9: RLS + app role).
  // Inside one transaction, so the triggers are back on even if the wipe fails.
  await db.$transaction([
    ...PROTECTED.map((t) => db.$executeRawUnsafe(`ALTER TABLE ${t} DISABLE TRIGGER USER`)),
    db.auditEvent.deleteMany(),
    db.studentNote.deleteMany(),
    db.labSlot.deleteMany(),
    db.markEdit.deleteMany(),
    db.sheet.deleteMany(),
    db.codeSubmission.deleteMany(),
    db.problemTest.deleteMany(),
    db.labProblem.deleteMany(),
    db.labEntry.deleteMany(),
    db.labSession.deleteMany(),
    db.student.deleteMany(),
    db.batch.deleteMany(),
    db.section.deleteMany(),
    db.teacherSubject.deleteMany(),
    db.labProgram.deleteMany(),
    db.subject.deleteMany(),
    db.teacher.deleteMany(),
    db.user.deleteMany(),
    ...PROTECTED.map((t) => db.$executeRawUnsafe(`ALTER TABLE ${t} ENABLE TRIGGER USER`)),
  ]);

  const subjects = await Promise.all([
    db.subject.create({ data: { code: "BCS103", name: "C Programming Lab", year: 1, labCount: 12 } }),
    db.subject.create({ data: { code: "BCS304", name: "Data Structures Lab", year: 2, labCount: 12 } }),
  ]);
  for (const s of subjects) {
    await db.labProgram.createMany({
      data: Array.from({ length: s.labCount }, (_, i) => ({
        subjectId: s.id,
        labNumber: i + 1,
        title: `${s.name.split(" ")[0]} program ${i + 1}`,
      })),
    });
  }

  const teacherUser = await db.user.create({
    data: {
      loginId: DEMO.teacher.loginId,
      name: "Prof. Lakshmi Varadan",
      role: "TEACHER",
      passwordHash: await bcrypt.hash(DEMO.teacher.password, 10),
      mustChangePassword: false, // demo only: real accounts start with true
      teacher: { create: { subjects: { create: subjects.map((s) => ({ subjectId: s.id })) } } },
    },
    include: { teacher: true },
  });
  const teacherId = teacherUser.teacher!.id;

  const studentHash = await bcrypt.hash(DEMO.student.password, 10);

  for (const year of [1, 2, 3, 4]) {
    const admit = String(27 - year).padStart(2, "0");
    const subject = subjects.find((s) => s.year === year);
    for (const { stream, sections, code } of STREAMS) {
      let roll = 1;
      for (const name of sections) {
        const section = await db.section.create({ data: { stream, year, name } });
        for (const number of [1, 2]) {
          const batch = await db.batch.create({ data: { sectionId: section.id, number } });
          const students = [];
          for (let i = 0; i < STUDENTS_PER_BATCH; i++) {
            const usn = `1LL${admit}${code}${String(roll++).padStart(3, "0")}`;
            const isDemo = usn === DEMO.student.loginId;
            const fullName = isDemo ? "Aarav Krishnan" : `${pick(FIRST)} ${pick(LAST)}`;
            students.push(
              await db.student.create({
                data: {
                  usn,
                  name: fullName,
                  batch: { connect: { id: batch.id } },
                  ...(isDemo && {
                    user: {
                      create: {
                        loginId: usn,
                        name: fullName,
                        role: "STUDENT" as const,
                        passwordHash: studentHash,
                        mustChangePassword: false,
                      },
                    },
                  }),
                },
              }),
            );
          }

          if (!subject) continue;
          // Each batch has one weekly lab day (Mon–Fri), 2–4 pm.
          const weekday = ((sections.indexOf(name) * 2 + number - 1) % 5) + 1;
          await db.labSlot.create({
            data: { batchId: batch.id, subjectId: subject.id, weekday, start: "14:00", end: "16:00", room: `Lab ${2 + (number % 3)}` },
          });
          const profiles = new Map(students.map((s, i) => [s.id, i === 0 ? 2 : i === 1 ? 3 : i === 2 ? 0 : Math.floor(rand() * 3)]));
          for (let lab = 1; lab <= COMPLETED_LABS; lab++) {
            const session = await db.labSession.create({
              data: {
                subjectId: subject.id,
                batchId: batch.id,
                labNumber: lab,
                teacherId,
                status: "CLOSED",
                secret: randomBytes(32).toString("hex"),
                ...labWhen(lab, weekday),
              },
            });
            await db.labEntry.createMany({
              data: students.map((s) => {
                const p = profiles.get(s.id) ?? 1;
                const present = p === 3 || rand() > (p === 0 ? 0.25 : 0.07);
                const m = () => (present ? markFor(p, subject.maxMark) : null);
                return {
                  sessionId: session.id,
                  studentId: s.id,
                  present,
                  scannedAt: present ? labWhen(lab, weekday).openedAt : null,
                  recordMark: m(),
                  testMark: m(),
                  portalMark1: m(),
                  portalMark2: m(),
                };
              }),
            });
          }
        }
      }
    }
  }

  const demo = await db.student.findUnique({ where: { usn: DEMO.student.loginId } });
  if (demo) {
    await db.studentNote.createMany({
      data: [
        { studentId: demo.id, date: "2026-11-12", text: "Revise pointers + bring record for signature" },
        { studentId: demo.id, date: "2026-12-03", text: "Lab 9: file handling. Practise fopen/fprintf" },
        { studentId: demo.id, date: "2026-12-03", text: "Ask about re-test for Lab 5" },
      ],
    });
  }

  // TEMPORARY demo: a published C program for BCS103 Lab 8 (the next lab), so Run/Submit can be tried.
  const cLab = await db.subject.findUnique({ where: { code: "BCS103" } });
  if (cLab) {
    await db.labProblem.create({
      data: {
        subjectId: cLab.id,
        labNumber: 8,
        title: "Sum of digits",
        statement:
          "Read one whole number n from the input and print the sum of its digits.\n\nIf n is negative, ignore the minus sign: the digits of -305 add up to 8. Print only the number, followed by a new line.",
        starterCode: '#include <stdio.h>\n\nint main(void) {\n    long n;\n    scanf("%ld", &n);\n\n    return 0;\n}\n',
        timeLimitMs: 2000,
        published: true,
        tests: {
          create: [
            { position: 1, input: "1234", expected: "10", visible: true },
            { position: 2, input: "-305", expected: "8", visible: true },
            { position: 3, input: "0", expected: "0" },
            { position: 4, input: "7", expected: "7" },
            { position: 5, input: "99999", expected: "45" },
            { position: 6, input: "-1000000", expected: "1" },
            { position: 7, input: "2147483647", expected: "46" },
          ],
        },
      },
    });

    // Example problems for Labs 1-6 (loops, bubble sort, binary search, strstr), from the same
    // file a teacher could import. Checked by the shared zod shape, like a real import.
    const file = ProblemFile.parse(JSON.parse(readFileSync(path.join(__dirname, "../docs/examples/bcs103-c-problems.json"), "utf8")));
    for (const p of file.problems) {
      await db.labProblem.create({
        data: {
          subjectId: cLab.id,
          labNumber: p.labNumber,
          title: p.title,
          statement: p.statement,
          starterCode: p.starterCode,
          timeLimitMs: p.timeLimitMs,
          formatCredit: p.formatCredit,
          partialCredit: p.partialCredit,
          warningPenalty: p.warningPenalty,
          published: p.published,
          tests: {
            create: p.tests.map((t, i) => ({
              position: i + 1,
              input: t.input,
              expected: t.expected,
              visible: t.visible,
              weight: t.weight,
            })),
          },
        },
      });
    }
  }

  const counts = await Promise.all([db.student.count(), db.labEntry.count()]);
  console.log(`Seeded ${counts[0]} students, ${counts[1]} lab entries.`);
}

main(url)
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
