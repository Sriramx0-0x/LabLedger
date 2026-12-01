"use client";
/** A bookmark ribbon hanging from the top-right corner: who's signed in, and sign-out. */
import { SignOut } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { logout } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Session } from "@/lib/session";

export function UserRibbon({ session }: { session: Session }) {
  const initials = session.name
    .replace(/^Prof\.\s*/, "")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  return (
    <div className="fixed right-4 top-0 z-40 sm:right-8">
      <Popover>
        <PopoverTrigger
          render={
            <motion.button
              type="button"
              aria-label={`Signed in as ${session.name}. Open account menu`}
              whileHover={{ y: 6 }}
              whileTap={{ y: 10 }}
              transition={{ type: "spring", stiffness: 260, damping: 16 }}
              // Drop-in is CSS (fill: backwards only) so prefers-reduced-motion switches it off
              // and it never fights Framer's hover transform afterwards.
              className="relative flex h-20 w-14 cursor-pointer flex-col items-center justify-end pb-5 text-primary-foreground outline-offset-4 [animation:ribbon-drop_700ms_var(--ease-spring)_400ms_backwards]"
              style={{
                background: session.role === "STUDENT" ? "var(--pen-red)" : "var(--pen-blue)",
                clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)",
              }}
            />
          }
        >
          <span className="font-display text-lg font-semibold leading-none">{initials}</span>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={8} className="w-64">
          <p className="text-sm leading-none text-redpen">signed in as</p>
          <p className="font-display text-lg font-semibold">{session.name}</p>
          <p className="text-xs uppercase tracking-widest text-ink-3">{session.role.toLowerCase()}</p>
          <form action={logout} className="mt-2">
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <SignOut weight="bold" /> Sign out
            </Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
