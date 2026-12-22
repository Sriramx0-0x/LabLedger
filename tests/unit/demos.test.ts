import { describe, expect, it } from "vitest";
import { BINS, bars, descent, galton, hanoi, kmeans, loss } from "@/components/shell/backdrop/demos";
import { CORNERS } from "@/components/shell/backdrop/figures";

/** The figures behind every page must show what they claim to: a real sort, a real descent. */
describe("desk figures", () => {
  it("the bars end up in order, and are never fewer or more than the same eight", () => {
    const heights = (t: number) => bars(t).filter((_, i) => i % 4 === 1);
    const inOrder = heights(0.62 * 30);
    expect(inOrder).toEqual([...inOrder].sort((a, b) => a - b));
    for (let t = 0; t < 40; t += 0.3) expect(heights(t).sort((a, b) => a - b)).toEqual(inOrder);
  });

  it("the ball finishes lower than it started, on the surface", () => {
    for (const lap of [0, 1, 2, 3]) {
      const [, start] = descent(lap * 7);
      const [x, end, z] = descent(lap * 7 + 6.9);
      expect(end).toBeLessThan(start);
      expect(end).toBeCloseTo(loss(x, z));
    }
  });

  it("the tower moves by the rules: only the top disc, never onto a smaller one, and all four end on the last peg", () => {
    for (let t = 0; t < 19; t += 0.1) {
      const discs = [0, 1, 2, 3].map((i) => hanoi(t).slice(i * 4, i * 4 + 4) as [number, number, number, number]);
      expect(discs.filter((d) => d[3]).length).toBeLessThanOrEqual(1);
      const resting = discs.filter((d) => !d[3]);
      for (const a of resting) for (const b of resting) if (a[0] === b[0] && a[1] > b[1]) expect(a[2]).toBeLessThan(b[2]);
    }
    const end = hanoi(19.5);
    expect([0, 4, 8, 12].map((i) => end[i])).toEqual([0.96, 0.96, 0.96, 0.96]);
  });

  it("the 64 balls fall into the exact bell curve", () => {
    expect(
      galton(22)
        .slice(0, BINS * 4)
        .filter((_, i) => i % 4 === 0),
    ).toEqual([1, 6, 15, 20, 15, 6, 1]);
  });

  it("each centre settles in the middle of its own points", () => {
    for (const t of [11.5, 23.5]) {
      const texel = kmeans(t).flatMap((_, i, all) => (i % 4 ? [] : [all.slice(i, i + 4)]));
      const links = texel.slice(27, 51); // point x, y, then its centre's x, y
      for (const [x = 0, y = 0] of texel.slice(24, 27)) {
        const own = links.filter((l) => l[2] === x && l[3] === y);
        expect(own.length).toBeGreaterThan(0);
        expect(own.reduce((sum, l) => sum + (l[0] ?? 0), 0) / own.length).toBeCloseTo(x);
        expect(own.reduce((sum, l) => sum + (l[1] ?? 0), 0) / own.length).toBeCloseTo(y);
      }
    }
  });

  it("every figure always sends the shader the same amount of real numbers", () => {
    for (const { data, name } of CORNERS.flat()) {
      if (!data) continue;
      const size = data(0, [0, 0]).length;
      expect(size % 4, name).toBe(0);
      for (let t = 0; t < 60; t += 0.7) {
        expect(data(t, [0.3, 0.1]).length, name).toBe(size);
        expect(data(t, [0.3, 0.1]).every(Number.isFinite), name).toBe(true);
      }
    }
  });
});
