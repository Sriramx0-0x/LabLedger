"use client";
/**
 * Sign-in as a choice between two notebooks, with an iOS "app launch" feel:
 *
 *   tap a book ─▶ it lifts, the other book recedes, the cover swings open
 *              ─▶ the inside page grows out of the book into the sign-in sheet
 *                 (shared-layout spring, corners easing, content fading in last)
 *   "Not a …?" ─▶ the exact reverse: content fades, sheet shrinks back into
 *                 the book, the cover swings shut.
 */
import { ArrowLeft, ArrowRight, ChalkboardTeacher, Student } from "@phosphor-icons/react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { type LoginState, login } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Role = "TEACHER" | "STUDENT";

const ROLES: Record<Role, { title: string; note: string; idLabel: string; idHint: string; color: string; Icon: typeof Student }> = {
  TEACHER: {
    title: "Teacher",
    note: "run labs, see the ledger",
    idLabel: "College email",
    idHint: "name@college.edu",
    color: "var(--pen-blue)",
    Icon: ChalkboardTeacher,
  },
  STUDENT: {
    title: "Student",
    note: "scan in, see your marks",
    idLabel: "USN",
    idHint: "1LL26CS001",
    color: "var(--pen-red)",
    Icon: Student,
  },
};

/** Close to critically damped: fast launch, soft landing, no wobble (iOS-like). */
const LAUNCH = { type: "spring", stiffness: 260, damping: 31, mass: 0.9 } as const;
const spring = { type: "spring", stiffness: 240, damping: 22 } as const;
const COVER_OPEN_MS = 340;
const RADIUS = 26;

export function LoginFlow({ next, initialRole, scanning }: { next?: string; initialRole: Role | null; scanning: boolean }) {
  const [role, setRole] = useState<Role | null>(initialRole);
  const [opening, setOpening] = useState<Role | null>(null);
  const [returning, setReturning] = useState<Role | null>(null);
  const [closing, setClosing] = useState(false);
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const timer = useRef<number | undefined>(undefined);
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
        className="mb-10 text-center"
        animate={{ opacity: opening ? 0.35 : 1, scale: opening ? 0.98 : 1 }}
        transition={{ duration: 0.3 }}
      >
        <p className="font-hand text-2xl text-redpen -rotate-2">{scanning ? "one step before you scan in" : "welcome to"}</p>
        <h1 className="font-display text-[clamp(2.8rem,1.8rem+5vw,5.5rem)] font-semibold leading-none">
          Lab<span className="italic text-pen">Ledger</span>
        </h1>
        <p className="mx-auto mt-3 max-w-[46ch] text-ink-2">
          {scanning
            ? "Sign in as a student and you'll go straight back to today's lab."
            : "Marks written once. Students scan in and photograph their sheets, and the marks go straight into the record."}
        </p>
      </motion.div>

      <LayoutGroup id="login">
        <div className="relative">
          {!role ? (
            <div key="choose" className="mx-auto grid max-w-2xl gap-6 sm:grid-cols-2">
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
            <div key="form" className="mx-auto max-w-md">
              <motion.div
                layoutId={`sheet-${role}`}
                transition={LAUNCH}
                style={{ borderRadius: RADIUS }}
                className="ruled relative overflow-hidden border-2 border-ink bg-paper-light shadow-[6px_6px_0_var(--ink)]"
                data-focus-zone
              >
                <span aria-hidden className="absolute inset-y-0 left-0 w-3" style={{ background: ROLES[role].color }} />
                <motion.div
                  className="py-8 pl-16 pr-7"
                  initial={{ opacity: 0, y: 14, scale: 0.98 }}
                  animate={closing ? { opacity: 0, scale: 0.98 } : { opacity: 1, y: 0, scale: 1 }}
                  transition={closing ? { duration: 0.12 } : { delay: 0.22, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={goBack}
                      className="group inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-ink bg-paper-light py-1 pl-1 pr-3.5 text-sm font-semibold shadow-[2px_2px_0_var(--ink)] transition-transform duration-150 hover:-translate-x-0.5 active:translate-x-0 active:translate-y-px active:shadow-none"
                    >
                      <span className="flex size-7 items-center justify-center rounded-full bg-ink text-paper-light transition-transform group-hover:-translate-x-0.5">
                        <ArrowLeft weight="bold" size={14} />
                      </span>
                      Not a {ROLES[role].title.toLowerCase()}? Go back
                    </button>
                    <kbd className="hidden rounded border border-ink/40 px-1.5 py-0.5 font-mono text-[10px] text-ink-3 sm:inline">Esc</kbd>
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
                        name="loginId"
                        autoComplete="username"
                        placeholder={ROLES[role].idHint}
                        autoCapitalize={role === "STUDENT" ? "characters" : "none"}
                        className={cn(role === "STUDENT" && "font-mono uppercase tracking-wider")}
                        aria-invalid={state?.field === "loginId" || undefined}
                        enterKeyHint="next"
                        onKeyDown={onFieldKey("loginId")}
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
                          className="font-hand text-xl leading-tight text-redpen"
                        >
                          {state.error}
                        </motion.p>
                      )}
                    </AnimatePresence>
                    <Button type="submit" size="lg" className="w-full" disabled={pending}>
                      {pending ? "Checking…" : "Sign in"} {!pending && <ArrowRight weight="bold" />}
                    </Button>
                  </form>
                </motion.div>
              </motion.div>

              <DemoNote role={role} hidden={closing} />
            </div>
          )}
        </div>
      </LayoutGroup>

      <p className="mt-10 text-center text-sm text-ink-3">
        New here?{" "}
        <Link href="/" className="ink-link font-medium text-ink-2">
          See how LabLedger works
        </Link>
      </p>
    </div>
  );
}

/**
 * A notebook: the inside page (shared with the form via layoutId) sits under
 * a cover that swings open around the spine.
 */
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
  const tilt = index ? 1.5 : -1.5;
  // 3D only while the cover is moving. Idle books stay flat 2D layers, which the
  // browser antialiases; 3D-composited layers get jagged edges in Chromium.
  const [anim3d, setAnim3d] = useState(returning);
  const live3d = anim3d || opening;
  useEffect(() => {
    if (!returning) return;
    setAnim3d(true);
    const t = window.setTimeout(() => setAnim3d(false), 1000); // the close keyframes take 0.95 s
    return () => window.clearTimeout(t);
  }, [returning]);
  // Cover faces fade out at the end of the swing (and back in on return).
  const faceFade = {
    initial: returning ? { opacity: 0 } : false,
    animate: { opacity: opening ? [1, 1, 0] : 1 },
    transition: opening ? { duration: COVER_OPEN_MS / 1000, times: [0, 0.7, 1] } : { duration: 0.15, delay: returning ? 0.3 : 0 },
  } as const;
  return (
    <motion.div
      className="relative"
      style={{ perspective: live3d ? 1400 : undefined, zIndex: opening ? 2 : 1 }}
      initial={returning ? false : { opacity: 0, y: 30, scale: 0.9 }}
      animate={
        receding
          ? { opacity: 0, scale: 0.86, y: 10, filter: "blur(6px)" }
          : {
              opacity: 1,
              scale: opening ? 1.04 : 1,
              y: opening ? -10 : 0,
              filter: "blur(0px)",
              transitionEnd: { filter: "none" }, // no filter layer once settled
            }
      }
      transition={{ ...spring, delay: returning || opening || receding ? 0 : 0.08 * index }}
    >
      <motion.button
        type="button"
        onClick={onOpen}
        aria-label={`Sign in as ${R.title}: ${R.note}`}
        className="group relative block aspect-[4/5] w-full cursor-pointer text-left"
        style={{ rotate: tilt, transformStyle: live3d ? "preserve-3d" : "flat", boxShadow: "0 0 0 1px transparent" }}
        whileHover={opening ? undefined : { y: -8, rotate: 0, scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        transition={spring}
      >
        {/* back board + the inside page that grows into the form */}
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-r-3xl rounded-l-lg border-2 border-ink bg-ink shadow-[6px_6px_0_var(--ink)] [outline:1px_solid_transparent]"
          style={{ z: live3d ? -2 : 0 }}
          initial={returning ? { opacity: 0 } : false}
          animate={{ opacity: opening ? [1, 1, 0] : 1 }}
          transition={opening ? { duration: COVER_OPEN_MS / 1000, times: [0, 0.6, 1] } : { duration: 0.25, delay: returning ? 0.3 : 0 }}
        />
        <motion.div
          layoutId={`sheet-${role}`}
          transition={LAUNCH}
          style={{ borderRadius: RADIUS }}
          className="ruled absolute inset-[6px] left-[10px] overflow-hidden border-2 border-ink bg-paper-light [outline:1px_solid_transparent]"
        >
          <span aria-hidden className="absolute inset-y-0 left-0 w-3" style={{ background: R.color }} />
          <span className="absolute left-16 top-10 font-hand text-2xl text-ink-3">{R.title.toLowerCase()} sign in…</span>
        </motion.div>

        {/* cover, hinged on the spine */}
        <motion.div
          className="absolute inset-0 origin-left"
          style={{ transformStyle: live3d ? "preserve-3d" : "flat", z: live3d ? 2 : 0 }}
          initial={returning ? { rotateY: -165 } : false}
          animate={{ rotateY: opening ? -165 : returning ? [-165, -165, 0] : 0 }}
          transition={
            opening
              ? { duration: COVER_OPEN_MS / 1000, ease: [0.3, 0, 0.2, 1] }
              : returning
                ? { duration: 0.95, times: [0, 0.4, 1], ease: [0.3, 0, 0.25, 1] }
                : { duration: 0 }
          }
        >
          <motion.span
            {...faceFade}
            className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-r-3xl rounded-l-lg border-2 border-ink p-7 text-primary-foreground [outline:1px_solid_transparent]"
            style={{
              background: `linear-gradient(150deg, ${R.color}, color-mix(in oklab, ${R.color} 55%, #1f1a14))`,
              backfaceVisibility: "hidden",
            }}
          >
            <span aria-hidden className="absolute inset-y-0 left-0 w-4 bg-ink/30" />
            <span aria-hidden className="absolute inset-y-0 left-4 w-px bg-white/20" />
            {/* light sweep across the cover as it turns */}
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: "linear-gradient(100deg, transparent 30%, rgb(255 255 255 / .22) 50%, transparent 70%)" }}
              initial={{ x: "-120%" }}
              animate={{ x: opening ? "120%" : "-120%" }}
              transition={{ duration: 0.45 }}
            />
            <span className="pl-4 font-hand text-2xl text-marker">sign in as</span>
            <span className="pl-4">
              <R.Icon
                size={52}
                weight="duotone"
                className="mb-3 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"
              />
              <span className="block font-display text-4xl font-semibold">{R.title}</span>
              <span className="mt-1 block text-sm text-primary-foreground/80">{R.note}</span>
            </span>
            <span className="flex items-center gap-2 pl-4 text-sm font-semibold">
              Open <ArrowRight weight="bold" className="transition-transform group-hover:translate-x-1" />
            </span>
          </motion.span>
          {/* inside of the cover (seen once it swings open) */}
          <motion.span
            {...faceFade}
            aria-hidden
            className="absolute inset-0 rounded-l-3xl rounded-r-lg border-2 border-ink [outline:1px_solid_transparent]"
            style={{
              backfaceVisibility: "hidden",
              transform: "rotateY(180deg)",
              background: `linear-gradient(90deg, color-mix(in oklab, ${R.color} 35%, var(--paper-deep)), var(--paper-deep))`,
            }}
          />
        </motion.div>
      </motion.button>
    </motion.div>
  );
}

/** TEMPORARY: demo credentials sticky note. Remove with the demo seed. */
function DemoNote({ role, hidden }: { role: Role; hidden: boolean }) {
  return (
    <motion.aside
      initial={{ opacity: 0, rotate: 8, y: 20 }}
      animate={hidden ? { opacity: 0, y: 10 } : { opacity: 1, rotate: 3, y: 0 }}
      transition={hidden ? { duration: 0.12 } : { ...spring, delay: 0.55 }}
      className="mx-auto mt-6 w-fit max-w-xs rounded-sm bg-marker/90 px-4 py-3 font-hand text-lg leading-snug text-ink shadow-[2px_4px_10px_rgb(0_0_0/0.15)]"
    >
      demo login:{" "}
      {role === "TEACHER" ? (
        <span className="font-mono text-sm">teacher@labledger.dev / teacher123</span>
      ) : (
        <span className="font-mono text-sm">1LL26CS001 / student123</span>
      )}
    </motion.aside>
  );
}
