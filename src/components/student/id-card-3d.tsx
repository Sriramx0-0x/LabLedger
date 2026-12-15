"use client";
/**
 * Lanyard student ID in WebGL.
 *
 *  - the strap hangs from above the view and the card swings on it (lanyard-sim.ts)
 *  - grab the card and pull, swing or throw it; it springs back on the strap
 *  - tap / click / Enter flips it to the performance side; a sideways flick spins it over
 *  - the laminate catches a moving highlight, the hologram shifts colour with the angle
 *
 * The printed faces are the same React faces the CSS card uses (id-card-faces.tsx),
 * photographed into textures, so the 3D card shows exactly the same information.
 * Scale: 1 world unit = 100 CSS px, and the camera is placed so the card renders
 * at its real CSS size.
 */
import { ArrowsClockwise } from "@phosphor-icons/react";
import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { canvasTexture, printNode, uvRect } from "@/components/three/dom-texture";
import { useFrameWatchdog } from "@/components/three/use-3d";
import { Back, COLLEGE, Front, H, type IdCardProps, W } from "./id-card-faces";
import { LanyardSim } from "./lanyard-sim";

const U = 100; // CSS px per world unit
const CW = W / U;
const CH = H / U;
const RADIUS = 0.18;
const THICK = 0.03;
const CLIP = 0.42; // card top → strap joint
const STRAP_TOP = 142; // px from the top of the stage to the top of the card (as the CSS card)
const STAGE_H = H + STRAP_TOP + 44;
const FOV = 24;

type Faces = { front: THREE.Texture; back: THREE.Texture; holo: { x: number; y: number; r: number } | null };

export function IdCard3D(props: IdCardProps) {
  const stage = useRef<HTMLDivElement>(null);
  const frontEl = useRef<HTMLDivElement>(null);
  const backEl = useRef<HTMLDivElement>(null);
  const [faces, setFaces] = useState<Faces | null>(null);
  const [back, setBack] = useState(false);
  const [awake, setAwake] = useState(true);
  const sim = useRef<LanyardSim | null>(null);
  const key = JSON.stringify(props);

  // print both faces into textures (again whenever the data changes)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for every prop the faces print
  useEffect(() => {
    let dead = false;
    let made: Faces | null = null;
    void (async () => {
      const f = frontEl.current;
      const b = backEl.current;
      if (!f || !b) return;
      const [fc, bc] = await Promise.all([printNode(f), printNode(b)]);
      if (dead) return;
      const holoEl = f.querySelector("[data-holo]");
      const r = holoEl ? uvRect(f, holoEl) : null;
      made = {
        front: canvasTexture(fc),
        back: canvasTexture(bc),
        holo: r ? { x: ((r.u0 + r.u1) / 2 - 0.5) * CW, y: (0.5 - (r.v0 + r.v1) / 2) * CH, r: ((r.u1 - r.u0) * CW) / 2 } : null,
      };
      setFaces(made);
    })();
    return () => {
      dead = true;
      made?.front.dispose();
      made?.back.dispose();
    };
  }, [key]);

  // render only while on screen
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAwake(!!e?.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // too slow on this device? the page swaps in the flat card (see use-3d.ts)
  useFrameWatchdog(awake && !!faces);

  const flip = (dir = 1) => {
    if (sim.current) setBack(sim.current.flip(dir));
  };

  return (
    <figure className="mx-auto flex w-full max-w-[360px] flex-col items-center" aria-label="Your student ID card">
      {/* z-20: while you play with it, the card passes in front of the greeting and the side cards */}
      <div ref={stage} className="relative z-20 w-full select-none" style={{ height: STAGE_H }}>
        {faces && (
          <Canvas
            // on small screens the card hangs below the greeting: fade the strap in from above
            // (on desktop it leaves through the top of the page, so nothing is faded there)
            className="max-lg:[mask-image:linear-gradient(to_bottom,transparent,#000_90px)]"
            style={{
              position: "absolute",
              top: 0,
              left: "50%",
              transform: "translateX(-50%)",
              width: "min(100vw, 1100px)",
              height: STAGE_H,
              pointerEvents: "none",
            }}
            // "demand": frames are drawn only when the Scene's pacer asks (see usePacer),
            // and never while the card is off screen
            frameloop={awake ? "demand" : "never"}
            dpr={[1, 1.5]}
            shadows="variance"
            flat
            camera={{ fov: FOV, near: 1, far: 100, position: [0, 0, 20] }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          >
            <Scene faces={faces} stage={stage} simRef={sim} onFlip={setBack} />
          </Canvas>
        )}

        {/* keyboard + screen reader control; pointer input goes to the 3D card itself */}
        <button
          type="button"
          onClick={() => flip(1)}
          aria-pressed={back}
          aria-label={back ? "Show the front of your ID card" : "Show your performance on the back of the card"}
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-[18px] outline-offset-8"
          style={{ top: STRAP_TOP, width: W, height: H }}
        />
      </div>

      <figcaption className="mt-1 flex items-center gap-1.5 text-sm text-ink-3">
        <ArrowsClockwise weight="bold" className="size-4" /> {back ? "Tap to see the front" : "Tap to flip it, or grab it and swing it"}
      </figcaption>

      <CardText {...props} />

      {/* the printing plates: off screen, photographed into the card's textures */}
      <div aria-hidden className="pointer-events-none fixed top-0 left-[-10000px]" style={{ width: W }}>
        <div ref={frontEl} style={{ width: W, height: H }}>
          <Front {...props} />
        </div>
        <div ref={backEl} style={{ width: W, height: H }}>
          <Back {...props} />
        </div>
      </div>
    </figure>
  );
}

/** What the card says, for screen readers (the canvas itself is just a picture). */
function CardText({ name, programme, section, batch, subject, summary, maxMark, best }: IdCardProps) {
  return (
    <dl className="sr-only">
      <dt>College</dt>
      <dd>
        {COLLEGE.name}, {COLLEGE.place}
      </dd>
      <dt>Name</dt>
      <dd>{name}</dd>
      <dt>Section</dt>
      <dd>
        {programme} {section}
      </dd>
      <dt>Batch</dt>
      <dd>{batch}</dd>
      <dt>Back of the card</dt>
      <dd>{subject}</dd>
      <dt>Average</dt>
      <dd>{summary.average == null ? "no marks yet" : `${summary.average.toFixed(1)} out of ${maxMark}`}</dd>
      <dt>Attendance</dt>
      <dd>
        {summary.attendance.pct}%, {summary.attendance.attended} of {summary.attendance.held} labs
      </dd>
      <dt>Best lab</dt>
      <dd>{best ? `Lab ${best.labNumber}` : "none yet"}</dd>
    </dl>
  );
}

/* =================================================================== scene */

function Scene({
  faces,
  stage,
  simRef,
  onFlip,
}: {
  faces: Faces;
  stage: RefObject<HTMLDivElement | null>;
  simRef: RefObject<LanyardSim | null>;
  onFlip: (back: boolean) => void;
}) {
  const { camera, size, gl, raycaster, invalidate } = useThree();
  const card = useRef<THREE.Group>(null);
  const crimp = useRef<THREE.Group>(null);
  const strap = useRef<THREE.Mesh>(null);
  const hit = useRef<THREE.Group>(null);

  // camera distance so that 1 unit = 100 CSS px on the card's plane
  const top = size.height / U / 2;
  const cardTop = top - STRAP_TOP / U;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(0, 0, top / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, top]);

  const sim = useMemo(() => {
    const s = new LanyardSim({ anchor: [0, top + 1.6, 0], joint: [0, cardTop + CLIP, 0], rod: CLIP + CH / 2 });
    s.lift(1.1); // drop in from above and bounce on the strap
    return s;
  }, [top, cardTop]);
  simRef.current = sim;

  const geo = useMemo(() => cardGeometry(), []);
  const strapGeo = useMemo(() => new StrapGeometry(sim.n - 1, 48), [sim]);
  const strapTex = useMemo(() => strapTexture(), []);
  useEffect(
    () => () => {
      geo.body.dispose();
      geo.face.dispose();
      strapGeo.dispose();
      strapTex.dispose();
    },
    [geo, strapGeo, strapTex],
  );

  /* ---------------- pointer: grab, swing, throw, tap to flip ---------------- */
  const tilt = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const point = new THREE.Vector3();
    let grab: { id: number; dx: number; dy: number; x: number; y: number; t: number; moved: number } | null = null;

    const aim = (e: { clientX: number; clientY: number }) => {
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
    };
    const onCard = (e: { clientX: number; clientY: number }) => {
      aim(e);
      return !!hit.current && raycaster.intersectObject(hit.current, true).length > 0;
    };
    const planePoint = () => raycaster.ray.intersectPlane(plane, point);

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !onCard(e) || !planePoint()) return;
      const [cx, cy] = sim.card;
      grab = { id: e.pointerId, dx: point.x - cx, dy: point.y - cy, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      sim.grab();
      el.setPointerCapture(e.pointerId);
      el.style.cursor = "grabbing";
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tilt.current.tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      tilt.current.ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      if (grab && e.pointerId === grab.id) {
        grab.moved = Math.max(grab.moved, Math.hypot(e.clientX - grab.x, e.clientY - grab.y));
        aim(e);
        if (planePoint()) sim.moveTo(point.x - grab.dx, point.y - grab.dy);
        return;
      }
      if (e.pointerType === "mouse") el.style.cursor = onCard(e) ? "grab" : "";
    };
    const up = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const tap = grab.moved < 8 && performance.now() - grab.t < 450;
      sim.release();
      const [vx] = sim.cardVelocity;
      if (tap) onFlip(sim.flip(1));
      else if (Math.abs(vx) > 9) onFlip(sim.flip(Math.sign(vx))); // a sideways flick turns it over
      grab = null;
      el.style.cursor = e.pointerType === "mouse" ? "grab" : "";
    };
    const leave = () => {
      tilt.current.tx = 0;
      tilt.current.ty = 0;
      if (!grab) el.style.cursor = "";
    };
    // a finger on the card swings it instead of scrolling the page
    const touch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t && onCard(t)) e.preventDefault();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("touchstart", touch, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("touchstart", touch);
    };
  }, [camera, gl, raycaster, sim, stage, onFlip]);

  /* ---------------- per frame ---------------- */
  const tmp = useMemo(
    () => ({
      up: new THREE.Vector3(),
      swing: new THREE.Quaternion(),
      spin: new THREE.Quaternion(),
      tiltQ: new THREE.Quaternion(),
      e: new THREE.Euler(),
      Y: new THREE.Vector3(0, 1, 0),
    }),
    [],
  );
  // Pacer: full frame rate while the card is moving or being touched; the idle
  // breeze sway only needs 24 fps. This is the difference between redrawing the
  // WebGL scene (with soft shadows) 60 times a second forever and ~24.
  const busy = useRef(true);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      if (busy.current || t - last >= 1000 / 24) {
        last = t;
        invalidate();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [invalidate]);

  useFrame((_, dt) => {
    sim.update(dt);
    {
      const [vx, vy, vz] = sim.cardVelocity;
      const tl = tilt.current;
      busy.current =
        sim.held ||
        Math.abs(sim.spin - sim.spinTarget) > 0.002 ||
        Math.abs(tl.tx) + Math.abs(tl.ty) > 0.001 ||
        Math.abs(tl.x) + Math.abs(tl.y) > 0.002 ||
        Math.hypot(vx, vy, vz) > 0.6; // faster than the breeze sway
    }
    const g = card.current;
    const c = crimp.current;
    if (!g || !c) return;
    const [jx, jy, jz] = sim.joint;
    const [cx, cy, cz] = sim.card;

    // hover tilt (eased), quieter while the card is held
    const t = tilt.current;
    const k = 1 - Math.exp(-dt * 7);
    const amt = sim.held ? 0.3 : 1;
    t.x += (t.ty * 0.07 * amt - t.x) * k; // pitch about the clip: kept small, the card hangs a long way below it
    t.y += (t.tx * 0.22 * amt - t.y) * k;

    tmp.up.set(jx - cx, jy - cy, jz - cz).normalize();
    tmp.swing.setFromUnitVectors(tmp.Y, tmp.up);
    tmp.spin.setFromAxisAngle(tmp.Y, sim.spin + t.y);
    tmp.tiltQ.setFromEuler(tmp.e.set(t.x, 0, 0));
    // the crimp on the strap only swings; below the swivel, the hook and card also turn and tilt.
    // Everything pivots on the joint, so the card can never come away from the strap.
    c.position.set(jx, jy, jz);
    c.quaternion.copy(tmp.swing);
    g.position.set(jx, jy, jz);
    g.quaternion.copy(tmp.swing).multiply(tmp.spin).multiply(tmp.tiltQ);

    // the swivel takes the turning, so the strap itself never twists
    strapGeo.update(sim.pos, sim.n - 1, 0);
  });

  return (
    <>
      <ambientLight intensity={0.3} />
      <directionalLight
        position={[-2.5, 5, 7]}
        intensity={0.45}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0004}
        shadow-radius={14}
        shadow-blurSamples={16}
      />
      <Environment resolution={128} frames={1} environmentIntensity={0.55}>
        {/* soft boxes for the laminate and metal to reflect */}
        <Lightformer form="rect" intensity={2.2} position={[0, 4, 6]} rotation-x={Math.PI / 5} scale={[12, 1.4, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-6, 0, 3]} rotation-y={Math.PI / 2.5} scale={[4, 10, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[6, -1, 3]} rotation-y={-Math.PI / 2.5} scale={[4, 10, 1]} />
        <Lightformer form="circle" intensity={0.5} color="#f6c79a" position={[0, -5, 4]} scale={4} />
      </Environment>

      {/* strap */}
      <mesh ref={strap} geometry={strapGeo} castShadow frustumCulled={false}>
        <meshStandardMaterial map={strapTex} roughness={0.82} side={THREE.DoubleSide} />
      </mesh>

      {/* crimp: clamped on the strap's end, swings with it but never turns */}
      <group ref={crimp}>
        <Crimp />
      </group>

      {/* below the swivel: origin at the strap joint, the card hanging under it */}
      <group ref={card}>
        <Swivel />
        <group position-y={-(CLIP + CH / 2)}>
          <group ref={hit}>
            <mesh geometry={geo.body} castShadow>
              <meshStandardMaterial color="#ded4bf" roughness={0.5} />
            </mesh>
            <mesh geometry={geo.face} position-z={THICK / 2 + 0.008}>
              <FaceMaterial map={faces.front} />
            </mesh>
            <mesh geometry={geo.face} position-z={-(THICK / 2 + 0.008)} rotation-y={Math.PI}>
              <FaceMaterial map={faces.back} />
            </mesh>
          </group>
          {faces.holo && (
            <mesh position={[faces.holo.x, faces.holo.y, THICK / 2 + 0.011]}>
              <circleGeometry args={[faces.holo.r, 48]} />
              <meshPhysicalMaterial
                color="#ffffff"
                metalness={0.85}
                roughness={0.18}
                iridescence={1}
                iridescenceIOR={1.9}
                iridescenceThicknessMinimum={180}
                iridescenceThicknessMaximum={900}
                transparent
                opacity={0.5}
              />
            </mesh>
          )}
        </group>
      </group>

      {/* catches the card's shadow on the page behind it */}
      <mesh position-z={-0.9} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <shadowMaterial opacity={0.11} />
      </mesh>
    </>
  );
}

/* =================================================================== parts */

/**
 * Printed face under a glossy laminate. Most of the print colour is emitted
 * directly (so it matches the CSS card exactly); the lights only add shading
 * and the clear-coat highlight that slides across as the card tilts.
 */
function FaceMaterial({ map }: { map: THREE.Texture }) {
  return (
    <meshPhysicalMaterial
      map={map}
      emissiveMap={map}
      emissive="#ffffff"
      emissiveIntensity={0.62}
      roughness={0.7}
      clearcoat={1}
      clearcoatRoughness={0.08}
    />
  );
}

const METAL = { color: "#c9ccd3", metalness: 1, roughness: 0.26 } as const;

/**
 * Metal crimp clamped over the end of the strap (origin = strap joint, +y up the strap),
 * with the eye the swivel hangs from. Wider than the strap, so the strap disappears into it.
 */
function Crimp() {
  return (
    <group>
      <mesh position-y={0.03} castShadow>
        <boxGeometry args={[0.36, 0.13, 0.075]} />
        <meshStandardMaterial {...METAL} color="#d4d7dd" roughness={0.2} />
      </mesh>
      {/* two pressed ridges across the crimp */}
      {[0.0, 0.06].map((y) => (
        <mesh key={y} position={[0, y, 0.04]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.008, 0.008, 0.34, 8]} />
          <meshStandardMaterial {...METAL} color="#9da1a9" />
        </mesh>
      ))}
      {/* eye */}
      <mesh position-y={-0.075} castShadow>
        <torusGeometry args={[0.045, 0.014, 10, 24]} />
        <meshStandardMaterial {...METAL} />
      </mesh>
    </group>
  );
}

/**
 * Swivel and split ring (origin = strap joint). Turns with the card; the ring
 * passes through the card's punched slot, 12–22px below its top edge.
 */
function Swivel() {
  const ringR = 0.11;
  const ringY = -CLIP - 0.08; // centre of the ring, just below the card's top edge
  return (
    <group>
      {/* hook through the crimp's eye */}
      <mesh position-y={-0.12} rotation-y={Math.PI / 2} castShadow>
        <torusGeometry args={[0.035, 0.012, 10, 20]} />
        <meshStandardMaterial {...METAL} />
      </mesh>
      {/* swivel barrel */}
      <mesh position-y={(-0.15 + ringY + ringR) / 2} castShadow>
        <cylinderGeometry args={[0.04, 0.05, -0.15 - (ringY + ringR) + 0.01, 20]} />
        <meshStandardMaterial {...METAL} color="#b8bcc4" roughness={0.3} />
      </mesh>
      {/* split ring through the slot */}
      <mesh position-y={ringY} rotation-y={Math.PI / 2} castShadow>
        <torusGeometry args={[ringR, 0.017, 12, 36]} />
        <meshStandardMaterial {...METAL} />
      </mesh>
    </group>
  );
}

/** Rounded-rectangle card body plus a matching face (UVs 0..1 across the card). */
function cardGeometry() {
  const w = CW / 2;
  const h = CH / 2;
  const r = RADIUS;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);

  const body = new THREE.ExtrudeGeometry(s, {
    depth: THICK,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 14,
  });
  body.translate(0, 0, -THICK / 2);

  const face = new THREE.ShapeGeometry(s, 14);
  const pos = face.attributes.position as THREE.BufferAttribute;
  const uv = face.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w) / CW, (pos.getY(i) + h) / CH);
  return { body, face };
}

/** A flat woven strap following the rope, twisting toward the card as it spins. */
class StrapGeometry extends THREE.BufferGeometry {
  private readonly samples: number;
  private readonly width = 0.28;
  private readonly curve = new THREE.CatmullRomCurve3([], false, "centripetal");
  private readonly pts: THREE.Vector3[];
  private readonly v = { t: new THREE.Vector3(), s: new THREE.Vector3(), n: new THREE.Vector3(), z: new THREE.Vector3(0, 0, 1) };

  constructor(points: number, samples: number) {
    super();
    this.samples = samples;
    this.pts = Array.from({ length: points }, () => new THREE.Vector3());
    this.curve.points = this.pts;
    const count = (samples + 1) * 2;
    this.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const uv = new Float32Array(count * 2);
    const idx: number[] = [];
    for (let i = 0; i <= samples; i++) {
      const v = (i / samples) * 3; // texture repeats down the strap
      uv.set([0, v, 1, v], i * 4);
      if (i < samples) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.setIndex(idx);
  }

  /** points 0..count-1 of the simulation are the strap (anchor → joint). */
  update(sim: Float64Array, count: number, spin: number) {
    for (let i = 0; i < count; i++) this.pts[i]?.set(sim[i * 3] ?? 0, sim[i * 3 + 1] ?? 0, sim[i * 3 + 2] ?? 0);
    const pos = this.attributes.position as THREE.BufferAttribute;
    const nor = this.attributes.normal as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const { t, s, n, z } = this.v;
    for (let i = 0; i <= this.samples; i++) {
      const u = i / this.samples;
      this.curve.getPointAt(u, p);
      this.curve.getTangentAt(u, t);
      s.crossVectors(t, z).normalize();
      // twist builds up toward the clip so the strap turns with the card
      s.applyAxisAngle(t, spin * u * u);
      n.crossVectors(s, t).normalize();
      const hw = this.width / 2;
      pos.setXYZ(i * 2, p.x - s.x * hw, p.y - s.y * hw, p.z - s.z * hw);
      pos.setXYZ(i * 2 + 1, p.x + s.x * hw, p.y + s.y * hw, p.z + s.z * hw);
      nor.setXYZ(i * 2, n.x, n.y, n.z);
      nor.setXYZ(i * 2 + 1, n.x, n.y, n.z);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}

/** College lanyard: NIE navy with red edges and "NIE · MYSORE" woven along it (as the CSS strap). */
function strapTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, "#1f1e4d");
    g.addColorStop(0.3, "#2b2a66");
    g.addColorStop(0.5, "#3a3980");
    g.addColorStop(0.7, "#2b2a66");
    g.addColorStop(1, "#1f1e4d");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 256);
    // weave
    x.globalAlpha = 0.1;
    x.fillStyle = "#000";
    for (let y = 0; y < 256; y += 3) x.fillRect(0, y, 64, 1);
    x.globalAlpha = 1;
    // red edges
    x.fillStyle = "#b01c1c";
    x.fillRect(0, 0, 6, 256);
    x.fillRect(58, 0, 6, 256);
    x.save();
    x.translate(32, 0);
    x.rotate(Math.PI / 2);
    x.fillStyle = "rgb(255 255 255 / .9)";
    x.font = "bold 14px ui-sans-serif, system-ui, sans-serif";
    x.textBaseline = "middle";
    let px = 8;
    for (const ch of "NIE · MYSORE · ") {
      x.fillText(ch, px, 0);
      px += 16;
    }
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
