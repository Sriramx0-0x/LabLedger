/**
 * Main-thread side of the off-thread page curl.
 *
 * One transparent canvas sits over the whole viewport for the life of the app;
 * its drawing is handed to a long-lived worker (see curl.worker.ts) while the
 * user is idle, so WebGL, shaders and the mesh are ready before any click.
 *
 * turn(): called at the instant the new page commits, before it is painted.
 *  - the old page's photo goes under the GL canvas as a cover for the very
 *    first frame, and removes itself 120 ms later via a compositor animation
 *    (no main-thread work needed, even if the new page is busy mounting)
 *  - the photo is handed to the worker as an ImageBitmap, synchronously
 *  - the worker draws it flat on its next frame and bends it away
 */
import type { Snapshot } from "./snapshot";

const PAPER: [number, number, number] = [0.98, 0.96, 0.92];
const DURATION = 1150;

let worker: Worker | null = null;
let ready = false;
let onDone: (() => void) | null = null;
let cover: HTMLCanvasElement | null = null;

export function supported() {
  return (
    typeof window !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    "transferControlToOffscreen" in HTMLCanvasElement.prototype &&
    typeof Worker !== "undefined"
  );
}

/** Create the overlay canvas + worker. Cheap to call repeatedly. */
export function warmEngine() {
  if (worker || !supported()) return;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.setAttribute("data-no-snapshot", "");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", zIndex: "39", pointerEvents: "none" });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  document.body.appendChild(canvas);
  try {
    const offscreen = canvas.transferControlToOffscreen();
    worker = new Worker(new URL("./curl.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ type: string }>) => {
      if (e.data.type === "ready") ready = true;
      else if (e.data.type === "done") finish();
      else if (e.data.type === "error") {
        ready = false;
        finish();
      }
    };
    worker.onerror = () => {
      ready = false;
      finish();
    };
    worker.postMessage({ type: "setup", canvas: offscreen, paper: PAPER }, [offscreen]);
  } catch {
    canvas.remove();
    worker = null;
  }
}

function finish() {
  cover?.remove();
  cover = null;
  const cb = onDone;
  onDone = null;
  cb?.();
}

/** Start a turn off the main thread. Returns false if the engine isn't ready (caller falls back). */
export function turn(snap: Snapshot, done: () => void): boolean {
  if (!worker || !ready) return false;
  // a turn already running: finish it first
  if (onDone) finish();
  onDone = done;

  // cover: identical to the old page, under the GL canvas, gone after 120 ms on the compositor
  cover = snap.canvas;
  cover.setAttribute("aria-hidden", "true");
  cover.setAttribute("data-no-snapshot", "");
  Object.assign(cover.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    zIndex: "38",
    pointerEvents: "none",
    willChange: "opacity",
    animation: "curl-cover-out 1ms linear 120ms forwards",
  });
  document.body.appendChild(cover);

  // synchronous hand-off of the pixels
  const oc = new OffscreenCanvas(snap.canvas.width, snap.canvas.height);
  oc.getContext("2d")?.drawImage(snap.canvas, 0, 0);
  const bitmap = oc.transferToImageBitmap();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const duration = DURATION * (Number(localStorage.getItem("curlSlow")) || 1);
  worker.postMessage(
    {
      type: "turn",
      bitmap,
      w: snap.w,
      h: snap.h,
      pxW: Math.round(snap.w * dpr),
      pxH: Math.round(snap.h * dpr),
      duration,
    },
    [bitmap],
  );
  return true;
}
