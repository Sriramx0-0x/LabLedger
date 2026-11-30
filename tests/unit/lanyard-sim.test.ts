import { describe, expect, it } from "vitest";
import { LanyardSim } from "@/components/student/lanyard-sim";

const make = () => new LanyardSim({ anchor: [0, 4, 0], joint: [0, 2, 0], rod: 2.8 });
const run = (s: LanyardSim, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) s.update(1 / 60);
};

describe("lanyard physics", () => {
  it("hangs straight below the anchor and stays finite", () => {
    const s = make();
    s.breeze = 0;
    run(s, 5);
    const [x, y] = s.card;
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    expect(Math.abs(x)).toBeLessThan(0.01);
    expect(y).toBeCloseTo(4 - 2 - 2.8, 1);
  });

  it("the card-to-clip rod never stretches, even when yanked", () => {
    const s = make();
    s.grab();
    s.moveTo(20, -20);
    run(s, 1);
    s.release();
    run(s, 0.5);
    const [jx, jy, jz] = s.joint;
    const [cx, cy, cz] = s.card;
    expect(Math.hypot(cx - jx, cy - jy, cz - jz)).toBeCloseTo(2.8, 2);
  });

  it("keeps a thrown card's momentum, then settles back", () => {
    const s = make();
    s.breeze = 0;
    s.grab();
    for (let i = 0; i < 30; i++) {
      s.moveTo(-1 + i * 0.1, -0.5);
      s.update(1 / 60);
    }
    s.release();
    expect(s.cardVelocity[0]).toBeGreaterThan(1);
    run(s, 25);
    expect(Math.abs(s.card[0])).toBeLessThan(0.05);
  });

  it("flips between front and back and the spin settles on the target", () => {
    const s = make();
    expect(s.flip()).toBe(true);
    run(s, 3);
    expect(s.spin).toBeCloseTo(Math.PI, 2);
    expect(s.flip(-1)).toBe(false);
    run(s, 3);
    expect(s.spin).toBeCloseTo(0, 2);
  });
});
