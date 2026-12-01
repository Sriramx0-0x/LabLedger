import { ArrowRight, Camera, QrCode, Table } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { Sheet } from "@/components/shell/sheet";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/session";

const STEPS = [
  {
    Icon: QrCode,
    n: "01",
    title: "Scan the lab's QR",
    body: "The teacher opens Lab 5 and a QR code goes up on the screen. Scanning it marks the student present. The code only works while the lab is running and only for students in that batch, and it stops working the moment the teacher ends the lab.",
  },
  {
    Icon: Camera,
    n: "02",
    title: "Photograph the graded sheets",
    body: "The record and the test paper go straight through the phone camera. Gallery uploads aren't accepted. The lab number is checked, and any overwritten mark is flagged as invalid.",
  },
  {
    Icon: Table,
    n: "03",
    title: "The ledger fills itself",
    body: "The marks appear in the teacher's table as the photos are read. It flags weak and strong students and exports to CSV whenever you need it.",
  },
];

export default async function Home() {
  const session = await getSession();
  if (session) redirect(session.role === "STUDENT" ? "/student" : "/teacher");

  return (
    <main className="relative mx-auto w-full max-w-[var(--container)] px-4 pb-24 pt-28 sm:px-8">
      <section className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
        <p className="eyebrow text-pen">no more copying marks twice</p>
        <h1 className="mt-2 font-display text-[clamp(3rem,1.5rem+7vw,7.5rem)] font-semibold leading-[0.92]">
          Lab marks,
          <br />
          <span className="relative inline-block text-pen">
            written once.
            <svg aria-hidden viewBox="0 0 300 20" className="absolute -bottom-3 left-0 w-full" preserveAspectRatio="none">
              <path
                d="M4 10 L 296 10"
                fill="none"
                stroke="var(--marker)"
                strokeOpacity="0.7"
                strokeWidth="5"
                strokeLinecap="round"
                style={{ strokeDasharray: 400, ["--len" as string]: 400, animation: "ink-underline 1.4s 1.6s var(--ease-out) both" }}
              />
            </svg>
          </span>
        </h1>
        <p className="mx-auto mt-8 max-w-[52ch] text-lg text-ink-2">
          Teachers stop copying test-sheet marks into the record one USN at a time. Students scan in, photograph their graded sheets, and
          the marks land in the ledger, tracked by lab number, not by date.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link href="/login?as=teacher" className={buttonVariants({ size: "lg" })}>
            I&apos;m a teacher <ArrowRight weight="bold" />
          </Link>
          <Link href="/login?as=student" className={buttonVariants({ size: "lg", variant: "outline" })}>
            I&apos;m a student
          </Link>
        </div>
      </section>

      <Reveal className="mt-10 grid gap-8 md:grid-cols-3">
        {STEPS.map(({ Icon, n, title, body }) => (
          <Sheet key={n} stack={false}>
            <div className="ruled h-full rounded-[20px] py-7 pl-16 pr-6">
              <span className="absolute left-4 top-6 eyebrow text-pen">{n}</span>
              <Icon size={40} weight="duotone" className="text-pen" />
              <h2 className="mt-4 font-display text-2xl font-semibold">{title}</h2>
              <p className="mt-2 text-ink-2">{body}</p>
            </div>
          </Sheet>
        ))}
      </Reveal>

      <Reveal className="mt-24 text-center">
        <p className="eyebrow text-ink-2">labs get cancelled. Lab 5 is still Lab 5.</p>
        <p className="mx-auto mt-3 max-w-[54ch] text-ink-3">
          Holidays and college events move labs around, so everything here is keyed to the lab number instead of a date. The QR, the
          attendance, the marks and the sheet check all go by it.
        </p>
      </Reveal>
    </main>
  );
}
