"use client";
/**
 * Sign-in as a choice between two real-looking books on a desk (pictures and sizes: desk.css).
 *
 *   tap a book ─▶ it lifts, the other book recedes, the cover swings open
 *              ─▶ the inside page grows out of the book into the sign-in sheet
 *                 (shared-layout spring, corners easing, content fading in last)
 *   "Not a …?" ─▶ the exact reverse: content fades, sheet shrinks back into
 *                 the book, the cover swings shut.
 */
import { ArrowLeft } from "@phosphor-icons/react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useActionState, useEffect, useRef, useState } from "react";
import { type LoginState, login } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pulse } from "@/lib/appearance";
import { cn } from "@/lib/utils";
import "./desk.css";

type Role = "TEACHER" | "STUDENT";

const ROLES: Record<Role, { title: string; note: string; idLabel: string; idHint: string; color: string }> = {
  TEACHER: {
    title: "Teacher",
    note: "Run labs and keep the marks ledger",
    idLabel: "College email",
    idHint: "name@college.edu",
    color: "#1d3a63",
  },
  STUDENT: {
    title: "Student",
    note: "Check in to labs and see your marks",
    idLabel: "USN",
    idHint: "1LL26CS001",
    color: "#8c1c18",
  },
};

/** Close to critically damped: fast launch, soft landing, no wobble (iOS-like). */
const LAUNCH = { type: "spring", stiffness: 260, damping: 31, mass: 0.9 } as const;
const spring = { type: "spring", stiffness: 240, damping: 22 } as const;
const COVER_OPEN_MS = 340;
const RADIUS = 14;
const TILT: Record<Role, number> = { TEACHER: -2.2, STUDENT: 1.8 };

export function LoginFlow({ next, initialRole, scanning }: { next?: string; initialRole: Role | null; scanning: boolean }) {
  const [role, setRole] = useState<Role | null>(initialRole);
  const [opening, setOpening] = useState<Role | null>(null);
  const [returning, setReturning] = useState<Role | null>(null);
  const [closing, setClosing] = useState(false);
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const timer = useRef<number | undefined>(undefined);
  const [owner, setOwner] = useState(""); // the USN or email, also written on the nameplate
  const pushed = useRef(false); // did *we* add the ?as= history entry?

  /** URL for this screen, keeping ?next= (QR scans come back here). */
  const urlFor = (r: Role | null) => {
    const q = new URLSearchParams();
    if (r) q.set("as", r.toLowerCase());
    if (next) q.set("next", next);
    const qs = q.toString();
    return `/login${qs ? `?${qs}` : ""}`;
  };

  const open = (r: Role) => {
    if (opening) return;
    setReturning(null);
    setOpening(r);
    pulse(document.querySelector(`[data-book="${r}"]`), "open");
    setOwner("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setRole(r);
      setOpening(null);
      window.history.pushState(null, "", urlFor(r));
      pushed.current = true;
    }, COVER_OPEN_MS);
  };

  /** Plays the close animation (form shrinks back into its book). */
  const back = () => {
    if (!role || closing) return;
    setClosing(true); // fade the form contents first, like an app shrinking to its icon
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setReturning(role);
      setRole(null);
      setClosing(false);
    }, 140);
  };

  /** "Go back" button / Esc: pop our history entry if we made one, so Back and Forward stay sensible. */
  const goBack = () => {
    if (!role || closing) return;
    if (pushed.current) {
      pushed.current = false;
      window.history.back(); // the popstate listener below plays the animation
    } else {
      window.history.replaceState(null, "", urlFor(null));
      back();
    }
  };

  // Browser back button while the form is open → close it with the animation.
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const onPop = () => {
      const as = new URLSearchParams(window.location.search).get("as");
      if (!as) {
        pushed.current = false;
        backRef.current();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Esc anywhere on the form goes back too.
  useEffect(() => {
    if (!role) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && goBack();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Enter in the ID field moves to the password; Enter only signs in once both are filled. */
  const onFieldKey = (field: "loginId" | "password") => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    const id = (document.getElementById("loginId") as HTMLInputElement | null)?.value.trim();
    const pw = (document.getElementById("password") as HTMLInputElement | null)?.value;
    if (field === "loginId" && !pw) {
      e.preventDefault();
      if (id) document.getElementById("password")?.focus();
      return;
    }
    if (!id) {
      e.preventDefault();
      document.getElementById("loginId")?.focus();
      return;
    }
    if (!pw) {
      e.preventDefault();
      document.getElementById("password")?.focus();
    }
    // both filled: let Enter submit the form
  };

  return (
    <div className="w-full">
      <motion.div
        className="mb-[calc(2.4*var(--cm))] flex flex-col items-center text-center"
        animate={{ opacity: opening ? 0.4 : 1 }}
        transition={{ duration: 0.3 }}
      >
        <h1 className="gilt text-[clamp(2.25rem,1.5rem+2.4vw,3.5rem)] leading-none font-bold">LabLedger</h1>
        {(scanning || !role) && (
          <p className="desk-line mt-3 text-lg font-semibold sm:text-xl">
            {scanning ? "Sign in and you'll go straight back to today's lab." : "Open your book to sign in."}
          </p>
        )}
      </motion.div>

      <LayoutGroup id="login">
        <div className="relative">
          {!role ? (
            <div key="choose" className="relative mx-auto flex w-fit gap-[calc(3.6*var(--cm))]">
              {(Object.keys(ROLES) as Role[]).map((r, i) => (
                <Book
                  key={r}
                  role={r}
                  index={i}
                  opening={opening === r}
                  receding={opening !== null && opening !== r}
                  returning={returning === r}
                  onOpen={() => open(r)}
                />
              ))}
            </div>
          ) : (
            <div key="form" data-book={role} className="relative z-30 mx-auto w-full max-w-md lg:left-56">
              <div className="relative">
                <motion.div
                  aria-hidden
                  className="desk-board absolute -inset-2 rounded-xl lg:-left-[calc(100%+0.5rem)]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: closing ? 0 : 1 }}
                  transition={{ duration: closing ? 0.12 : 0.2 }}
                >
                  <div className="desk-endpaper absolute inset-y-2 left-2 hidden w-[calc(50%-0.5rem)] flex-col items-center justify-center rounded-l-lg px-12 text-center lg:flex">
                    <p className="type-section text-ink">This book belongs to</p>
                    <p className="mt-6 h-12 w-full truncate border-b border-[var(--rule-strong)] font-hand text-3xl text-[#1d3a8a]">
                      {owner}
                    </p>
                  </div>
                </motion.div>
                <motion.div
                  layoutId={`sheet-${role}`}
                  transition={LAUNCH}
                  style={{ borderRadius: RADIUS }}
                  className="paper-object desk-sheet relative overflow-hidden lg:!rounded-l-none"
                  data-focus-zone
                >
                  <motion.div
                    className="px-7 py-8 sm:pr-9 sm:pl-12"
                    initial={{ opacity: 0, y: 14, scale: 0.98 }}
                    animate={closing ? { opacity: 0, scale: 0.98 } : { opacity: 1, y: 0, scale: 1 }}
                    transition={closing ? { duration: 0.12 } : { delay: 0.22, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={goBack}
                        className="group inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/15 bg-paper-light py-1 pl-1 pr-3.5 text-sm font-semibold shadow-card transition-transform duration-150 hover:-translate-x-0.5 active:translate-x-0 active:translate-y-px active:shadow-none"
                      >
                        <span className="flex size-7 items-center justify-center rounded-full bg-ink text-paper-light transition-transform group-hover:-translate-x-0.5">
                          <ArrowLeft weight="bold" size={14} />
                        </span>
                        Not a {ROLES[role].title.toLowerCase()}? Go back
                      </button>
                      <kbd className="hidden rounded border border-ink/15 px-1.5 py-0.5 font-mono text-[10px] text-ink-3 sm:inline">
                        Esc
                      </kbd>
                    </div>
                    <h2 className="font-display text-3xl font-semibold">{ROLES[role].title} sign in</h2>

                    <form action={action} className="mt-6 space-y-5" noValidate>
                      <input type="hidden" name="role" value={role} />
                      {next && <input type="hidden" name="next" value={next} />}
                      <div className="space-y-2">
                        <Label htmlFor="loginId" className="font-semibold">
                          {ROLES[role].idLabel}
                        </Label>
                        <Input
                          id="loginId"
                          value={owner} // kept after a wrong password (React empties a form once its action has run)
                          name="loginId"
                          autoComplete="username"
                          placeholder={ROLES[role].idHint}
                          autoCapitalize={role === "STUDENT" ? "characters" : "none"}
                          className={cn(role === "STUDENT" && "type-usn uppercase")}
                          aria-invalid={state?.field === "loginId" || undefined}
                          enterKeyHint="next"
                          onKeyDown={onFieldKey("loginId")}
                          onChange={(e) => setOwner(role === "STUDENT" ? e.target.value.toUpperCase() : e.target.value)}
                          required
                          autoFocus
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="password" className="font-semibold">
                          Password
                        </Label>
                        <Input
                          id="password"
                          name="password"
                          type="password"
                          autoComplete="current-password"
                          aria-invalid={state?.field === "password" || undefined}
                          enterKeyHint="go"
                          onKeyDown={onFieldKey("password")}
                          required
                        />
                      </div>
                      <AnimatePresence>
                        {state?.error && (
                          <motion.p
                            role="alert"
                            initial={{ opacity: 0, y: -6, rotate: -1 }}
                            animate={{ opacity: 1, y: 0, rotate: 0, x: [0, -6, 6, -3, 0] }}
                            exit={{ opacity: 0 }}
                            className="text-sm leading-tight text-redpen"
                          >
                            {state.error}
                          </motion.p>
                        )}
                      </AnimatePresence>
                      <Button
                        type="submit"
                        size="lg"
                        className="w-full text-white hover:brightness-115"
                        style={{ background: ROLES[role].color }}
                        disabled={pending}
                      >
                        {pending ? "Checking…" : "Sign in"}
                      </Button>
                    </form>
                  </motion.div>
                </motion.div>
              </div>

              {/* dropped from production builds; `pnpm golive:check` looks for it there */}
              {process.env.NODE_ENV !== "production" && <DemoNote role={role} hidden={closing} />}
            </div>
          )}
        </div>
      </LayoutGroup>
    </div>
  );
}

/** One book: the pages (which grow into the form, via layoutId) under a cover that swings open around the spine. */
function Book({
  role,
  index,
  opening,
  receding,
  returning,
  onOpen,
}: {
  role: Role;
  index: number;
  opening: boolean;
  receding: boolean;
  returning: boolean;
  onOpen: () => void;
}) {
  const R = ROLES[role];
  const [peek, setPeek] = useState(false); // pointed at or focused: the cover lifts a little
  return (
    <motion.div
      className="relative"
      style={{ zIndex: opening ? 2 : 1, rotate: TILT[role] }}
      initial={returning ? false : { opacity: 0, y: -46, scale: 1.12, rotate: TILT[role] * 3 }}
      animate={
        receding
          ? { opacity: 0, scale: 0.94, x: index ? 60 : -60 }
          : { opacity: 1, scale: opening ? 1.05 : 1, x: 0, y: 0, rotate: opening ? 0 : TILT[role] }
      }
      transition={{ ...spring, delay: returning || opening || receding ? 0 : 0.12 + 0.12 * index }}
    >
      <motion.button
        type="button"
        onClick={onOpen}
        onHoverStart={() => setPeek(true)}
        onHoverEnd={() => setPeek(false)}
        onFocus={(e) => setPeek(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setPeek(false)}
        aria-label={`${R.title}: sign in. ${R.note}`}
        data-book={role}
        className="desk-book relative block cursor-pointer rounded-lg outline-offset-8 focus-visible:outline-3 focus-visible:outline-[var(--on-desk)]"
        whileTap={{ scale: 0.985 }}
        transition={spring}
      >
        <span aria-hidden className="desk-part" style={{ backgroundImage: "var(--base)" }} />
        <motion.span
          aria-hidden
          layoutId={`sheet-${role}`}
          transition={LAUNCH}
          style={{ borderRadius: RADIUS, boxShadow: "none" }}
          className="desk-sheet absolute inset-[1.5%_4%_2%_2%]"
        />
        <motion.span
          aria-hidden
          className="absolute inset-0 origin-left"
          style={{ transformPerspective: 1500, transformStyle: "preserve-3d" }}
          initial={returning ? { rotateY: -165 } : false}
          animate={{ rotateY: opening ? -165 : returning && !peek ? [-165, -165, 0] : peek ? -13 : 0 }}
          transition={
            opening
              ? { duration: COVER_OPEN_MS / 1000, ease: [0.3, 0, 0.2, 1] }
              : returning && !peek
                ? { duration: 0.95, times: [0, 0.4, 1], ease: [0.3, 0, 0.25, 1] }
                : { type: "spring", stiffness: 170, damping: 20 }
          }
        >
          <span className="desk-part [backface-visibility:hidden]" style={{ backgroundImage: "var(--cover)" }}>
            <span className="desk-foil absolute inset-0" />
          </span>
          {/* the inside of the cover, seen once it swings past upright */}
          <span
            className="absolute inset-0 rounded-l-2xl rounded-r-md border-[calc(0.7*var(--cm))] bg-[#e9ebee] [backface-visibility:hidden] [transform:rotateY(180deg)]"
            style={{ borderColor: R.color }}
          />
        </motion.span>
      </motion.button>
    </motion.div>
  );
}

/** TEMPORARY: demo credentials sticky note. Remove with the demo seed. */
function DemoNote({ role, hidden }: { role: Role; hidden: boolean }) {
  return (
    <motion.aside
      initial={{ opacity: 0, y: 20 }}
      animate={hidden ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
      transition={hidden ? { duration: 0.12 } : { ...spring, delay: 0.55 }}
      className="mx-auto mt-6 w-fit max-w-xs rounded-lg border border-ink/10 bg-paper-light/90 px-4 py-2.5 text-xs leading-snug text-ink-2 shadow-card"
    >
      Demo login:{" "}
      {role === "TEACHER" ? (
        <span className="font-mono text-ink">teacher@labledger.dev / teacher123</span>
      ) : (
        <span className="font-mono text-ink">1LL26CS001 / student123</span>
      )}
    </motion.aside>
  );
}
