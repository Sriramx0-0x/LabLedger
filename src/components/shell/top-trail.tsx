import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";

export type Crumb = { label: string; href?: string };

/**
 * Top middle of the page: a back button to the page one level up, then the
 * whole path so any earlier step is one click away. On phones only the back
 * button and the current page show.
 */
export function TopTrail({ trail }: { trail: Crumb[] }) {
  const parent = [...trail].reverse().find((c) => c.href);
  const current = trail.at(-1);
  return (
    <nav
      aria-label="Where you are"
      data-calm
      className="fixed top-3 left-1/2 z-40 flex max-w-[calc(100vw-8rem)] -translate-x-1/2 items-center gap-1 rounded-lg border border-rule bg-paper-light/95 p-1 shadow-card backdrop-blur-sm sm:top-4 lg:max-w-[min(56rem,calc(100vw-36rem))]"
    >
      {parent?.href && (
        <Link
          href={parent.href}
          aria-label={`Back to ${parent.label}`}
          className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold text-pen hover:bg-paper-deep"
        >
          <ArrowLeft weight="bold" aria-hidden className="size-4" />
          Back
        </Link>
      )}
      <span aria-hidden className="h-5 w-px shrink-0 bg-rule" />
      {/* full path from sm up */}
      <ol className="hidden min-w-0 items-center gap-1.5 px-2 text-sm text-ink-2 sm:flex">
        {trail.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && (
              <span aria-hidden className="text-ink-3">
                /
              </span>
            )}
            {c.href ? (
              <Link href={c.href} className="truncate rounded-sm hover:text-pen hover:underline hover:underline-offset-[3px]">
                {c.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate font-semibold text-ink">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
      {/* phones: just where you are */}
      <span className="truncate px-2 text-sm font-semibold text-ink sm:hidden">{current?.label}</span>
    </nav>
  );
}
