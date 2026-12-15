import type { Engine, Scene } from "./engine";

/**
 * Night sky: single squares twinkle in and out, and every 6–14 s a shooting
 * star streaks across. In light mode the same scene reads as dust in sunlight.
 *
 * A shooting star is just a diagonal row of sparks, each starting a little
 * later than the one before it, so the bright head travels and the tail
 * fades behind it.
 */
export function nightSky(): Scene {
  let acc = 0;
  let nextStar = 0;

  function shootingStar(e: Engine, t: number) {
    const len = 16 + ((e.rand() * 16) | 0);
    const slope = 0.3 + e.rand() * 0.3;
    const x0 = (e.rand() * e.cols * 0.7) | 0;
    const y0 = (e.rand() * e.rows * 0.45) | 0;
    for (let i = 0; i < len; i++) {
      const x = x0 + i;
      const y = y0 + Math.round(i * slope);
      const head = 1 - (i / len) * 0.35;
      e.spark(x, y, 0.95 * head, 2, i * 24, 520, t);
      if (e.rand() < 0.35) e.spark(x - 1, y + 1, 0.3, 2, i * 24 + 60, 420, t); // a little glitter
    }
  }

  return {
    reset(_e, t) {
      acc = 0;
      nextStar = t + 2500 + Math.random() * 3000;
    },
    step(e, dt, t) {
      // ~1 new twinkle per 90 ms on a 1440x900 screen; scaled by area so phones aren't busier
      const every = 90 * Math.min(4, 9000 / Math.max(1, e.cols * e.rows));
      acc += dt;
      while (acc > every) {
        acc -= every;
        const x = (e.rand() * e.cols) | 0;
        const y = (e.rand() * e.rows) | 0;
        const bright = e.rand() < 0.1;
        const q = e.rand();
        const c = q < 0.8 ? 0 : q < 0.92 ? 1 : 2;
        e.spark(x, y, bright ? 0.85 : 0.18 + e.rand() * 0.3, c, e.rand() * 300, bright ? 1800 : 2600 + e.rand() * 2600, t);
      }
      if (t > nextStar) {
        shootingStar(e, t);
        nextStar = t + 6000 + e.rand() * 8000;
      }
    },
  };
}
