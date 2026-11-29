/// <reference lib="webworker" />
/**
 * Long-lived page-curl renderer, off the main thread.
 *
 * "setup" (once, while idle): takes the always-present overlay canvas, creates
 * the WebGL context, shaders and mesh, and leaves the canvas transparent.
 * "turn": receives the old page as an ImageBitmap, draws it flat on the next
 * frame and bends it away. OffscreenCanvas frames go straight to the
 * compositor, so this runs smoothly even while the main thread is busy
 * mounting the new page.
 */
import { CurlRenderer } from "./curl-renderer";

type Setup = { type: "setup"; canvas: OffscreenCanvas; paper: [number, number, number] };
type Turn = { type: "turn"; bitmap: ImageBitmap; w: number; h: number; pxW: number; pxH: number; duration: number };

/** Flicked page: moving from the first frame, settling softly (no slow ease-in). */
const ease = (t: number) => 1 - (1 - t) ** 2.6;
const scope = self as unknown as DedicatedWorkerGlobalScope;
const nextFrame = (cb: (t: number) => void) =>
  typeof scope.requestAnimationFrame === "function" ? scope.requestAnimationFrame(cb) : setTimeout(() => cb(performance.now()), 16);

let renderer: CurlRenderer | null = null;
let running = 0;

scope.onmessage = (e: MessageEvent<Setup | Turn>) => {
  const m = e.data;
  if (m.type === "setup") {
    try {
      renderer = new CurlRenderer(m.canvas, null, m.canvas.width, m.canvas.height, m.paper);
      renderer.clear();
      scope.postMessage({ type: "ready" });
    } catch (err) {
      scope.postMessage({ type: "error", message: String(err) });
    }
    return;
  }
  if (m.type === "turn") {
    if (!renderer) {
      m.bitmap.close();
      scope.postMessage({ type: "done" });
      return;
    }
    const r = renderer;
    const id = ++running;
    r.setPage(m.bitmap, m.w, m.h, m.pxW, m.pxH);
    m.bitmap.close();
    r.render(0);
    const start = performance.now();
    const tick = (now: number) => {
      if (id !== running) return; // a newer turn took over
      const t = Math.min(1, (now - start) / m.duration);
      r.render(ease(t));
      if (t < 1) nextFrame(tick);
      else {
        r.clear();
        scope.postMessage({ type: "done" });
      }
    };
    nextFrame(tick);
  }
};
