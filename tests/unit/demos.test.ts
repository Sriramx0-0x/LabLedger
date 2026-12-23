import { describe, expect, it } from "vitest";
import {
  BINS,
  bars,
  descent,
  galton,
  type Hand,
  hanoi,
  kmeans,
  loss,
  network,
  routes,
  slide,
  tree,
} from "@/components/shell/backdrop/demos";
import { CORNERS, playground } from "@/components/shell/backdrop/figures";

/** The figures behind every page must show what they claim to: a real sort, a real descent. */
describe("desk figures", () => {
  it("can be played with at sign-in and on the student dashboard, never beside the code editor or for teachers", () => {
    expect(playground("/login")).toBe("sign-in");
    expect(playground("/student")).toBe("dashboard");
    for (const path of ["/student/code/1", "/student/profile", "/scan/x", "/teacher", "/teacher/bcs103/1"])
      expect(playground(path)).toBeUndefined();
  });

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
      const size = data(0, [0, 0], [0, 0, 0, 0]).length;
      expect(size % 4, name).toBe(0);
      for (let t = 0; t < 60; t += 0.7) {
        const hand: Hand = [Math.sin(t) * 1.4, Math.cos(t * 1.7) * 1.4, (t % 2) / 2, t % 5]; // the mouse anywhere on it
        expect(data(t, [0.3, 0.1], hand).length, name).toBe(size);
        expect(data(t, [0.3, 0.1], hand).every(Number.isFinite), name).toBe(true);
      }
    }
  });

  describe("with the mouse on them", () => {
    const lit = (data: number[], dots: number) => Array.from({ length: dots }, (_, i) => i).filter((i) => (data[i * 4 + 3] ?? 0) > 0.05);

    it("sliding across runs the clock from start to end, and letting go gives the figure its own time back", () => {
      expect([-1.4, 0, 1.4].map((x) => slide(7, [x, 0, 1, 0], 20))).toEqual([0, 10, 20]);
      expect(slide(7, [1.4, 0, 0, 0], 20)).toBe(7);
    });

    it("the ball waits under the mouse, then rolls down from there", () => {
      const at = (still: number) => descent(3 + still, [0, 0], [0.5, 0.2, 1, still]);
      expect(at(0)).toEqual(at(0.3));
      const [x, end, z] = at(6);
      expect(end).toBeLessThan(at(0)[1] ?? 0);
      expect(end).toBeCloseTo(loss(x, z));
    });

    it("only the input beside the mouse fires, and the search ends at the ball under it", () => {
      expect([0.8, 0, -0.8].map((y) => lit(network(0.3, 0, [0, y, 1, 0]), 3))).toEqual([[0], [1], [2]]);
      expect([-1.2, -0.4, 0.4, 1.2].map((x) => lit(tree(3, 0, [x, 0, 1, 0]), 7).at(-1))).toEqual([3, 4, 5, 6]);
    });

    it("a centre follows the mouse, and every point still belongs to its nearest centre", () => {
      const data = kmeans(11.5, [0.2, 0.6, 1, 0]);
      const centres = [24, 25, 26].map((i) => data.slice(i * 4, i * 4 + 2));
      const far = (a: number[], b: number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));
      const rest = kmeans(11.5);
      const before = [24, 25, 26].map((i) => far(rest.slice(i * 4, i * 4 + 2), [0.2, 0.6]));
      expect(Math.min(...centres.map((c) => far(c, [0.2, 0.6])))).toBeLessThan(Math.min(...before));
      for (let i = 27; i < 51; i++) {
        const [px = 0, py = 0, cx = 0, cy = 0] = data.slice(i * 4, i * 4 + 4);
        expect(far([px, py], [cx, cy])).toBeCloseTo(Math.min(...centres.map((c) => far([px, py], c))));
      }
    });

    it("the message goes to a real spot on the globe, and beside the globe nothing changes", () => {
      const to = routes(5, [0.4, 0.1], [0.5, -0.3, 1, 0]).slice(4, 7);
      expect(Math.hypot(...to)).toBeCloseTo(1, 2);
      expect(routes(5, [0, 0], [1.3, 0.5, 1, 0])).toEqual(routes(5));
    });
  });
});
