"use client";
/**
 * The desk behind every page: one dark leather top with C code printed on it, from sign-in to the last table.
 * It lives in the root layout, so it stays put while pages change.
 *   lamp    follows the pointer, and wanders by itself when the pointer rests. It lights the code (code-light.ts)
 *           and the gold (.gilt titles, the books) at the same spot
 *   living  sign-in and the student dashboard: point at a figure to play with it, drag it to spin it, click it to
 *           change it; a click on the bare desk changes them all. At sign-in they also change by themselves, one corner
 *           at a time; on the dashboard only when asked. Everywhere else they stay as they are, so nothing pulls the
 *           eye away from marks or code
 *   wave    a check-in, a new QR code or an opened book ("ll:pulse" events), or a click on the bare desk where the
 *           figures are living, sends a ring through the letters
 *   held    paused, reduced motion, or no graphics chip: nothing moves by itself; the lamp still follows the pointer
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PALETTE_COLORS, PULSE_COLORS, PULSE_EVENT, type PulseKind, type Strength } from "@/lib/appearance";
import { probeWebGL } from "../../three/use-3d";
import { useAppearance } from "../appearance-provider";
import { type Corner, codeLight, type Frame, RING } from "./code-light";
import type { Hand, Spin } from "./demos";
import { CORNERS, type Figure, playground } from "./figures";
import "./backdrop.css";

const GLARE: Record<Strength, number> = { QUIET: 0.55, NORMAL: 1, VIVID: 1.35 };
const LAMP = {
  dark: { gold: "#e0ac60", shine: "#fff1cc", dark: 0.62 },
  light: { gold: "#a8741f", shine: "#7a4c06", dark: 0.1 },
};
const IDLE_MS = 3500;
const FRAME_MS = 32; // 30 frames a second
const STAND_MS = 6000; // between two changes
const TURN_S = 1.6;
const TURNS = [0, 3, 1, 2]; // the order in which the corners change
/** What a click on the desk is not meant for. */
const SOLID = 'a, button, input, label, form, [data-book], [role=dialog], main [class*="bg-paper-light"]';
/** While one of these is open, the figures leave people in peace: signing in, a pop-up, a menu. */
const BUSY = { "sign-in": "main form", dashboard: "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]" };
/** Text that stands on the bare desk: the code fades out around it. */
const BARE_TEXT = "main :is(h1, h2, p, figcaption, [data-quiet])";
const CARDS = 'main :is([class*="bg-paper-light"], .cm-editor), [data-book]';

export function Backdrop() {
  const { appearance, resolved, reducedMotion, paused } = useAppearance();
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = playground(usePathname());
  const signIn = play === "sign-in";
  const calm = useRef(0);
  calm.current = signIn ? 0 : 1;
  const still = reducedMotion || paused;
  const [note, setNote] = useState<{ figure: Figure; x: number; y: number; above: boolean; beside: boolean; on: boolean }>();
  const { palette, strength, pulses } = appearance;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const look = { ink: PALETTE_COLORS[palette][resolved][0], ...LAMP[resolved], glare: GLARE[strength] };
    const software = probeWebGL().software;
    const held = still || software;
    // a touch screen has no pointer to play with, so there the dashboard stays as calm as any other page
    const living = !held && (signIn || (play === "dashboard" && matchMedia("(hover: hover)").matches));
    const sets = living ? CORNERS : CORNERS.map((c) => c.slice(0, 1));
    const cast = sets.flat();
    const corners = sets.map((set, k): Corner => {
      const now = k * set.length + Math.floor(Math.random() * set.length); // another four on every visit
      return { now, next: now, turning: 0, age: 0, nextAge: 0, spin: [0, 0], grow: 1, hand: [0, 0, 0, 0], from: [0, 0, 0] };
    });
    const clock = () => (Date.now() / 1000) % 86_400;
    let desk: ReturnType<typeof codeLight> = null;
    let frame = 0;
    let last = 0;
    let moved = Number.NEGATIVE_INFINITY;
    let looked = Number.NEGATIVE_INFINITY;
    let bare: Element[] = [];
    let cards: DOMRect[] = [];
    let wave: (Frame["wave"] & { from: number }) | undefined;
    let time = clock();
    let pointer: [number, number] = [0, 0];
    const wander = (): [number, number] => [
      innerWidth * (0.5 + 0.42 * Math.sin(time * 0.23)),
      innerHeight * (0.42 + 0.3 * Math.sin(time * 0.37 + 1)),
    ];
    const lamp = wander();
    let rested: ReturnType<typeof setTimeout> | undefined;

    let over: [number, number] | undefined; // where the mouse is, unless it is on something solid
    let grab: { corner: number; far: number } | undefined; // the figure being dragged
    const pushed = sets.map(() => ({ at: [0, 0] as Spin, speed: [0, 0] as Spin })); // how far each has been spun by hand
    let due = performance.now() + STAND_MS;
    let turns = 0;
    let named = "";
    const busy = () => Boolean(play && document.querySelector(BUSY[play]));
    let closing = false; // this press closes a pop-up: its click is not for the desk
    const under = (x: number, y: number) => desk?.around(x, y).find(({ at }) => Math.hypot(...at) < 1.4);
    const change = (k: number, from: Corner["from"] = [0, 0, 0], wait = 0) => {
      const [c, set] = [corners[k], sets[k]];
      if (!c || !set || c.turning) return;
      Object.assign(c, { next: k * set.length + ((c.now + 1) % set.length), turning: 0.001 - wait / TURN_S, nextAge: -wait, from });
      due = performance.now() + STAND_MS;
    };
    const act = (now: number, dt: number) => {
      const quiet = busy();
      const hit = over && !quiet ? under(...over) : undefined;
      for (const [k, c] of corners.entries()) {
        c.age += dt;
        c.nextAge += dt;
        if (c.turning) c.turning += dt / TURN_S;
        if (c.turning >= 1) Object.assign(c, { now: c.next, age: c.nextAge, turning: 0 });
        const mine = hit?.corner === k ? hit.at : undefined;
        const held = grab?.corner === k;
        // the hand takes over softly, and lets go softly
        const hold = c.hand[2] + ((mine && !held && !c.turning ? 1 : 0) - c.hand[2]) * 0.2;
        const pull = c.hand[2] < 0.05 ? 1 : 0.45;
        const at = mine ?? c.hand;
        c.hand = [
          c.hand[0] + (at[0] - c.hand[0]) * pull,
          c.hand[1] + (at[1] - c.hand[1]) * pull,
          hold,
          (now - moved) / 1000,
        ] satisfies Hand;
        c.grow += ((mine ? 1.08 : 1) - c.grow) * 0.2;
        // spun by hand: it runs on, slows down, and settles facing the front again
        const push = pushed[k];
        if (!push) continue;
        for (const i of [0, 1] as const) {
          if (!held) {
            push.at[i] += push.speed[i];
            push.speed[i] *= 0.95;
            const home = i ? 0 : Math.round(push.at[0] / (2 * Math.PI)) * 2 * Math.PI;
            if (Math.abs(push.speed[i]) < 0.03) push.at[i] += (home - push.at[i]) * 0.06;
          }
          c.spin[i] = push.at[i] + (i ? -0.3 : 0.45) * c.hand[i] * c.hand[2]; // and it leans towards the mouse
        }
      }
      if (quiet || hit) due = Math.max(due, now + STAND_MS / 3);
      if (signIn && now > due) {
        const seen = desk?.around(0, 0).map((f) => f.corner) ?? [];
        const k = [0, 1, 2, 3].map((i) => TURNS[(turns + i) % 4] ?? 0).find((n) => seen.includes(n));
        turns = k === undefined ? turns : TURNS.indexOf(k) + 1;
        if (k !== undefined) change(k);
      }
      const c = hit && corners[hit.corner];
      const figure = c && cast[c.turning ? c.next : c.now];
      document.body.style.cursor = grab ? "grabbing" : figure ? "pointer" : "";
      document.body.style.userSelect = figure ? "none" : ""; // dragging a figure must not select the title
      if (named === (figure?.name ?? "")) return;
      named = figure?.name ?? "";
      setNote((was) => {
        if (!hit || !figure) return was && { ...was, on: false };
        const above = hit.corner % 2 === 1;
        // beside the greeting the note goes to the left: below, it would cover the marks
        if (desk?.beside) return { figure, x: hit.x - hit.size * 1.3, y: hit.y - hit.size * 0.7, above: false, beside: true, on: true };
        return { figure, x: hit.x, y: hit.y + hit.size * (above ? -1.6 : 1.45), above, beside: false, on: true };
      });
    };

    const paint = (now: number, code = true) => {
      const goal = now - moved < IDLE_MS || held ? (moved > 0 ? pointer : lamp) : wander();
      const pull = held ? 1 : 1 - Math.exp(-FRAME_MS / (now - moved < IDLE_MS ? 130 : 1050));
      lamp[0] += (goal[0] - lamp[0]) * pull;
      lamp[1] += (goal[1] - lamp[1]) * pull;
      for (const gold of document.querySelectorAll<HTMLElement>(".gilt, .desk-foil")) {
        const r = gold.getBoundingClientRect();
        gold.style.setProperty("--glint-x", `${Math.round(lamp[0] - r.x)}px`);
        gold.style.setProperty("--glint-y", `${Math.round(lamp[1] - r.y)}px`);
      }
      if (!code) return;
      if (held || now - looked > 500) {
        looked = now;
        cards = [...document.querySelectorAll(CARDS)].map((e) => e.getBoundingClientRect());
        bare = [...document.querySelectorAll(BARE_TEXT)].filter((e) => !e.closest('[class*="bg-paper-light"], .sr-only'));
      }
      const quiet = bare.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < innerHeight);
      if (wave) wave.age = (now - wave.from) / 1000;
      if (wave && wave.age > 3) wave = undefined;
      if (!living) for (const c of corners) c.age = time;
      desk?.draw({ time, lamp, calm: calm.current, corners, quiet, cards, wave });
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      if (living) act(now, Math.min(0.1, (now - last) / 1000));
      last = now;
      time = clock();
      paint(now);
    };
    const once = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame((now) => paint(now, !software));
      if (!software) return;
      clearTimeout(rested); // the processor has to draw the letters: wait until the page is at rest
      rested = setTimeout(() => paint(performance.now()), 160);
    };
    const onMove = (e: PointerEvent) => {
      if (!e.buttons) grab = undefined; // let go outside the window
      const push = grab && pushed[grab.corner];
      const size = grab && desk?.around(0, 0).find((f) => f.corner === grab?.corner)?.size;
      if (grab && push && size) {
        const by = [-(e.clientX - pointer[0]) / size, (e.clientY - pointer[1]) / size] as const;
        grab.far += Math.hypot(...by);
        push.speed = [by[0], by[1] * 0.6];
        push.at = [push.at[0] + by[0], Math.min(1, Math.max(-1, push.at[1] + push.speed[1]))];
      }
      moved = performance.now();
      pointer = [e.clientX, e.clientY];
      over = e.pointerType === "mouse" && !(e.target as Element).closest?.(SOLID) ? pointer : undefined;
      if (held) once();
    };
    const onLeave = () => {
      over = undefined;
    };
    const onDown = (e: PointerEvent) => {
      closing = busy();
      const hit = e.pointerType === "mouse" && e.button === 0 && over && !busy() ? under(...over) : undefined;
      if (hit) grab = { corner: hit.corner, far: 0 };
    };
    const onUp = () => {
      const dragged = (grab?.far ?? 0) > 0.08;
      const push = grab && pushed[grab.corner];
      if (push && performance.now() - moved > 80) push.speed = [0, 0]; // held still before letting go: no throw
      setTimeout(() => {
        if (dragged) grab = undefined;
      }); // after the click that follows, so a drag doesn't count as one
      if (!dragged) grab = undefined;
    };
    const ring = (x: number, y: number, kind: PulseKind) => {
      if (pulses && !held) wave = { x, y, age: 0, color: PULSE_COLORS[resolved][kind], from: performance.now() };
    };
    const onClick = (e: MouseEvent) => {
      if (grab || closing || busy() || (e.target as Element).closest(SOLID)) return;
      if (!signIn && !getSelection()?.isCollapsed) return; // the end of selecting text
      const all = desk?.around(e.clientX, e.clientY) ?? [];
      const hit = under(e.clientX, e.clientY);
      // on a figure: that one, outwards from the click. On the bare desk: a ring, and each figure changes as it gets there
      if (!hit) ring(e.clientX, e.clientY, "open");
      for (const { corner, at, size } of hit ? [hit] : all)
        change(corner, [...at, 1], hit ? 0 : Math.max(0, Math.hypot(...at) - 1.6) * (size / RING));
    };
    const onPulse = (e: Event) => {
      const { rect, kind } = (e as CustomEvent<{ rect: DOMRect; kind: PulseKind }>).detail;
      ring(rect.x + rect.width / 2, rect.y + rect.height / 2, kind);
    };

    let live = true;
    let resized: ReturnType<typeof setTimeout> | undefined;
    const face = getComputedStyle(el).fontFamily;
    const build = () => {
      desk = codeLight(el, face, look, software ? 1 : Math.min(2, window.devicePixelRatio), cast, play === "dashboard");
      if (held) once();
    };
    const size = new ResizeObserver(() => {
      clearTimeout(resized);
      resized = setTimeout(build, desk ? 150 : 0);
    });
    document.fonts.load(`700 12px ${face}`, "{int}").finally(() => {
      if (!live) return;
      size.observe(el);
      if (!held) frame = requestAnimationFrame(loop);
    });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener(PULSE_EVENT, onPulse);
    if (held) window.addEventListener("scroll", once, { passive: true });
    if (living) {
      window.addEventListener("click", onClick);
      window.addEventListener("pointerdown", onDown, true); // before a pop-up hears it and closes
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      clearTimeout(resized);
      clearTimeout(rested);
      size.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener(PULSE_EVENT, onPulse);
      window.removeEventListener("scroll", once);
      window.removeEventListener("click", onClick);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.body.style.cursor = document.body.style.userSelect = "";
      setNote(undefined);
    };
  }, [still, resolved, palette, strength, pulses, signIn, play]);

  return (
    <>
      <div aria-hidden className="leather desk-top" />
      <canvas ref={canvas} aria-hidden className="desk-code" />
      {note && (
        <p
          aria-hidden
          className="desk-note"
          data-on={note.on || undefined}
          data-above={note.above || undefined}
          data-beside={note.beside || undefined}
          style={{ left: note.x, top: note.y }}
        >
          <b>{note.figure.name}</b>
          {note.figure.says}
          <i>{note.figure.play}</i>
        </p>
      )}
    </>
  );
}
