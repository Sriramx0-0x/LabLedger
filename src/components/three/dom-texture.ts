/**
 * Print real DOM into WebGL textures. The 3D card and calendar draw exactly
 * the same React markup as their CSS versions, photographed at high resolution,
 * so every label, mark and font stays identical between the two.
 */
import { domToCanvas } from "modern-screenshot";
import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";

/** Pixel density for printed textures: sharp on phones without wasting memory. */
export function printScale() {
  return Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
}

export async function printNode(node: HTMLElement, scale = printScale()) {
  await document.fonts?.ready;
  return domToCanvas(node, { scale, backgroundColor: null, width: node.offsetWidth, height: node.offsetHeight });
}

export function canvasTexture(canvas: HTMLCanvasElement, anisotropy = 8) {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Where a child sits inside a printed node, as 0..1 texture coordinates (v measured from the top). */
export function uvRect(root: HTMLElement, el: Element) {
  const a = root.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return {
    u0: (b.left - a.left) / a.width,
    v0: (b.top - a.top) / a.height,
    u1: (b.right - a.left) / a.width,
    v1: (b.bottom - a.top) / a.height,
  };
}
