import Link from "next/link";
import type { ReactNode } from "react";
import type { Session } from "@/lib/session";
import { cn } from "@/lib/utils";
import { UserRibbon } from "./user-ribbon";

export type Crumb = { label: string; href?: string };

/**
 * The centred page. No top bar, no side bar: navigation lives in the
 * "chapter trail" above the title, like a book's running header.
 */
export function PageFrame({
  eyebrow,
  title,
  lead,
  trail,
  actions,
  session,
  children,
  wide,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  trail?: Crumb[];
  actions?: ReactNode;
  session?: Session | null;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <>
      {session && <UserRibbon session={session} />}
      <main
        className={cn(
          "relative mx-auto flex min-h-dvh w-full flex-col px-4 pb-20 pt-24 sm:px-8 sm:pt-28",
          wide ? "max-w-[88rem]" : "max-w-[var(--container)]",
        )}
      >
        <header className="mb-8 flex flex-col items-center text-center sm:mb-10">
          {trail && trail.length > 0 && (
            <nav aria-label="Where you are" className="mb-4">
              <ol className="flex flex-wrap items-center justify-center gap-1.5 text-sm">
                {trail.map((c, i) => (
                  <li key={`${c.label}-${i}`} className="flex items-center gap-1.5">
                    {i > 0 && (
                      <span aria-hidden className="font-hand text-lg text-ink-3">
                        ›
                      </span>
                    )}
                    {c.href ? (
                      <Link href={c.href} className="ink-link rounded-md px-1 font-medium text-ink-2 hover:text-pen">
                        {c.label}
                      </Link>
                    ) : (
                      <span aria-current="page" className="rounded-md bg-marker/60 px-1.5 font-semibold text-ink">
                        {c.label}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {eyebrow && <p className="font-hand text-2xl leading-none text-redpen -rotate-2">{eyebrow}</p>}
          <h1 className="mt-1 text-[clamp(2.2rem,1.4rem+3.5vw,4.2rem)] font-semibold leading-[1.02] text-ink">{title}</h1>
          {lead && <p className="mt-3 max-w-[56ch] text-base text-ink-2 sm:text-lg">{lead}</p>}
          {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
        </header>
        {children}
      </main>
    </>
  );
}
