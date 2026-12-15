import type { Scene } from "./engine";

/**
 * Drift: the fixed staff background (from the v2/v3 mockups). Small clusters of
 * one to four squares grow in and fade out at random, mostly in the main colour
 * with the odd highlight. Calm enough to sit behind a marks table all day; the
 * event pulses (check-in, new QR code) are the only bright moments.
 */
export function drift(): Scene {
  let acc = 0;
  return {
    reset() {
      acc = 0;
    },
    step(e, dt, t) {
      // ~1 cluster per 130 ms on a 1440x900 screen, scaled by area so phones aren't busier
      const every = 130 * Math.min(4, 9000 / Math.max(1, e.cols * e.rows));
      acc += dt;
      while (acc > every) {
        acc -= every;
        const x = (e.rand() * e.cols) | 0;
        const y = (e.rand() * e.rows) | 0;
        const q = e.rand();
        const c = q < 0.82 ? 0 : q < 0.92 ? 2 : 1;
        const pk = 0.16 + e.rand() * 0.2;
        const d = 2400 + e.rand() * 1800;
        e.spark(x, y, pk, c, 0, d, t);
        if (e.rand() < 0.5) e.spark(x + 1, y, pk, c, e.rand() * 240, d, t);
        if (e.rand() < 0.35) {
          e.spark(x, y + 1, pk, c, e.rand() * 240, d, t);
          e.spark(x + 1, y + 1, pk, c, e.rand() * 240, d, t);
        }
      }
    },
  };
}
