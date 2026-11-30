/**
 * Lanyard physics, small enough to need no physics engine.
 *
 *   anchor ●  (fixed, above the view)
 *          │  strap: a chain of light particles. Links only resist stretching,
 *          │  so the strap goes slack when the card is thrown up.
 *   joint  ●  the clip
 *          ┃  rigid rod: clip → card centre
 *   card   ■  one heavy particle. The card hangs along joint → card.
 *
 * Verlet integration at a fixed 120 Hz step. While held, the card follows the
 * pointer; on release it keeps the velocity it had, so it can be thrown.
 *
 * The spin around the strap (flip to the back, flick to turn) is a separate
 * spring: it has no effect on the swing, exactly like a real badge.
 */
export type Vec3 = [number, number, number];

const STEP = 1 / 120;
const ITERATIONS = 14;

export type LanyardOptions = {
  anchor: Vec3;
  joint: Vec3;
  rod: number; // joint → card centre
  links?: number;
  gravity?: number;
  damping?: number; // velocity kept per step
};

export class LanyardSim {
  readonly n: number; // particles: 0 = anchor … n-2 = joint, n-1 = card
  readonly pos: Float64Array;
  readonly prev: Float64Array;
  private readonly inv: Float64Array;
  private readonly link: number;
  private readonly rod: number;
  private readonly reach: number;
  private readonly gravity: number;
  private readonly damping: number;
  private acc = 0;
  private time = 0;

  held = false;
  private target: Vec3 = [0, 0, 0];
  /** Gentle breeze for the idle sway (0 = still air). */
  breeze = 1;

  /** Spin around the strap, in radians: 0 = front, π = back. */
  spin = 0;
  spinVel = 0;
  spinTarget = 0;

  constructor(o: LanyardOptions) {
    const links = o.links ?? 10;
    this.n = links + 2;
    this.pos = new Float64Array(this.n * 3);
    this.prev = new Float64Array(this.n * 3);
    this.inv = new Float64Array(this.n);
    this.gravity = o.gravity ?? 30;
    this.damping = o.damping ?? 0.995;
    this.rod = o.rod;
    const [ax, ay, az] = o.anchor;
    const [jx, jy, jz] = o.joint;
    this.link = Math.hypot(jx - ax, jy - ay, jz - az) / links;
    this.reach = this.link * links + this.rod;
    for (let i = 0; i <= links; i++) {
      const t = i / links;
      this.set(i, ax + (jx - ax) * t, ay + (jy - ay) * t, az + (jz - az) * t);
      this.inv[i] = i === 0 ? 0 : 1;
    }
    this.set(this.n - 1, jx, jy - this.rod, jz);
    this.inv[this.n - 1] = 0.08; // the card outweighs the strap
  }

  private set(i: number, x: number, y: number, z: number) {
    this.pos.set([x, y, z], i * 3);
    this.prev.set([x, y, z], i * 3);
  }

  get joint(): Vec3 {
    const i = (this.n - 2) * 3;
    return [this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0];
  }

  get card(): Vec3 {
    const i = (this.n - 1) * 3;
    return [this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0];
  }

  /** Card velocity in units per second. */
  get cardVelocity(): Vec3 {
    const i = (this.n - 1) * 3;
    const p = this.pos;
    const q = this.prev;
    return [((p[i] ?? 0) - (q[i] ?? 0)) / STEP, ((p[i + 1] ?? 0) - (q[i + 1] ?? 0)) / STEP, ((p[i + 2] ?? 0) - (q[i + 2] ?? 0)) / STEP];
  }

  /** Move everything except the anchor by an offset (used to drop the card in). */
  lift(dy: number) {
    for (let i = 1; i < this.n; i++) {
      this.pos[i * 3 + 1] = (this.pos[i * 3 + 1] ?? 0) + dy;
      this.prev[i * 3 + 1] = (this.prev[i * 3 + 1] ?? 0) + dy;
    }
  }

  grab() {
    this.held = true;
    this.target = this.card;
  }

  /** Where the held card's centre should go (clamped to what the strap can reach). */
  moveTo(x: number, y: number, z = 0) {
    const ax = this.pos[0] ?? 0;
    const ay = this.pos[1] ?? 0;
    const az = this.pos[2] ?? 0;
    let dx = x - ax;
    let dy = y - ay;
    let dz = z - az;
    const d = Math.hypot(dx, dy, dz);
    const max = this.reach * 0.995;
    if (d > max) {
      dx *= max / d;
      dy *= max / d;
      dz *= max / d;
    }
    this.target = [ax + dx, ay + dy, az + dz];
  }

  release() {
    this.held = false;
  }

  /**
   * Turn to the other face (direction picks which way it turns over to the back).
   * Always within one turn, so the strap never winds up. Returns true when the back shows.
   */
  flip(direction = 1) {
    this.spinTarget = this.spinTarget === 0 ? Math.PI * (Math.sign(direction) || 1) : 0;
    return this.showingBack;
  }

  get showingBack() {
    return this.spinTarget !== 0;
  }

  /** Advance by a frame of any length; the simulation itself always steps at 120 Hz. */
  update(dt: number) {
    this.acc += Math.min(dt, 1 / 20);
    while (this.acc >= STEP) {
      this.step();
      this.acc -= STEP;
    }
  }

  private step() {
    this.time += STEP;
    const p = this.pos;
    const q = this.prev;
    const g = this.gravity * STEP * STEP;
    const card = this.n - 1;
    // the breeze: a slow push on the card, like the original sway
    const wind = this.held ? 0 : this.breeze * 0.9 * Math.sin((this.time * Math.PI * 2) / 3.6) * STEP * STEP;

    for (let i = 1; i < this.n; i++) {
      const k = i * 3;
      if (i === card && this.held) {
        q[k] = p[k] ?? 0;
        q[k + 1] = p[k + 1] ?? 0;
        q[k + 2] = p[k + 2] ?? 0;
        // follow the pointer closely but not rigidly, so fast moves stay smooth
        p[k] = (p[k] ?? 0) + (this.target[0] - (p[k] ?? 0)) * 0.35;
        p[k + 1] = (p[k + 1] ?? 0) + (this.target[1] - (p[k + 1] ?? 0)) * 0.35;
        p[k + 2] = (p[k + 2] ?? 0) + (this.target[2] - (p[k + 2] ?? 0)) * 0.35;
        continue;
      }
      for (let a = 0; a < 3; a++) {
        const c = p[k + a] ?? 0;
        const v = (c - (q[k + a] ?? 0)) * this.damping;
        q[k + a] = c;
        p[k + a] = c + v + (a === 1 ? -g : 0) + (a === 0 && i === card ? wind : 0);
      }
      // keep it near the page plane: a soft pull back to z = 0
      p[k + 2] = (p[k + 2] ?? 0) * 0.997;
    }

    const inv = this.inv;
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0; i < card; i++) {
        const isRod = i === card - 1;
        this.constrain(i, i + 1, isRod ? this.rod : this.link, isRod, i + 1 === card && this.held ? 0 : (inv[i + 1] ?? 0));
      }
    }

    // spin spring: slightly under-damped so a flip settles with a small wobble
    const k = 70;
    const c = 10;
    this.spinVel += (k * (this.spinTarget - this.spin) - c * this.spinVel) * STEP;
    this.spin += this.spinVel * STEP;
  }

  private constrain(a: number, b: number, len: number, rigid: boolean, invB: number) {
    const p = this.pos;
    const i = a * 3;
    const j = b * 3;
    const dx = (p[j] ?? 0) - (p[i] ?? 0);
    const dy = (p[j + 1] ?? 0) - (p[i + 1] ?? 0);
    const dz = (p[j + 2] ?? 0) - (p[i + 2] ?? 0);
    const d = Math.hypot(dx, dy, dz) || 1e-9;
    if (!rigid && d <= len) return; // a strap can go slack
    const invA = this.inv[a] ?? 0;
    const w = invA + invB;
    if (w === 0) return;
    const diff = (d - len) / d / w;
    p[i] = (p[i] ?? 0) + dx * diff * invA;
    p[i + 1] = (p[i + 1] ?? 0) + dy * diff * invA;
    p[i + 2] = (p[i + 2] ?? 0) + dz * diff * invA;
    p[j] = (p[j] ?? 0) - dx * diff * invB;
    p[j + 1] = (p[j + 1] ?? 0) - dy * diff * invB;
    p[j + 2] = (p[j + 2] ?? 0) - dz * diff * invB;
  }
}
