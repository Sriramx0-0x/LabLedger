"use client";
import { motion } from "framer-motion";

/** A bullet-head push pin, as if stuck into the day. Drops in with a little bounce. */
export function Pin({ count = 1, className }: { count?: number; className?: string }) {
  return (
    <motion.span
      aria-hidden
      className={className}
      initial={{ y: -26, scale: 1.5, opacity: 0, rotate: -40 }}
      animate={{ y: 0, scale: 1, opacity: 1, rotate: -22 }}
      transition={{ type: "spring", stiffness: 520, damping: 18 }}
      style={{ display: "inline-block", transformOrigin: "50% 90%" }}
    >
      <svg width="20" height="26" viewBox="0 0 20 26" className="drop-shadow-[1px_2px_1px_rgb(0_0_0/0.35)]">
        <defs>
          <radialGradient id="pinHead" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#ff9b84" />
            <stop offset=".45" stopColor="#c8402b" />
            <stop offset="1" stopColor="#6e1c10" />
          </radialGradient>
          <linearGradient id="pinNeedle" x1="0" x2="1">
            <stop offset="0" stopColor="#9a9da3" />
            <stop offset=".5" stopColor="#eef0f3" />
            <stop offset="1" stopColor="#8b8e94" />
          </linearGradient>
        </defs>
        <path d="M9 15.5 L10 25.5 L11 15.5 Z" fill="url(#pinNeedle)" stroke="#55585e" strokeWidth=".4" />
        <circle cx="10" cy="9" r="7.5" fill="url(#pinHead)" stroke="#4a140b" strokeWidth=".8" />
        <ellipse cx="7.6" cy="6.4" rx="2.2" ry="1.4" fill="#fff" opacity=".7" />
      </svg>
      {count > 1 && (
        <span className="absolute -right-2 -top-1 flex size-4 items-center justify-center rounded-full border border-ink bg-marker font-mono text-[9px] font-bold text-ink">
          {count}
        </span>
      )}
    </motion.span>
  );
}
