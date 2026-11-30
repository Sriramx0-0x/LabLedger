"use client";
/** Shared paper parts of the desk calendar, used by the CSS tent and printed into the 3D one. */

export function Holes({ flipped }: { flipped?: boolean }) {
  return (
    <div aria-hidden className={`absolute inset-x-[4%] ${flipped ? "bottom-[1.6%]" : "top-[1.6%]"} flex justify-between`}>
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="size-[7px] rounded-full bg-[#3a2f22] shadow-[inset_0_1px_1px_rgb(0_0_0/.6)]" />
      ))}
    </div>
  );
}

/** Metal coils over the hinge. */
export function Binding() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-[4%] -top-[14px] flex h-[30px] justify-between"
      style={{ transform: "translateZ(8px)" }}
    >
      {Array.from({ length: 18 }, (_, i) => (
        <svg key={i} viewBox="0 0 10 30" className="h-full w-[10px] overflow-visible">
          <defs>
            <linearGradient id={`coil${i}`} x1="0" x2="1">
              <stop offset="0" stopColor="#5d6168" />
              <stop offset=".45" stopColor="#f1f3f6" />
              <stop offset="1" stopColor="#7a7e85" />
            </linearGradient>
          </defs>
          <path d="M5 2 C 11 2, 11 15, 5 16 C -1 17, -1 28, 5 28" fill="none" stroke="#2a2620" strokeWidth="3.6" strokeLinecap="round" />
          <path
            d="M5 2 C 11 2, 11 15, 5 16 C -1 17, -1 28, 5 28"
            fill="none"
            stroke={`url(#coil${i})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      ))}
    </div>
  );
}

/** Tent size for the current viewport (the CSS tent sizes itself with the same rule). */
export function tentSize(compact: boolean) {
  const w = compact ? window.innerWidth * 0.88 : Math.min(640, window.innerWidth * 0.9);
  return { w, h: w * (compact ? 1.08 : 0.8) };
}
