import Link from "next/link";
import { cn } from "@/lib/utils";

export function SubjectSwitch({ subjects, current }: { subjects: { code: string; name: string }[]; current: string }) {
  return (
    <nav aria-label="Subjects" className="flex flex-wrap justify-center gap-2">
      {subjects.map((s) => (
        <Link
          key={s.code}
          href={`/student?subject=${s.code.toLowerCase()}`}
          aria-current={s.code === current ? "page" : undefined}
          className={cn(
            "rounded-full border border-ink/15 px-4 py-1.5 text-sm font-semibold transition-transform hover:-translate-y-0.5",
            s.code === current ? "bg-ink text-paper-light" : "bg-paper-light",
          )}
        >
          {s.name}
        </Link>
      ))}
    </nav>
  );
}
