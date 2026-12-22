"use client";
/**
 * Appearance controls:
 *   ThemeSwitch          System / Light / Dark (everyone)
 *   SettingsPanel        theme and motion for everyone; the desk's leather for anyone
 *                        signed in; background and pulses for students only (audience
 *                        comes from the server, and saveAppearance refuses the
 *                        rest for anyone else)
 *   BackdropPauseButton  always-visible pause for the moving background (WCAG 2.2.2)
 *
 * The choices are real radio inputs styled as cards: arrow keys, screen-reader
 * "2 of 4, selected" and form semantics come for free.
 * The panel doesn't dim the page, so a choice shows on the desk behind it at once.
 */
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Desktop, Moon, Pause, Play, Sun, X } from "@phosphor-icons/react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import { PALETTE_COLORS, PALETTES, type Strength, type ThemePref } from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-provider";

/* ───────────── theme ───────────── */

const THEME_INFO: Record<ThemePref, { label: string; Icon: typeof Sun }> = {
  SYSTEM: { label: "System", Icon: Desktop },
  LIGHT: { label: "Light", Icon: Sun },
  DARK: { label: "Dark", Icon: Moon },
};

const GLOW: Record<Strength, { label: string }> = { QUIET: { label: "Faint" }, NORMAL: { label: "Normal" }, VIVID: { label: "Strong" } };

/** A row of joined radio buttons. */
function Segments<K extends string>({
  name,
  label,
  options,
  value,
  onPick,
  className,
}: {
  name: string;
  label: string;
  options: Record<K, { label: string; Icon?: typeof Sun }>;
  value: K;
  onPick: (v: K) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid grid-cols-3 gap-1 rounded-lg bg-paper-deep p-1", className)}>
      {(Object.keys(options) as K[]).map((k) => {
        const { label, Icon } = options[k];
        return (
          <label
            key={k}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-ink-2 transition-colors has-checked:bg-paper-light has-checked:text-ink has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-pen"
          >
            <input type="radio" name={name} value={k} checked={value === k} onChange={() => onPick(k)} className="sr-only" />
            {Icon && <Icon size={15} weight="bold" aria-hidden />}
            {label}
          </label>
        );
      })}
    </div>
  );
}

export function ThemeSwitch({ className }: { className?: string }) {
  const { appearance, update } = useAppearance();
  return (
    <Segments
      name={useId()}
      label="Theme"
      options={THEME_INFO}
      value={appearance.theme}
      onPick={(theme) => update({ theme })}
      className={className}
    />
  );
}

/* ───────────── personalize panel ───────────── */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="mt-7 first-of-type:mt-0">
      <legend className="text-sm font-semibold text-ink">{title}</legend>
      {hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-start justify-between gap-4 rounded-xl border border-ink/12 bg-paper-light p-3.5 text-left"
    >
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-xs text-ink-2">{hint}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-pen" : "bg-rule-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-5 rounded-full bg-paper-light shadow-card transition-transform duration-200 ease-[var(--ease-out)]",
            checked && "translate-x-4",
          )}
        />
      </span>
    </button>
  );
}

export function SettingsPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { appearance, paused, setPaused, update } = useAppearance();
  const student = appearance.audience === "student";
  const signedIn = appearance.audience !== "guest";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50" />
        <DialogPrimitive.Popup
          data-personalize
          className="fixed inset-y-2 right-2 z-50 flex w-[min(26rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-ink/15 bg-paper-light text-ink shadow-card-hover outline-none duration-300 ease-[var(--ease-out)] data-open:animate-in data-open:slide-in-from-right-8 data-open:fade-in-0 data-closed:animate-out data-closed:slide-out-to-right-8 data-closed:fade-out-0"
        >
          <header className="flex items-start justify-between gap-4 border-b border-ink/10 px-6 pt-6 pb-4">
            <div>
              <DialogPrimitive.Title className="font-display text-2xl font-semibold">Settings</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-sm text-ink-2">
                {student ? "Saved to your account, so your theme follows you to any phone or laptop." : "Remembered on this device."}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <X weight="bold" />
            </DialogPrimitive.Close>
          </header>

          <div className="flex-1 overflow-y-auto px-6 py-5" data-lenis-prevent>
            <Section title="Theme">
              <ThemeSwitch />
            </Section>

            {signedIn && (
              <Section title="Desk leather" hint="Colours the desk behind every page, and the pages to match.">
                <div className="grid grid-cols-3 gap-2">
                  {PALETTES.map((p) => (
                    <label
                      key={p}
                      className="cursor-pointer rounded-xl border border-ink/12 p-1.5 text-center transition-[border-color,box-shadow] has-checked:border-pen has-checked:shadow-[0_0_0_1px_var(--pen-blue)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen"
                    >
                      <input
                        type="radio"
                        name="ll-palette"
                        value={p}
                        checked={appearance.palette === p}
                        onChange={() => update({ palette: p })}
                        className="sr-only"
                      />
                      <span aria-hidden data-palette={p} className="leather block h-14 rounded-lg [background-size:40rem]" />
                      <span className="mt-1.5 block text-xs font-medium">{PALETTE_COLORS[p].label}</span>
                    </label>
                  ))}
                </div>
              </Section>
            )}

            {student && (
              <Section title="Background">
                <Segments
                  name="ll-strength"
                  options={GLOW}
                  value={appearance.strength}
                  onPick={(strength) => update({ strength })}
                  label="Background"
                />
              </Section>
            )}

            <Section title="Motion">
              <div className="grid gap-2">
                {student && (
                  <Switch
                    checked={appearance.pulses}
                    onChange={(v) => update({ pulses: v })}
                    label="Event pulses"
                    hint="A green ring runs through the code when you check in to a lab."
                  />
                )}
                <Switch
                  checked={paused}
                  onChange={setPaused}
                  label="Keep the background still"
                  hint="Stops the moving figures, on this device only."
                />
              </div>
            </Section>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ───────────── pause button ───────────── */

export function BackdropPauseButton() {
  const { reducedMotion, paused, setPaused } = useAppearance();
  if (reducedMotion) return null;
  const label = paused ? "Play background animation" : "Pause background animation";
  return (
    <button
      type="button"
      onClick={() => setPaused(!paused)}
      aria-pressed={paused}
      aria-label={label}
      title={label}
      className="fixed bottom-4 left-4 z-40 flex size-9 cursor-pointer items-center justify-center rounded-full border border-ink/12 bg-paper-light/90 text-ink-2 shadow-card backdrop-blur-sm transition-colors hover:text-ink sm:bottom-6 sm:left-6"
    >
      {paused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
    </button>
  );
}
