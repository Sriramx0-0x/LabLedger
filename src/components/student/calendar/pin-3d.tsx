"use client";
/**
 * A bullet-head push pin in 3D, stuck into a calendar day.
 * On mount it drops in along the page normal, spinning, punches into the
 * paper with a little overshoot and wobbles to rest, the 3D counterpart of pin.tsx.
 * Its origin is the point where the needle enters the paper; +Y is along the needle, out of the page.
 */
import { useFrame } from "@react-three/fiber";
import { type ReactNode, useMemo, useRef } from "react";
import * as THREE from "three";

let shared: { head: THREE.LatheGeometry; needle: THREE.ConeGeometry; shadow: THREE.CircleGeometry; shadowTex: THREE.Texture } | null = null;

function parts() {
  if (shared) return shared;
  // profile (radius, height) from the paper up: collar, waist, bullet body, rounded nose
  const p: [number, number][] = [
    [0.0, 0.012],
    [0.05, 0.012],
    [0.058, 0.022],
    [0.052, 0.034],
    [0.034, 0.05],
    [0.032, 0.075],
    [0.06, 0.088],
    [0.066, 0.1],
    [0.066, 0.165],
  ];
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    p.push([0.066 * Math.cos(a), 0.165 + 0.062 * Math.sin(a)]);
  }
  const head = new THREE.LatheGeometry(
    p.map(([r, y]) => new THREE.Vector2(r, y)),
    32,
  );
  head.computeVertexNormals();
  const needle = new THREE.ConeGeometry(0.009, 0.075, 12);
  needle.rotateX(Math.PI); // point down into the paper

  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(31,26,20,0.55)");
    g.addColorStop(1, "rgba(31,26,20,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  const shadowTex = new THREE.CanvasTexture(c);
  shared = { head, needle, shadow: new THREE.CircleGeometry(0.11, 24), shadowTex };
  return shared;
}

const headMat = new THREE.MeshPhysicalMaterial({
  color: "#d9503a",
  emissive: "#a8301f",
  emissiveIntensity: 0.45,
  roughness: 0.3,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
});
const SCALE = 1.22; // matches the 2D pin's 15px head
const metalMat = new THREE.MeshStandardMaterial({ color: "#d9dce2", metalness: 1, roughness: 0.25 });

/**
 * Spring-driven drop. `progress` 0 → 1 with overshoot; height and spin come from how far is left.
 * Children (the count badge) ride along with the head.
 */
export function Pin3D({ tilt = 0.42, lean = 0.5, children }: { tilt?: number; lean?: number; children?: ReactNode }) {
  const { head, needle, shadow, shadowTex } = useMemo(parts, []);
  const body = useRef<THREE.Group>(null);
  const shade = useRef<THREE.Mesh>(null);
  const s = useRef({ x: 0, v: 0 });
  const shadowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0 }),
    [shadowTex],
  );

  useFrame((_, dt) => {
    const st = s.current;
    if (st.x === 1 && st.v === 0) return;
    // stiff, lightly damped spring: a quick drop that bounces once off the paper
    const h = 1 / 240;
    for (let t = 0; t < Math.min(dt, 0.1); t += h) {
      st.v += (520 * (1 - st.x) - 22 * st.v) * h;
      st.x += st.v * h;
    }
    if (Math.abs(1 - st.x) < 0.0005 && Math.abs(st.v) < 0.005) {
      st.x = 1;
      st.v = 0;
    }
    const left = 1 - st.x; // > 0 above the paper, < 0 pushed in a touch on the bounce
    const g = body.current;
    if (g) {
      g.position.y = Math.max(left, -0.04) * 0.9;
      // head leans up and to the left, like the 2D pin (local +Z runs down the page, +X to the right)
      const k = Math.min(1, st.x * 1.2);
      g.rotation.set(-tilt * k, left * 2.4, lean * tilt * k);
      const sc = SCALE * (1 + Math.max(0, left) * 0.5);
      g.scale.setScalar(sc);
    }
    if (shade.current) {
      shadowMat.opacity = Math.min(1, Math.max(0, 1 - left * 2.2));
      shade.current.scale.setScalar(1 + Math.max(0, left) * 2);
    }
  });

  return (
    <group>
      {/* soft contact shadow on the paper, offset down-right like the 2D pin's drop shadow */}
      <mesh ref={shade} geometry={shadow} material={shadowMat} position={[0.035, 0.002, 0.03]} rotation-x={-Math.PI / 2} />
      <group ref={body}>
        <mesh geometry={needle} material={metalMat} castShadow />
        <mesh geometry={head} material={headMat} castShadow />
        {children}
      </group>
    </group>
  );
}

/** Marker-yellow count bubble (same as the 2D pin's) for days with more than one note. */
const badges = new Map<number, THREE.Texture>();
export function badgeTexture(n: number) {
  let t = badges.get(n);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    x.beginPath();
    x.arc(32, 32, 28, 0, Math.PI * 2);
    x.fillStyle = "#eec455";
    x.fill();
    x.lineWidth = 4;
    x.strokeStyle = "#1f1a14";
    x.stroke();
    x.fillStyle = "#1f1a14";
    x.font = "bold 34px ui-monospace, monospace";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(n > 9 ? "9+" : String(n), 32, 34);
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  badges.set(n, t);
  return t;
}
