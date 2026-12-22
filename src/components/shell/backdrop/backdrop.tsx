"use client";
/**
 * The desk behind every page: one dark leather top with C code printed on it, from sign-in to the last table.
 * It lives in the root layout, so it stays put while pages change.
 *   lamp    follows the pointer, and wanders by itself when the pointer rests. It lights the code (code-light.ts)
 *           and the gold (.gilt titles, the books) at the same spot
 *   living  sign-in only: the figures turn into new ones, one corner at a time, and answer the mouse. Everywhere else
 *           they stay as they are, so nothing pulls the eye away from marks or code
 *   wave    a check-in, a new QR code or an opened book sends a ring through the letters ("ll:pulse" events)
 *   held    paused, reduced motion, or no graphics chip: nothing moves by itself; the lamp still follows the pointer
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PALETTE_COLORS, PULSE_COLORS, PULSE_EVENT, type PulseKind, type Strength } from "@/lib/appearance";
import { probeWebGL } from "../../three/use-3d";
import { useAppearance } from "../appearance-provider";
import { type Corner, codeLight, type Frame } from "./code-light";
import { CORNERS, type Figure } from "./figures";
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
const SOLID = "a, button, input, label, form, [data-book], [role=dialog]";
/** Text that stands on the bare desk: the code fades out around it. */
const BARE_TEXT = "main :is(h1, h2, p, figcaption, [data-quiet])";
const CARDS = 'main :is([class*="bg-paper-light"], .cm-editor), [data-book]';

export function Backdrop() {
  const { appearance, resolved, reducedMotion, paused } = useAppearance();
  const canvas = useRef<HTMLCanvasElement>(null);
  const signIn = usePathname() === "/login";
  const calm = useRef(0);
  calm.current = signIn ? 0 : 1;
  const still = reducedMotion || paused;
  const [note, setNote] = useState<{ figure: Figure; x: number; y: number; above: boolean; on: boolean }>();
  const { palette, strength, pulses } = appearance;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const look = { ink: PALETTE_COLORS[palette][resolved][0], ...LAMP[resolved], glare: GLARE[strength] };
    const software = probeWebGL().software;
    const held = still || software;
    const living = signIn && !held;
    const sets = living ? CORNERS : CORNERS.map((c) => c.slice(0, 1));
    const cast = sets.flat();
    const corners = sets.map((set, k): Corner => {
      const now = k * set.length;
      return { now, next: now, turning: 0, age: 0, nextAge: 0, spin: [0, 0], grow: 1 };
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
    let due = performance.now() + STAND_MS;
    let turns = 0;
    let named = "";
    const change = (k: number) => {
      const [c, set] = [corners[k], sets[k]];
      if (!c || !set || c.turning) return;
      Object.assign(c, { next: k * set.length + ((c.now + 1) % set.length), turning: 0.001, nextAge: 0 });
      due = performance.now() + STAND_MS;
    };
    const act = (now: number, dt: number) => {
      const busy = document.querySelector("main form"); // someone is signing in: no changes now
      const hit = over && !busy ? desk?.find(...over) : undefined;
      for (const [k, c] of corners.entries()) {
        c.age += dt;
        c.nextAge += dt;
        if (c.turning) c.turning += dt / TURN_S;
        if (c.turning >= 1) Object.assign(c, { now: c.next, age: c.nextAge, turning: 0 });
        const mine = hit?.corner === k ? hit : undefined;
        c.spin[0] += ((mine?.px ?? 0) * 0.75 - c.spin[0]) * 0.18;
        c.spin[1] += ((mine?.py ?? 0) * 0.4 - c.spin[1]) * 0.18;
        c.grow += ((mine ? 1.08 : 1) - c.grow) * 0.2;
      }
      if (busy || hit) due = Math.max(due, now + STAND_MS / 3);
      for (let i = 0; now > due && i < TURNS.length; i++) {
        const k = TURNS[turns++ % TURNS.length] ?? 0;
        if ((desk?.seen[k] ?? 0) > 0.5) change(k);
      }
      const c = hit && corners[hit.corner];
      const figure = c && cast[c.turning ? c.next : c.now];
      if (named === (figure?.name ?? "")) return;
      named = figure?.name ?? "";
      document.body.style.cursor = figure ? "pointer" : "";
      setNote((was) =>
        hit && figure ? { figure, x: hit.x, y: hit.y, above: hit.corner % 2 === 1, on: true } : was && { ...was, on: false },
      );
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
      moved = performance.now();
      pointer = [e.clientX, e.clientY];
      over = e.pointerType === "mouse" && !(e.target as Element).closest?.(SOLID) ? pointer : undefined;
      if (held) once();
    };
    const onLeave = () => {
      over = undefined;
    };
    const onClick = (e: MouseEvent) => {
      const hit = (e.target as Element).closest(SOLID) ? undefined : desk?.find(e.clientX, e.clientY);
      if (hit && !document.querySelector("main form")) change(hit.corner);
    };
    const onPulse = (e: Event) => {
      const { rect, kind } = (e as CustomEvent<{ rect: DOMRect; kind: PulseKind }>).detail;
      if (pulses && !held)
        wave = {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          age: 0,
          color: PULSE_COLORS[resolved][kind],
          from: performance.now(),
        };
    };

    let live = true;
    let resized: ReturnType<typeof setTimeout> | undefined;
    const face = getComputedStyle(el).fontFamily;
    const build = () => {
      desk = codeLight(el, face, look, software ? 1 : Math.min(2, window.devicePixelRatio), cast);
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
    if (living) window.addEventListener("click", onClick);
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
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.body.style.cursor = "";
      setNote(undefined);
    };
  }, [still, resolved, palette, strength, pulses, signIn]);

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
          style={{ left: note.x, top: note.y }}
        >
          <b>{note.figure.name}</b>
          {note.figure.says}
        </p>
      )}
    </>
  );
}
