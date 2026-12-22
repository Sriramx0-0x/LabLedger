"use client";
/**
 * Account section: your name and role, and a dropdown with your details,
 * Profile (students), Settings and Log out.
 *   - default: fixed in the top-left corner
 *   - `inline`: just the button, to sit inside a row (the student home's dock)
 *
 * A Base UI Menu (the WAI-ARIA "menu button" pattern): arrow keys move between
 * items, typing a letter jumps to one, Esc closes and returns focus to the button.
 *
 * To add an item later, add an entry to `items` below; nothing else changes.
 */
import { Menu } from "@base-ui/react/menu";
import { CaretDown, GearSix, type Icon, IdentificationCard, SignOut } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { logout } from "@/app/actions/auth";
import type { Session } from "@/lib/session";
import { cn } from "@/lib/utils";
import { SettingsPanel } from "./personalize";

type Item = { key: string; label: string; Icon: Icon; onSelect: () => void; tone?: "danger" };

const ROLE_LABEL: Record<Session["role"], string> = { STUDENT: "Student", TEACHER: "Teacher", ADMIN: "Admin" };

/** `detail`: one extra line shown in the dropdown, e.g. the student's USN. */
export function AccountMenu({ session, detail, inline = false }: { session: Session; detail?: string; inline?: boolean }) {
  const router = useRouter();
  const [settings, setSettings] = useState(false);
  const signOutForm = useRef<HTMLFormElement>(null);
  const initials = session.name
    .replace(/^Prof\.\s*/, "")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const role = ROLE_LABEL[session.role] ?? session.role;

  // Groups are separated by a line. Future items (Profile, Help, …) slot in here.
  const items: Item[][] = [
    [
      ...(session.role === "STUDENT"
        ? [{ key: "profile", label: "Profile", Icon: IdentificationCard, onSelect: () => router.push("/student/profile") }]
        : []),
      { key: "settings", label: "Settings", Icon: GearSix, onSelect: () => setSettings(true) },
    ],
    // Sign-out is a POST to a server action (never a GET link), so another site
    // can't sign people out by embedding a URL; Next.js also checks the Origin.
    [{ key: "logout", label: "Log out", Icon: SignOut, onSelect: () => signOutForm.current?.requestSubmit(), tone: "danger" }],
  ];

  const avatar = (size: string) => (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-md font-bold text-primary-foreground", size)}
      style={{ background: "var(--pen-blue)" }}
    >
      {initials}
    </span>
  );

  const menu = (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Account: ${session.name}, ${role}. Open menu`}
        className={cn(
          "group flex cursor-pointer items-center gap-2.5 transition-colors",
          inline
            ? "min-h-14 rounded-xl py-1.5 pr-3 pl-1.5 hover:bg-paper-deep data-popup-open:bg-paper-deep"
            : "min-h-11 rounded-lg border border-rule bg-paper-light/95 py-1 pr-2.5 pl-1 shadow-card backdrop-blur-sm hover:border-rule-strong data-popup-open:border-rule-strong",
        )}
      >
        {avatar(inline ? "size-11 text-base" : "size-9 text-sm")}
        <span className={cn("min-w-0 text-left leading-tight", inline ? "block" : "hidden lg:block")}>
          <span className="block max-w-48 truncate text-[0.9375rem] font-semibold text-ink">{session.name}</span>
          <span className={cn("block text-sm text-ink-2", inline && detail && "type-usn")}>{inline && detail ? detail : role}</span>
        </span>
        <CaretDown
          weight="bold"
          aria-hidden
          className="size-3.5 text-ink-3 transition-transform duration-200 group-data-popup-open:rotate-180"
        />
      </Menu.Trigger>

      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup className="w-72 origin-[var(--transform-origin)] rounded-lg border border-rule bg-paper-light p-1.5 text-ink shadow-card-hover outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            {/* who is signed in */}
            <div className="flex items-center gap-3 px-2.5 pt-2 pb-3">
              {avatar("size-11 text-base")}
              <div className="min-w-0">
                <p className="truncate font-semibold">{session.name}</p>
                <p className="text-sm text-ink-2">{role}</p>
                {detail && <p className="type-usn text-sm text-ink-2">{detail}</p>}
              </div>
            </div>
            {items.map((group, gi) => (
              <div key={group[0]?.key ?? gi}>
                <Menu.Separator className="my-1 h-px bg-rule" />
                {group.map(({ key, label, Icon, onSelect, tone }) => (
                  <Menu.Item
                    key={key}
                    onClick={onSelect}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[0.9375rem] outline-none select-none data-highlighted:bg-paper-deep",
                      tone === "danger" && "text-redpen",
                    )}
                  >
                    <Icon size={18} weight="bold" aria-hidden />
                    {label}
                  </Menu.Item>
                ))}
              </div>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );

  return (
    <>
      {inline ? menu : <div className="fixed top-3 left-3 z-40 sm:top-4 sm:left-5">{menu}</div>}

      <form ref={signOutForm} action={logout} hidden />
      <SettingsPanel open={settings} onOpenChange={setSettings} />
    </>
  );
}
