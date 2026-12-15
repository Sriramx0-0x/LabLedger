"use client";
/**
 * The desk tent calendar in WebGL. Same choreography as the CSS tent
 * (lift off the desk → unfold into an A-frame → turn to face you; reverse to close),
 * plus what CSS can't do:
 *
 *  - real paper: a page bends as it goes over the spiral binding
 *  - double-sided: every sheet is printed on the back too, so the back of the tent
 *    shows the previous month, the right way up. Drag sideways (or press Turn) to
 *    walk round it; it settles on whichever side you leave it nearest
 *  - push pins are 3D objects that drop into the day when you pin a note
 *
 * Month sheets are the real MonthPage markup photographed into textures
 * (printed mode: no selection, no pins). Selection, hover, focus and pins are
 * drawn in 3D on top. A visually hidden live MonthPage keeps the grid usable by
 * keyboard and screen readers.
 *
 * Tent space: origin at the bottom centre of the tent box, hinge at y = HB.
 * A sheet hanging at angle φ from the hinge runs along d(φ) = (0, -cos φ, sin φ)
 * with its printed face towards n(φ) = (0, sin φ, cos φ): φ = +LEAN on the front
 * board, 2π − LEAN on the back board, π pointing straight up mid-flip.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { canvasTexture, printNode, uvRect } from "@/components/three/dom-texture";
import { cubicBezier, Tweens } from "@/components/three/ease";
import { useFrameWatchdog } from "@/components/three/use-3d";
import { addMonths, monthGrid, monthOf } from "./dates";
import type { TentProps } from "./desk-calendar";
import { type DayInfo, MonthPage } from "./month-page";
import { badgeTexture, Pin3D } from "./pin-3d";
import { Holes, tentSize } from "./sheet";

const U = 100; // CSS px per world unit
const LEAN = THREE.MathUtils.degToRad(22);
const TAU = Math.PI * 2;
const EASE = cubicBezier(0.45, 0.05, 0.25, 1);
const DIST = 17; // CSS perspective: 1700px
const ABOVE = 0.42; // canvas room above the tent box, in tent heights
const BELOW = 0.5;
const BOARD = 0.04; // board thickness
const GAP = 0.004;
const FLIP_TIME = 0.85;

type Rect = { u0: number; v0: number; u1: number; v1: number };
type Print = { front: THREE.Texture; back: THREE.Texture; cells: Map<string, Rect> };
type Flight = { dir: 1 | -1; to: string; sheet: [string, string]; under: [string, string]; t: number };

const deg = THREE.MathUtils.degToRad;

export function Tent3D(props: TentProps) {
  const { month, today, dayInfo, selected, onSelect, compact, turns, onFacing } = props;
  const size = useMemo(() => tentSize(compact), [compact]);
  const box = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLDivElement>(null);

  /* ---------------- printing month sheets ---------------- */
  const prints = useRef(new Map<string, Print>());
  const waiting = useRef(new Map<string, (() => void)[]>());
  const [plates, setPlates] = useState<string[]>([]);
  const [, setVersion] = useState(0);

  // a new size means new plates
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on size change only
  useEffect(() => {
    const all = prints.current;
    return () => {
      for (const p of all.values()) {
        p.front.dispose();
        p.back.dispose();
      }
      all.clear();
    };
  }, [size.w, size.h]);

  const ensure = useCallback((months: string[]) => {
    return Promise.all(
      months.map((m) =>
        prints.current.has(m)
          ? undefined
          : new Promise<void>((res) => {
              waiting.current.set(m, [...(waiting.current.get(m) ?? []), res]);
              setPlates((p) => (p.includes(m) ? p : [...p, m]));
            }),
      ),
    ).then(() => undefined);
  }, []);

  const printed = useCallback((m: string, p: Print) => {
    prints.current.set(m, p);
    setPlates((all) => all.filter((x) => x !== m));
    setVersion((v) => v + 1);
    for (const res of waiting.current.get(m) ?? []) res();
    waiting.current.delete(m);
  }, []);

  /* ---------------- which sheets are where ---------------- */
  const [view, setView] = useState({ front: month, back: addMonths(month, -1) });
  const [flight, setFlight] = useState<Flight | null>(null);
  const [ready, setReady] = useState(false);
  const target = useRef(month);

  // print the opening month and the one behind it; later months arrive through the flip below
  // biome-ignore lint/correctness/useExhaustiveDependencies: first print only
  useEffect(() => {
    void ensure([month, addMonths(month, -1)]).then(() => setReady(true));
  }, [ensure]);

  // month changed → flip a sheet over the top (finishing any flip still in the air)
  useEffect(() => {
    if (!ready) return;
    const from = target.current;
    const to = month;
    if (from === to) return;
    target.current = to;
    const fwd = to > from;
    const sheet: [string, string] = fwd ? [from, addMonths(to, -1)] : [to, addMonths(from, -1)];
    const under: [string, string] = fwd ? [to, addMonths(from, -1)] : [from, addMonths(to, -1)];
    let live = true;
    void ensure([...sheet, ...under]).then(() => {
      if (!live) return;
      setFlight({ dir: fwd ? 1 : -1, to, sheet, under, t: 0 });
    });
    return () => {
      live = false;
    };
  }, [month, ready, ensure]);

  const landed = useCallback((to: string) => {
    setFlight(null);
    setView({ front: to, back: addMonths(to, -1) });
  }, []);

  // after a resize the old prints are gone: print what's showing again
  // biome-ignore lint/correctness/useExhaustiveDependencies: size change only
  useEffect(() => {
    if (ready) void ensure([view.front, view.back]).then(() => setVersion((v) => v + 1));
  }, [size.w, size.h]);

  // keep the neighbours printed so a flip never waits
  useEffect(() => {
    if (ready) void ensure([addMonths(view.front, 1), addMonths(view.front, -2)]);
  }, [ready, view.front, ensure]);

  /* ---------------- keyboard focus mirrors the hidden grid ---------------- */
  const [focus, setFocus] = useState<string | null>(null);
  const [facingBack, setFacingBack] = useState(false);
  useEffect(() => onFacing?.(facingBack), [facingBack, onFacing]);

  const onScreen = useOnScreen(box);
  useFrameWatchdog(onScreen && ready);
  const canvasW = Math.min(window.innerWidth, size.w * 1.6);
  const canvasH = size.h * (1 + ABOVE + BELOW);

  return (
    <div ref={box} className="relative" style={{ width: size.w, height: size.h }}>
      <div ref={fade} className="absolute inset-0" style={{ opacity: 0 }}>
        {ready && (
          <Canvas
            style={{
              position: "absolute",
              left: "50%",
              top: -size.h * ABOVE,
              width: canvasW,
              height: canvasH,
              transform: "translateX(-50%)",
              pointerEvents: "none",
            }}
            // drawn only while on screen (it used to render every frame even when scrolled away)
            frameloop={onScreen ? "always" : "never"}
            dpr={[1, 1.5]}
            shadows="variance"
            flat
            gl={{ antialias: true, alpha: true }}
          >
            <Scene
              {...props}
              size={size}
              canvas={{ w: canvasW, h: canvasH }}
              box={box}
              fade={fade}
              prints={prints.current}
              view={view}
              flight={flight}
              onLanded={landed}
              focus={focus}
              onFacingBack={setFacingBack}
              turns={turns}
            />
          </Canvas>
        )}
      </div>

      {/* the live grid for keyboard and screen readers (the canvas is only a picture of it) */}
      <div
        role="group"
        aria-label="Days of the month"
        className="sr-only"
        onFocus={(e) => setFocus(e.target.matches(":focus-visible") ? ((e.target as HTMLElement).dataset.date ?? null) : null)}
        onBlur={() => setFocus(null)}
      >
        <MonthPage month={month} today={today} dayInfo={dayInfo} selected={selected} onSelect={onSelect} compact={compact} />
      </div>

      {/* printing plates, off screen */}
      {createPortal(
        <div aria-hidden className="pointer-events-none fixed top-0 left-[-20000px]">
          {plates.map((m) => (
            <Plate
              key={`${m}-${size.w}`}
              month={m}
              today={today}
              dayInfo={dayInfo}
              compact={compact}
              w={size.w * 0.94}
              h={size.h * 0.94}
              onPrinted={printed}
            />
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** One month sheet laid out at its real size, photographed once into a texture. */
function Plate({
  month,
  today,
  dayInfo,
  compact,
  w,
  h,
  onPrinted,
}: {
  month: string;
  today: string;
  dayInfo: (k: string) => DayInfo;
  compact: boolean;
  w: number;
  h: number;
  onPrinted: (m: string, p: Print) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: print once per mount
  useEffect(() => {
    let dead = false;
    void (async () => {
      const node = el.current;
      if (!node) return;
      const canvas = await printNode(node);
      if (dead) return;
      const cells = new Map<string, Rect>();
      for (const c of node.querySelectorAll<HTMLElement>("[data-date]")) {
        const d = c.dataset.date;
        if (d && monthOf(d) === month) cells.set(d, uvRect(node, c));
      }
      const front = canvasTexture(canvas);
      // the back of a sheet is read from behind the tent: mirror it so it reads the right way round
      const back = canvasTexture(canvas);
      back.wrapS = THREE.RepeatWrapping;
      back.repeat.x = -1;
      back.offset.x = 1;
      onPrinted(month, { front, back, cells });
    })();
    return () => {
      dead = true;
    };
  }, []);
  return (
    <div ref={el} className="relative overflow-hidden rounded-b-md border border-ink/50 bg-paper-light" style={{ width: w, height: h }}>
      <div className="ruled absolute inset-0 opacity-40" aria-hidden />
      <Holes />
      <MonthPage month={month} today={today} dayInfo={dayInfo} selected={null} onSelect={() => undefined} compact={compact} printed />
    </div>
  );
}

/* =================================================================== scene */

type SceneProps = TentProps & {
  size: { w: number; h: number };
  canvas: { w: number; h: number };
  box: RefObject<HTMLDivElement | null>;
  fade: RefObject<HTMLDivElement | null>;
  prints: Map<string, Print>;
  view: { front: string; back: string };
  flight: Flight | null;
  onLanded: (to: string) => void;
  focus: string | null;
  onFacingBack: (b: boolean) => void;
};

function Scene(p: SceneProps) {
  const { size, canvas, box, fade, prints, view, flight, onLanded, dayInfo, selected, onSelect, focus, closing, turns } = p;
  const { camera, gl, raycaster } = useThree();
  const WB = size.w / U; // tent width
  const HB = size.h / U; // board length = tent height
  const SW = WB * 0.94;
  const S0 = HB * 0.03; // sheet starts below the hinge
  const SL = HB * 0.94;

  /* ---------------- camera = the CSS perspective (1700px, origin at the tent's top edge) ---------------- */
  const tentTop = canvas.h / 2 - size.h * ABOVE; // px above canvas centre
  const tentBottom = (tentTop - size.h) / U;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const above = size.h * ABOVE;
    const below = canvas.h - above;
    const fullH = 2 * Math.max(above, below);
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fullH / 2 / U / DIST));
    cam.aspect = canvas.w / canvas.h;
    cam.position.set(0, tentTop / U, DIST);
    cam.lookAt(0, tentTop / U, 0);
    cam.setViewOffset(canvas.w, fullH, 0, fullH / 2 - above, canvas.w, canvas.h);
    cam.near = 1;
    cam.far = 60;
    cam.updateProjectionMatrix();
  }, [camera, canvas.w, canvas.h, size.h, tentTop]);

  /* ---------------- pose + choreography ---------------- */
  const face = p.compact ? -4 : -10;
  const pose = useMemo(
    () =>
      new Tweens({
        rx: deg(-74),
        ry: deg(-62),
        y: -1.8,
        s: 0.78,
        open: 0,
        yaw: 0,
      }),
    [],
  );
  const [opened, setOpened] = useState(false);
  const opening = useRef(false);

  useEffect(() => {
    if (opening.current) return;
    opening.current = true;
    void (async () => {
      const f = fade.current;
      if (f) {
        f.style.transition = "opacity .7s cubic-bezier(.45,.05,.25,1)";
        f.style.opacity = "1";
      }
      // 1. lift off the desk, turned side-on so the fold is visible
      await pose.to({ rx: deg(4), ry: deg(-52), y: 0, s: 0.94 }, 0.7, EASE);
      // 2. unfold into the A-frame
      await pose.spring("open", 1, 120, 15);
      // 3. turn to face the reader
      await pose.to({ ry: deg(face), s: 1 }, 0.65, EASE);
      setOpened(true);
      p.onOpened();
    })();
  }, [fade, face, pose, p.onOpened]);

  useEffect(() => {
    if (!closing) return;
    setOpened(false);
    void (async () => {
      await pose.to({ ry: deg(-52), s: 0.94, yaw: 0 }, 0.4, EASE);
      await pose.to({ open: 0 }, 0.35, EASE);
      p.onFolded();
      const f = fade.current;
      if (f) {
        f.style.transition = "opacity .5s cubic-bezier(.45,.05,.25,1)";
        f.style.opacity = "0";
      }
      await pose.to({ rx: deg(-74), ry: deg(-62), y: -1.8, s: 0.78 }, 0.5, EASE);
      p.onClosed();
    })();
  }, [closing, pose, fade, p.onFolded, p.onClosed]);

  /* ---------------- turning round ---------------- */
  const yawTarget = useRef(0);
  const setYaw = useCallback(
    (to: number) => {
      yawTarget.current = to;
      void pose.spring("yaw", to, 70, 14);
      p.onFacingBack(Math.abs(Math.round(to / Math.PI)) % 2 === 1);
    },
    [pose, p.onFacingBack],
  );
  const turnsSeen = useRef(turns);
  useEffect(() => {
    if (turns === turnsSeen.current) return;
    turnsSeen.current = turns;
    setYaw(yawTarget.current + Math.PI);
  }, [turns, setYaw]);

  /* ---------------- geometry ---------------- */
  const papers = useMemo(
    () => ({
      front: new Paper(SW, S0, SL),
      back: new Paper(SW, S0, SL),
      flying: new Paper(SW, S0, SL),
    }),
    [SW, S0, SL],
  );
  const mats = useMemo(() => boardMaterials(size.w, size.h), [size.w, size.h]);
  useEffect(
    () => () => {
      for (const pp of Object.values(papers)) pp.geo.dispose();
      for (const m of mats.all) m.dispose();
    },
    [papers, mats],
  );

  const tent = useRef<THREE.Group>(null);
  const frontBoard = useRef<THREE.Group>(null);
  const backBoard = useRef<THREE.Group>(null);
  const flightT = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restart the clock for every new flip
  useEffect(() => {
    flightT.current = 0;
  }, [flight]);
  const frontSheet = useRef<THREE.Mesh>(null);

  const offFront = 0.006;
  const offBack = -(2 * BOARD + GAP + 0.006);

  useFrame((_, dtRaw) => {
    // real time, even on a slow device (tweens and springs sub-step internally)
    const dt = Math.min(dtRaw, 0.1);
    pose.step(dt);
    const v = pose.v;
    const g = tent.current;
    if (g) {
      g.position.set(0, tentBottom + v.y, 0);
      g.rotation.set(v.rx, v.ry + v.yaw, 0, "XYZ");
      g.scale.setScalar(v.s);
    }
    const lean = LEAN * v.open;
    const phiF = lean;
    const phiB = TAU - lean;
    if (frontBoard.current) frontBoard.current.rotation.x = -phiF;
    if (backBoard.current) backBoard.current.rotation.x = lean;

    papers.front.pose(
      HB,
      () => phiF,
      () => offFront,
    );
    papers.back.pose(
      HB,
      () => phiB,
      () => offBack,
    );

    if (flight) {
      flightT.current = Math.min(1, flightT.current + dt / FLIP_TIME);
      const pr = EASE(flightT.current);
      const lag = 0.4;
      const [a, b] = flight.dir > 0 ? [phiF, phiB] : [phiB, phiF];
      const [oa, ob] = flight.dir > 0 ? [offFront + 0.003, offBack - 0.003] : [offBack - 0.003, offFront + 0.003];
      // the edge at the binding leads, the free edge trails: the page curls as it goes over
      const q = (t: number) => {
        const x = Math.min(1, Math.max(0, pr * (1 + lag) - lag * t));
        return x * x * (3 - 2 * x);
      };
      papers.flying.pose(
        HB,
        (t) => a + (b - a) * q(t),
        (t) => oa + (ob - oa) * q(t),
      );
      if (flightT.current >= 1) {
        flightT.current = 0;
        onLanded(flight.to);
      }
    }
  });

  /* ---------------- pointer: pick a day, drag to walk round ---------------- */
  const [hover, setHover] = useState<string | null>(null);
  const sheetMonth = flight ? flight.under[0] : view.front;
  const live = opened && !flight;
  const liveRef = useRef(live);
  liveRef.current = live;
  const hoverRef = useRef<string | null>(null);
  const sheetMonthRef = useRef(sheetMonth);
  sheetMonthRef.current = sheetMonth;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ndc = new THREE.Vector2();
    let drag: { id: number; x: number; yaw: number; moved: number } | null = null;

    const dayAt = (e: { clientX: number; clientY: number }) => {
      const mesh = frontSheet.current;
      if (!mesh || !liveRef.current) return null;
      const facingFront = Math.cos(pose.v.yaw) > 0.5;
      if (!facingFront) return null;
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(mesh, false)[0];
      if (!hit?.uv) return null;
      const u = hit.uv.x;
      const v = 1 - hit.uv.y;
      const cells = prints.get(sheetMonthRef.current)?.cells;
      if (!cells) return null;
      for (const [d, c] of cells) if (u >= c.u0 && u <= c.u1 && v >= c.v0 && v <= c.v1) return d;
      return null;
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !liveRef.current) return;
      void pose.to({ yaw: pose.v.yaw }, 0, EASE); // take over from any turn in progress
      drag = { id: e.pointerId, x: e.clientX, yaw: pose.v.yaw, moved: 0 };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x;
        drag.moved = Math.max(drag.moved, Math.abs(dx));
        if (drag.moved > 6) {
          pose.v.yaw = drag.yaw + (dx / size.w) * Math.PI * 1.15;
          el.style.cursor = "grabbing";
          if (hoverRef.current) {
            hoverRef.current = null;
            setHover(null);
          }
        }
        return;
      }
      if (e.pointerType !== "mouse") return;
      const d = dayAt(e);
      if (d !== hoverRef.current) {
        hoverRef.current = d;
        setHover(d);
      }
      el.style.cursor = d ? "pointer" : liveRef.current ? "grab" : "";
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved > 6) {
        // settle on whichever side is nearer
        setYaw(Math.round(pose.v.yaw / Math.PI) * Math.PI);
      } else {
        const d = dayAt(e);
        if (d) onSelect(d);
      }
      drag = null;
      el.style.cursor = "";
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.style.touchAction = "pan-y";
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [box, camera, gl, raycaster, pose, prints, onSelect, setYaw, size.w]);

  /* ---------------- what's on each sheet ---------------- */
  const tex = (m: string, side: "front" | "back") => prints.get(m)?.[side] ?? null;
  const frontTop = flight ? flight.under[0] : view.front;
  const backTop = flight ? flight.under[1] : view.back;

  const pinsFor = (m: string) => {
    const cells = prints.get(m)?.cells;
    if (!cells) return [];
    const out: { date: string; count: number; c: Rect }[] = [];
    for (const d of monthGrid(m)) {
      const c = cells.get(d);
      const n = c ? dayInfo(d).notes.length : 0;
      if (c && n) out.push({ date: d, count: n, c });
    }
    return out;
  };

  return (
    <>
      <ambientLight intensity={0.32} />
      <directionalLight
        position={[-3, 7, 9]}
        intensity={0.55}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-radius={6}
        shadow-blurSamples={12}
        shadow-bias={-0.0005}
      />

      {/* the desk the tent stands on (only its shadow shows) */}
      <mesh position-y={tentBottom} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial opacity={0.14} />
      </mesh>

      <group ref={tent}>
        {/* boards: both hinge on the top edge */}
        <group ref={frontBoard} position-y={HB}>
          <mesh position={[0, -HB / 2, -BOARD / 2]} material={mats.front} castShadow receiveShadow>
            <boxGeometry args={[WB, HB, BOARD]} />
          </mesh>
          <Pad w={WB} h={HB} z={0.002} color="#efe6d2" bottom={0.014} />
          <Pad w={WB} h={HB} z={0.004} color="#f4ecda" bottom={0.022} />
        </group>
        <group ref={backBoard} position-y={HB}>
          <mesh position={[0, -HB / 2, -1.5 * BOARD - GAP]} material={mats.back} castShadow receiveShadow>
            <boxGeometry args={[WB * 0.96, HB, BOARD]} />
          </mesh>
          <Pad w={WB} h={HB} z={-(2 * BOARD + GAP + 0.002)} color="#efe6d2" bottom={0.014} back />
          <Pad w={WB} h={HB} z={-(2 * BOARD + GAP + 0.004)} color="#f4ecda" bottom={0.022} back />
        </group>

        {/* the top sheet on each side */}
        <Sheet paper={papers.back} front={tex(addMonths(backTop, 1), "front")} back={tex(backTop, "back")} />
        <Sheet paper={papers.front} front={tex(frontTop, "front")} back={tex(frontTop, "back")} meshRef={frontSheet}>
          {/* pins go in once no page is passing over this one (they drop in as it lands) */}
          {!flight &&
            pinsFor(frontTop).map((pin) => (
              <OnPaper key={pin.date} paper={papers.front} u={pin.c.u1 - 0.018} t={pin.c.v0 + 0.012}>
                <Pin3D>{pin.count > 1 && <Badge n={pin.count} />}</Pin3D>
              </OnPaper>
            ))}
          {!flight && (
            <>
              {hover && hover !== selected && (
                <Highlight paper={papers.front} rect={prints.get(frontTop)?.cells.get(hover)} color="#e6d4ad" opacity={0.5} />
              )}
              {selected && (
                <Highlight paper={papers.front} rect={prints.get(frontTop)?.cells.get(selected)} color="#eec455" opacity={0.45} />
              )}
              {focus && <Highlight paper={papers.front} rect={prints.get(frontTop)?.cells.get(focus)} color="#2a4778" opacity={1} ring />}
            </>
          )}
        </Sheet>

        {/* the page in the air */}
        {flight && (
          <Sheet paper={papers.flying} front={tex(flight.sheet[0], "front")} back={tex(flight.sheet[1], "back")}>
            {pinsFor(flight.sheet[0]).map((pin) => (
              <OnPaper key={pin.date} paper={papers.flying} u={pin.c.u1 - 0.018} t={pin.c.v0 + 0.012}>
                <Pin3D />
              </OnPaper>
            ))}
          </Sheet>
        )}

        <Binding w={SW} hb={HB} radius={S0 + HB * 0.016 * 0.94 + 0.02} />
      </group>
    </>
  );
}

/* =================================================================== parts */

/**
 * A sheet of paper hanging from the hinge, bent along its length.
 * `pose(angle(t), offset(t))` sets the hang angle and stand-off at each point
 * down the sheet (t = 0 at the top edge, 1 at the bottom).
 */
class Paper {
  readonly rows = 28;
  readonly geo = new THREE.BufferGeometry();
  readonly center: Float32Array;
  readonly normal: Float32Array;
  constructor(
    readonly width: number,
    readonly start: number,
    readonly length: number,
  ) {
    const n = (this.rows + 1) * 2;
    this.center = new Float32Array((this.rows + 1) * 3);
    this.normal = new Float32Array((this.rows + 1) * 3);
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const uv = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let i = 0; i <= this.rows; i++) {
      const v = 1 - i / this.rows;
      uv.set([0, v, 1, v], i * 4);
      if (i < this.rows) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    this.geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  }

  pose(hinge: number, angle: (t: number) => number, offset: (t: number) => number) {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const nor = this.geo.attributes.normal as THREE.BufferAttribute;
    const ds = this.length / this.rows;
    // lead from the hinge to the top edge of the sheet
    const a0 = angle(0);
    let y = hinge - Math.cos(a0) * this.start;
    let z = Math.sin(a0) * this.start;
    const hw = this.width / 2;
    for (let i = 0; i <= this.rows; i++) {
      const t = i / this.rows;
      const a = angle(t);
      if (i > 0) {
        const am = angle(t - 0.5 / this.rows);
        y -= Math.cos(am) * ds;
        z += Math.sin(am) * ds;
      }
      const ny = Math.sin(a);
      const nz = Math.cos(a);
      const o = offset(t);
      const py = y + ny * o;
      const pz = z + nz * o;
      pos.setXYZ(i * 2, -hw, py, pz);
      pos.setXYZ(i * 2 + 1, hw, py, pz);
      nor.setXYZ(i * 2, 0, ny, nz);
      nor.setXYZ(i * 2 + 1, 0, ny, nz);
      this.center.set([0, py, pz], i * 3);
      this.normal.set([0, ny, nz], i * 3);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }

  /** A point on the printed face: u across (0 = left), t down (0 = top). */
  at(u: number, t: number, outPos: THREE.Vector3, outNormal: THREE.Vector3) {
    const f = Math.min(this.rows - 1e-6, Math.max(0, t * this.rows));
    const i = Math.floor(f);
    const k = f - i;
    const c = this.center;
    const n = this.normal;
    const lerp = (j: number) => (c[i * 3 + j] ?? 0) * (1 - k) + (c[(i + 1) * 3 + j] ?? 0) * k;
    const nl = (j: number) => (n[i * 3 + j] ?? 0) * (1 - k) + (n[(i + 1) * 3 + j] ?? 0) * k;
    outPos.set((u - 0.5) * this.width, lerp(1), lerp(2));
    outNormal.set(0, nl(1), nl(2)).normalize();
  }
}

function Sheet({
  paper,
  front,
  back,
  meshRef,
  children,
}: {
  paper: Paper;
  front: THREE.Texture | null;
  back: THREE.Texture | null;
  meshRef?: RefObject<THREE.Mesh | null>;
  children?: React.ReactNode;
}) {
  return (
    <>
      <mesh ref={meshRef} geometry={paper.geo} receiveShadow castShadow frustumCulled={false}>
        <PaperMaterial map={front} side={THREE.FrontSide} />
      </mesh>
      <mesh geometry={paper.geo} receiveShadow frustumCulled={false}>
        <PaperMaterial map={back} side={THREE.BackSide} />
      </mesh>
      {children}
    </>
  );
}

/** Uncoated paper: the print is mostly emitted (true colours), the light adds shading and shadow. */
function PaperMaterial({ map, side }: { map: THREE.Texture | null; side: THREE.Side }) {
  return (
    <meshStandardMaterial
      key={map?.uuid ?? "blank"}
      map={map}
      emissiveMap={map}
      color={map ? "#ffffff" : "#f3ebd8"}
      emissive={map ? "#ffffff" : "#000000"}
      emissiveIntensity={0.66}
      roughness={0.95}
      side={side}
    />
  );
}

/** Keeps its children stuck to a point on a (possibly bending) sheet, standing on its surface. */
function OnPaper({ paper, u, t, children }: { paper: Paper; u: number; t: number; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const tmp = useMemo(
    () => ({
      p: new THREE.Vector3(),
      n: new THREE.Vector3(),
      x: new THREE.Vector3(1, 0, 0),
      z: new THREE.Vector3(),
      m: new THREE.Matrix4(),
    }),
    [],
  );
  useFrame(() => {
    const o = g.current;
    if (!o) return;
    paper.at(u, t, tmp.p, tmp.n);
    o.position.copy(tmp.p).addScaledVector(tmp.n, 0.002);
    // +Y out of the page, +X to the right, +Z down the page
    tmp.z.crossVectors(tmp.x, tmp.n);
    tmp.m.makeBasis(tmp.x, tmp.n, tmp.z);
    o.quaternion.setFromRotationMatrix(tmp.m);
  });
  return <group ref={g}>{children}</group>;
}

/** Marker wash (selection / hover) or a pen-blue ring (keyboard focus) over one day cell. */
function Highlight({ paper, rect, color, opacity, ring }: { paper: Paper; rect?: Rect; color: string; opacity: number; ring?: boolean }) {
  const tex = useMemo(() => (ring ? ringTexture() : null), [ring]);
  if (!rect) return null;
  const w = (rect.u1 - rect.u0) * paper.width;
  const h = (rect.v1 - rect.v0) * paper.length;
  return (
    <OnPaper paper={paper} u={(rect.u0 + rect.u1) / 2} t={(rect.v0 + rect.v1) / 2}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.001} renderOrder={2}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={color} map={tex} transparent opacity={opacity} depthWrite={false} />
      </mesh>
    </OnPaper>
  );
}

let ring: THREE.Texture | null = null;
function ringTexture() {
  if (ring) return ring;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    x.strokeStyle = "#fff";
    x.lineWidth = 6;
    x.strokeRect(3, 3, 58, 58);
  }
  ring = new THREE.CanvasTexture(c);
  return ring;
}

function Badge({ n }: { n: number }) {
  return (
    <mesh position={[0.07, 0.2, -0.04]} rotation-x={-Math.PI / 2}>
      <circleGeometry args={[0.065, 24]} />
      <meshBasicMaterial map={badgeTexture(n)} transparent />
    </mesh>
  );
}

/** The pad of sheets peeking out under the top page (stack edges). In a board's own frame. */
function Pad({ w, h, z, color, bottom, back }: { w: number; h: number; z: number; color: string; bottom: number; back?: boolean }) {
  const pw = w * 0.94;
  const top = h * 0.03;
  const ph = h - top - h * bottom;
  return (
    <mesh position={[0, -top - ph / 2, z]} rotation-y={back ? Math.PI : 0} receiveShadow>
      <planeGeometry args={[pw, ph]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} roughness={1} />
    </mesh>
  );
}

/** Steel coils round the hinge, threaded through the sheets' punched holes. */
function Binding({ w, hb, radius }: { w: number; hb: number; radius: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = 18;
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const inset = w * 0.04 + 0.035;
    for (let i = 0; i < n; i++) {
      o.position.set(-w / 2 + inset + ((w - 2 * inset) * i) / (n - 1), hb, -BOARD);
      o.rotation.set(0, Math.PI / 2, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [w, hb]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} castShadow>
      <torusGeometry args={[radius, 0.022, 10, 40]} />
      <meshStandardMaterial color="#c3c7ce" metalness={0.9} roughness={0.3} emissive="#5d6168" emissiveIntensity={0.4} />
    </instancedMesh>
  );
}

/** Kraft-board materials with the inked outline of the CSS boards. */
function boardMaterials(w: number, h: number) {
  const make = (top: string, bottom: string) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w);
    c.height = Math.round(h);
    const x = c.getContext("2d");
    if (x) {
      const g = x.createLinearGradient(0, 0, 0, c.height);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      x.fillStyle = g;
      x.fillRect(0, 0, c.width, c.height);
      // board grain
      x.globalAlpha = 0.05;
      for (let i = 0; i < 900; i++) {
        x.fillStyle = i % 2 ? "#000" : "#fff";
        x.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 2, 1);
      }
      x.globalAlpha = 1;
      x.lineWidth = 4;
      x.strokeStyle = "#1f1a14";
      x.strokeRect(2, 2, c.width - 4, c.height - 4);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const edge = new THREE.MeshStandardMaterial({ color: "#3a2f22", roughness: 0.9 });
  const faceMat = (t: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.5, roughness: 0.9 });
  const f = faceMat(make("#c5a576", "#a8865a"));
  const b = faceMat(make("#a88456", "#8a6a40"));
  // box faces: +x, -x, +y, -y, +z, -z
  const front = [edge, edge, edge, edge, f, f];
  const back = [edge, edge, edge, edge, b, b];
  return { front, back, all: [edge, f, b] };
}

/** True while the element is in (or within 160px of) the viewport. */
function useOnScreen(ref: { current: Element | null }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(!!e?.isIntersecting), { rootMargin: "160px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}
