"use client";
/**
 * Student ID card, presented flat (no lanyard): it lies tilted back like a card
 * on a desk and stands up as it scrolls into view.
 *  - pointer: tilts toward the cursor, sheen + hologram follow
 *  - click / tap / drag sideways: flips to the performance side
 * The card is a solid object: front and back faces sit either side of an
 * opaque core, and each face is shown only while it faces the viewer
 * (driven by the real rotation), so nothing is ever see-through.
 *
 * The old hanging WebGL card (id-card-3d.tsx) is no longer used here; it stays in
 * the repo until we're sure about this version.
 */
import { ArrowsClockwise } from "@phosphor-icons/react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useRef, useState } from "react";
import { Back, Front, H, type IdCardProps, W } from "./id-card-faces";

const THICK = 3; // px between the faces

export function IdCard(props: IdCardProps) {
  const reduced = useReducedMotion();
  const zone = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(false);

  // pointer → tilt
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const tiltX = useSpring(useTransform(py, [0, 1], [9, -9]), { stiffness: 160, damping: 18 });
  const tiltY = useSpring(useTransform(px, [0, 1], [-12, 12]), { stiffness: 160, damping: 18 });
  const flip = useSpring(0, { stiffness: 90, damping: 15, mass: 1.1 });
  const rotateY = useTransform([tiltY, flip], ([a, b]: number[]) => (a ?? 0) + (b ?? 0));

  // which face is towards the viewer, from the real angle
  const frontOn = useTransform(rotateY, (d) => (Math.cos((d * Math.PI) / 180) >= 0 ? 1 : 0));
  const backOn = useTransform(frontOn, (v) => 1 - v);

  // light effects
  const sheenX = useTransform(px, [0, 1], ["-30%", "130%"]);
  const sheen = useMotionTemplate`linear-gradient(115deg, transparent 20%, rgb(255 255 255 / .38) ${sheenX}, transparent 80%)`;
  const holoAngle = useTransform(px, [0, 1], [0, 220]);
  const holo = useMotionTemplate`conic-gradient(from ${holoAngle}deg, #f6c1d9, #b9e3f9, #c9f2c7, #fbe6a2, #e3c4f7, #f6c1d9)`;

  const toggle = () =>
    setFlipped((f) => {
      flip.set(f ? 0 : 180);
      return !f;
    });

  return (
    <figure className="mx-auto flex w-full max-w-[360px] flex-col items-center" aria-label="Your student ID card">
      <div
        ref={zone}
        className="relative flex flex-col items-center pt-2"
        style={{ perspective: 1400 }}
        onPointerMove={(e) => {
          const r = zone.current?.getBoundingClientRect();
          if (!r) return;
          px.set((e.clientX - r.left) / r.width);
          py.set((e.clientY - r.top) / r.height);
        }}
        onPointerLeave={() => {
          px.set(0.5);
          py.set(0.5);
        }}
      >
        {/* stands up from lying back on the desk as it comes into view */}
        <motion.div
          className="flex flex-col items-center"
          style={{ transformOrigin: "50% 100%" }}
          initial={reduced ? false : { rotateX: 62, y: 40, opacity: 0 }}
          whileInView={{ rotateX: 0, y: 0, opacity: 1 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ type: "spring", stiffness: 70, damping: 14 }}
        >
          <motion.button
            type="button"
            onClick={toggle}
            aria-pressed={flipped}
            aria-label={flipped ? "Show the front of your ID card" : "Show your performance on the back of the card"}
            className="relative block cursor-pointer rounded-[18px] outline-offset-8"
            style={{ width: W, height: H, rotateX: tiltX, rotateY, transformStyle: "preserve-3d" }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.12}
            onDragEnd={(_, info) => Math.abs(info.offset.x) > 50 && toggle()}
            whileTap={{ scale: 0.985 }}
          >
            {/* opaque core + edge: the card's body */}
            <span
              aria-hidden
              className="absolute inset-0 rounded-[18px]"
              style={{ background: "#e9e2d2", boxShadow: "0 0 0 1px #b9ab8c, 0 24px 40px -18px rgb(60 40 10 / .55)" }}
            />
            {Array.from({ length: THICK }, (_, i) => (
              <span
                key={i}
                aria-hidden
                className="absolute inset-0 rounded-[18px] border border-[#b9ab8c] bg-[#ded4bf]"
                style={{ transform: `translateZ(${i - THICK / 2}px)` }}
              />
            ))}

            <motion.div
              className="absolute inset-0"
              style={{ opacity: frontOn, transform: `translateZ(${THICK / 2 + 0.5}px)`, backfaceVisibility: "hidden" }}
            >
              <Front {...props} sheen={sheen} holo={holo} />
            </motion.div>
            <motion.div
              className="absolute inset-0"
              style={{
                opacity: backOn,
                transform: `rotateY(180deg) translateZ(${THICK / 2 + 0.5}px)`,
                backfaceVisibility: "hidden",
              }}
            >
              <Back {...props} sheen={sheen} />
            </motion.div>
          </motion.button>
        </motion.div>
        <span aria-hidden className="-mt-3 h-6 w-[78%] rounded-[50%] bg-ink/20 blur-xl" />
      </div>
      <figcaption className="mt-5 flex items-center gap-1.5 text-sm text-ink-3">
        <ArrowsClockwise weight="bold" className="size-4" /> {flipped ? "tap to see the front" : "tap or swipe to see your marks"}
      </figcaption>
    </figure>
  );
}
