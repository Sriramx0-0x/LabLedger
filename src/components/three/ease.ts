/** CSS-style cubic-bezier easing, so 3D motion uses the same curves as the Framer/CSS versions. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) {
      const e = x(t) - p;
      const d = dx(t);
      if (Math.abs(e) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return y(Math.min(1, Math.max(0, t)));
  };
}

/** Tween numeric fields of an object inside a render loop. `step(dt)` advances every running tween. */
export class Tweens<T extends Record<string, number>> {
  private list: { key: keyof T; from: number; to: number; t: number; dur: number; ease: (p: number) => number; done: () => void }[] = [];
  private springs: { key: keyof T; to: number; v: number; k: number; c: number; done: () => void }[] = [];
  constructor(readonly v: T) {}

  to(target: Partial<T>, dur: number, ease: (p: number) => number) {
    const keys = Object.keys(target) as (keyof T)[];
    return Promise.all(
      keys.map(
        (key) =>
          new Promise<void>((done) => {
            this.list = this.list.filter((a) => a.key !== key);
            this.springs = this.springs.filter((a) => a.key !== key);
            this.list.push({ key, from: this.v[key], to: target[key] as number, t: 0, dur, ease, done });
          }),
      ),
    ).then(() => undefined);
  }

  /** Damped spring like Framer's { type: "spring", stiffness, damping } (mass 1). */
  spring(key: keyof T, to: number, stiffness: number, damping: number) {
    return new Promise<void>((done) => {
      this.list = this.list.filter((a) => a.key !== key);
      this.springs = this.springs.filter((a) => a.key !== key);
      this.springs.push({ key, to, v: 0, k: stiffness, c: damping, done });
    });
  }

  step(dt: number) {
    const v = this.v as Record<keyof T, number>;
    for (const a of this.list) {
      a.t = Math.min(a.dur, a.t + dt);
      v[a.key] = a.from + (a.to - a.from) * a.ease(a.dur ? a.t / a.dur : 1);
    }
    for (const a of this.list) if (a.t >= a.dur) a.done();
    this.list = this.list.filter((a) => a.t < a.dur);

    const h = 1 / 240;
    for (const s of this.springs) {
      for (let t = 0; t < dt; t += h) {
        const x = v[s.key];
        s.v += (s.k * (s.to - x) - s.c * s.v) * h;
        v[s.key] = x + s.v * h;
      }
      if (Math.abs(s.v) < 0.002 && Math.abs(s.to - v[s.key]) < 0.001) {
        v[s.key] = s.to;
        s.done();
        s.k = -1;
      }
    }
    this.springs = this.springs.filter((s) => s.k >= 0);
  }
}
