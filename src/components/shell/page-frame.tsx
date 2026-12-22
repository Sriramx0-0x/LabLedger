import type { ReactNode } from "react";
import type { Session } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { type Crumb, TopTrail } from "./top-trail";

export type { Crumb };

/**
 * A page inside the app: the account section (top left), the back trail
 * (top middle), then a left-aligned title block (title, one line of context,
 * actions on the right) and the content. No top bar.
 */
export function PageFrame({
  title,
  lead,
  trail,
  actions,
  session,
  children,
  wide,
}: {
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
      {session && <AccountMenu session={session} />}
      {trail && trail.length > 0 && <TopTrail trail={trail} />}
      <main
        className={cn(
          "relative mx-auto flex w-full flex-col px-4 pt-24 pb-20 sm:px-8 sm:pt-28",
          wide ? "max-w-[88rem]" : "max-w-[var(--container)]",
        )}
      >
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 sm:mb-10">
          <div className="min-w-0">
            <h1 className="gilt text-[clamp(2rem,1.5rem+2vw,2.75rem)] leading-[1.1] font-bold text-ink">{title}</h1>
            {lead && <p className="mt-2 max-w-[60ch] text-base text-ink-2 sm:text-lg">{lead}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {children}
      </main>
    </>
  );
}
