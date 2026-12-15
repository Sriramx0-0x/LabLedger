import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/session";

// A real sequence (one lab, start to finish), so a numbered list is honest here.
const STEPS = [
  {
    title: "The teacher opens the lab",
    body: "A QR code goes up on the lab screen. It changes every minute, works only for students of that batch, and stops working when the teacher ends the lab.",
  },
  {
    title: "Students photograph their sheets",
    body: "The record and the graded test paper go through the in-app camera; gallery uploads aren't accepted. The lab number on the sheet is checked, and an overwritten mark is flagged as invalid.",
  },
  {
    title: "The marks reach the ledger",
    body: "They appear in the teacher's table as each photo is read. Students who need help are listed beside it, and the whole class exports to CSV.",
  },
];

export default async function Home() {
  const session = await getSession();
  if (session) redirect(session.role === "STUDENT" ? "/student" : "/teacher");

  return (
    <main className="relative mx-auto w-full max-w-[var(--container)] px-4 pb-24 sm:px-8">
      <section className="max-w-3xl pt-20 pb-14 sm:pt-28">
        <h1 className="text-[clamp(2.6rem,1.6rem+4.4vw,4.75rem)] leading-[1.02] font-bold tracking-[-0.025em] text-ink">
          Lab marks, entered once.
        </h1>
        <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-ink-2 sm:text-xl">
          Students scan in and photograph their graded sheets. The marks go straight into the teacher's ledger, filed by lab number, so
          nobody copies test-sheet marks into the record one USN at a time.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/login?as=teacher" className={buttonVariants({ size: "lg" })}>
            Sign in as a teacher
          </Link>
          <Link href="/login?as=student" className={buttonVariants({ size: "lg", variant: "outline" })}>
            Sign in as a student
          </Link>
        </div>
      </section>

      <section aria-labelledby="how" className="rounded-lg border border-rule bg-paper-light px-5 py-8 sm:px-10 sm:py-10">
        <h2 id="how" className="text-2xl font-bold">
          How a lab runs
        </h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3 md:gap-10">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <p className="flex items-baseline gap-3 text-lg font-bold text-ink">
                <span className="grid size-7 shrink-0 place-items-center rounded-md bg-pen text-sm text-primary-foreground">{i + 1}</span>
                {s.title}
              </p>
              <p className="mt-2 leading-relaxed text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <p className="mt-10 max-w-[62ch] leading-relaxed text-ink-2">
        Labs get moved for holidays and college events, so everything here is filed by lab number instead of date: the QR code, the
        attendance, the marks and the sheet check. Lab 5 is still Lab 5 when it runs a week late.
      </p>
    </main>
  );
}
