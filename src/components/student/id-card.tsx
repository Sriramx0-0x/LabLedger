"use client";
/**
 * Lanyard student ID: a laminated portrait badge hanging from a strap.
 *  - idle: sways gently from the clip (pendulum)
 *  - pointer: tilts toward the cursor, sheen + hologram follow
 *  - click / tap / drag sideways: flips to the performance side
 * The card is a solid object: front and back faces sit either side of an
 * opaque core, and each face is shown only while it faces the viewer
 * (driven by the real rotation), so nothing is ever see-through.
 */
import { ArrowsClockwise } from "@phosphor-icons/react";
import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useCan3D } from "@/components/three/use-3d";
import { Back, Front, H, type IdCardProps, W } from "./id-card-faces";

const THICK = 3; // px between the faces

/** The WebGL card: loaded only on devices that can run it (three.js stays out of every other page). */
const IdCard3D = dynamic(() => import("./id-card-3d").then((m) => m.IdCard3D), { ssr: false, loading: () => <Reserve /> });

/** Same footprint as the hanging card, so nothing shifts while the right version loads. */
export const CARD_BLOCK_HEIGHT = H + 210;
function Reserve() {
  return <div aria-hidden className="mx-auto w-full max-w-[360px]" style={{ height: CARD_BLOCK_HEIGHT }} />;
}

/**
 * Lanyard student ID. A real 3D card on a strap where WebGL is available and
 * motion is welcome; otherwise the CSS card below, with the same faces.
 */
export function IdCard(props: IdCardProps) {
  const mode = useCan3D();
  if (mode === "pending") return <Reserve />;
  return mode === "3d" ? <IdCard3D {...props} /> : <IdCardFlat {...props} />;
}

export function IdCardFlat(props: IdCardProps) {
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

  // idle pendulum sway from the clip
  const sway = useMotionValue(0);
  useEffect(() => {
    if (reduced) return;
    const a = animate(sway, [-2.2, 2.2], { duration: 3.6, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" });
    return () => a.stop();
  }, [reduced, sway]);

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
        <motion.div
          className="flex flex-col items-center"
          style={{ rotateZ: sway, transformOrigin: "50% 0%" }}
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 90, damping: 11, delay: 0.25 }}
        >
          <Lanyard />

          <motion.button
            type="button"
            onClick={toggle}
            aria-pressed={flipped}
            aria-label={flipped ? "Show the front of your ID card" : "Show your performance on the back of the card"}
            className="relative -mt-1 block cursor-pointer rounded-[18px] outline-offset-8"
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
      </div>
      <figcaption className="mt-5 flex items-center gap-1.5 font-hand text-lg text-ink-3">
        <ArrowsClockwise weight="bold" className="size-4" /> {flipped ? "tap to see the front" : "tap or swipe to see your marks"}
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ lanyard */
function Lanyard() {
  return (
    <div aria-hidden className="relative flex flex-col items-center" style={{ width: 80 }}>
      {/* strap rising out of view */}
      <div
        className="relative h-24 w-7 overflow-hidden border-x border-ink/40"
        style={{
          background:
            "linear-gradient(90deg, #b01c1c 0 3px, #1f1e4d 3px, #2b2a66 30%, #3a3980 50%, #2b2a66 70%, #1f1e4d calc(100% - 3px), #b01c1c calc(100% - 3px))",
          maskImage: "linear-gradient(to bottom, transparent, black 35%)",
        }}
      >
        <span
          className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap font-mono text-[7px] font-bold tracking-[0.3em] text-paper-light/85"
          style={{ writingMode: "vertical-rl" }}
        >
          NIE · MYSORE · NIE
        </span>
      </div>
      {/* metal clip */}
      <svg viewBox="0 0 40 46" className="-mt-0.5 h-[46px] w-10">
        <defs>
          <linearGradient id="metal" x1="0" x2="1">
            <stop offset="0" stopColor="#7c7f86" />
            <stop offset=".45" stopColor="#e7e9ee" />
            <stop offset=".6" stopColor="#b6bac2" />
            <stop offset="1" stopColor="#6d7077" />
          </linearGradient>
        </defs>
        <rect x="12" y="0" width="16" height="10" rx="2" fill="url(#metal)" stroke="#1f1a14" strokeWidth="1" />
        <path d="M14 10h12v12a6 6 0 0 1-12 0z" fill="url(#metal)" stroke="#1f1a14" strokeWidth="1" />
        <path d="M20 26v8a6 6 0 0 1-6 6h-1" fill="none" stroke="url(#metal)" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M20 26v8a6 6 0 0 1-6 6h-1" fill="none" stroke="#1f1a14" strokeWidth="0.8" strokeLinecap="round" />
        <circle cx="20" cy="16" r="2" fill="#1f1a14" opacity=".5" />
      </svg>
    </div>
  );
}
