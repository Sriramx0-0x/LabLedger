/* Lanyard student ID (mockup of src/components/student/id-card-3d.tsx).
   - the strap hangs from above the view: a rope simulated with Verlet integration
     (each point moves by its last two positions; length constraints keep it a strap)
   - grab the card and pull, swing or throw it; it springs back on the strap
   - tap / click / the caption button flips it to the lab report; a sideways flick spins it over
   - the laminate catches a moving highlight and the hologram shifts colour with the angle
   - it casts a pixel shadow onto the grid paper (hooks.shadow)
   Faces are drawn on 2D canvases, so the flat fallback shows exactly the same print. */
(() => {
  const U = 100, W = 300, H = 476, CW = W / U, CH = H / U, THICK = 0.03, CLIP = 0.42, STRAP_TOP = 142, FOV = 24, S = 2;
  const STAGE_H = H + STRAP_TOP + 44;
  const NAVY = "#2b2a66", NAVYD = "#1f1e4d", RED = "#b01c1c";
  const INK = "#1c1914", INK2 = "#4a443b", INK3 = "#6f675b", DEEP = "#ebe5d9", BLUE = "#2a4778", MARKER = "#eec455";
  const TC = { poor: "#c4472f", low: "#d9762f", avg: "#dca83a", good: "#8aa24a", great: "#4d7a45", none: "#e2dacb" };
  const SANS = "Geist, system-ui, sans-serif", MONO = '"Geist Mono", ui-monospace, monospace';
  const F = (w, px, fam = SANS) => `${w} ${px}px ${fam}`;

  /* ---------------- 2D print helpers ---------------- */
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function tracked(c, text, x, y, sp, align) {
    const ch = [...text], ws = ch.map((k) => c.measureText(k).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (ch.length - 1);
    let cx = align === "center" ? x - tot / 2 : align === "right" ? x - tot : x;
    const prev = c.textAlign; c.textAlign = "left";
    ch.forEach((k, i) => { c.fillText(k, cx, y); cx += ws[i] + sp; });
    c.textAlign = prev;
  }
  function lines(c, text, maxW) {
    const out = []; let line = "";
    for (const w of text.split(" ")) { const t = line ? line + " " + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out;
  }
  function fit(c, text, maxW) { if (c.measureText(text).width <= maxW) return text; let t = text; while (t.length > 1 && c.measureText(t + "…").width > maxW) t = t.slice(0, -1); return t + "…"; }
  /** a plain placeholder crest: shield, open book, chevron */
  function crest(c, cx, cy, s) {
    c.save(); c.translate(cx, cy);
    const w = s * 0.8, h = s;
    c.beginPath(); c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2, -h / 2); c.lineTo(w / 2, h * 0.05); c.quadraticCurveTo(w / 2, h * 0.38, 0, h / 2); c.quadraticCurveTo(-w / 2, h * 0.38, -w / 2, h * 0.05); c.closePath();
    c.fillStyle = "#f3e9c8"; c.fill(); c.lineWidth = s * 0.04; c.strokeStyle = "#c9a64a"; c.stroke();
    const bw = w * 0.62, bh = h * 0.26, by = -h * 0.14;
    c.fillStyle = NAVY; c.beginPath();
    c.moveTo(0, by + bh * 0.15); c.quadraticCurveTo(-bw * 0.25, by - bh * 0.1, -bw / 2, by); c.lineTo(-bw / 2, by + bh); c.quadraticCurveTo(-bw * 0.25, by + bh * 0.85, 0, by + bh * 1.1);
    c.quadraticCurveTo(bw * 0.25, by + bh * 0.85, bw / 2, by + bh); c.lineTo(bw / 2, by); c.quadraticCurveTo(bw * 0.25, by - bh * 0.1, 0, by + bh * 0.15); c.fill();
    c.fillStyle = RED; c.beginPath(); c.moveTo(-w * 0.3, h * 0.17); c.lineTo(0, h * 0.29); c.lineTo(w * 0.3, h * 0.17); c.lineTo(w * 0.3, h * 0.24); c.lineTo(0, h * 0.36); c.lineTo(-w * 0.3, h * 0.24); c.closePath(); c.fill();
    c.restore();
  }
  function slot(c) { rr(c, W / 2 - 28, 12, 56, 10, 5); c.fillStyle = "#2a2218"; c.fill(); }
  function edge(c) { rr(c, 0.75, 0.75, W - 1.5, H - 1.5, 17.5); c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1.5; c.stroke(); }
  const mk = () => { const cv = document.createElement("canvas"); cv.width = W * S; cv.height = H * S; return cv; };

  function drawFront(cv, d) {
    const c = cv.getContext("2d");
    c.setTransform(S, 0, 0, S, 0, 0); c.clearRect(0, 0, W, H);
    c.save(); rr(c, 0, 0, W, H, 18); c.clip();
    c.fillStyle = "#fbf8f1"; c.fillRect(0, 0, W, H);
    c.strokeStyle = "rgba(43,42,102,.07)"; c.lineWidth = 1;
    for (let i = 0; i < 16; i++) { const y = 150 + i * 22; c.beginPath(); c.moveTo(-10, y); c.bezierCurveTo(60, y - 40, 120, y + 50, 180, y); c.bezierCurveTo(240, y - 50, 280, y - 40, 320, y + 10); c.stroke(); }
    c.globalAlpha = 0.07; crest(c, W / 2, 290, 150); c.globalAlpha = 1;
    c.fillStyle = NAVY; c.fillRect(0, 0, W, 198);
    const g = c.createRadialGradient(W / 2, 0, 0, W / 2, 0, 230); g.addColorStop(0, "rgba(255,255,255,.16)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, W, 198);
    crest(c, W / 2, 76, 84);
    c.textAlign = "center"; c.fillStyle = "#fff"; c.font = F(600, 16); c.fillText(d.college.name, W / 2, 149);
    c.font = F(600, 9); c.fillStyle = "rgba(255,255,255,.72)"; tracked(c, d.college.place.toUpperCase(), W / 2, 167, 3.8, "center");
    c.fillStyle = RED; c.fillRect(0, 193, W, 5);
    c.font = F(700, 9.5); tracked(c, "STUDENT IDENTITY CARD", W / 2, 236, 3, "center");
    c.fillStyle = NAVYD; c.font = F(600, d.name.length > 18 ? 26 : 31);
    lines(c, d.name, W - 48).slice(0, 2).forEach((l, i) => c.fillText(l, W / 2, 274 + i * 33));
    const bw = (W - 48 - 12) / 2;
    [["SECTION", `${d.programme} ${d.section}`], ["BATCH", String(d.batch)]].forEach(([k, v], i) => {
      const x = 24 + i * (bw + 12), y = H - 46 - 58;
      rr(c, x, y, bw, 58, 12); c.fillStyle = "rgba(255,255,255,.75)"; c.fill(); c.strokeStyle = "rgba(43,42,102,.7)"; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = RED; c.font = F(700, 9); tracked(c, k, x + bw / 2, y + 19, 2, "center");
      c.fillStyle = NAVYD; c.font = F(600, 21); c.fillText(fit(c, v, bw - 12), x + bw / 2, y + 45);
    });
    c.fillStyle = NAVY; c.fillRect(0, H - 18, W, 12); c.fillStyle = RED; c.fillRect(0, H - 6, W, 6);
    const sx = W - 42, sy = H - 27;
    c.beginPath(); c.arc(sx, sy, 22, 0, Math.PI * 2);
    const sg = c.createLinearGradient(sx - 22, sy - 22, sx + 22, sy + 22); ["#f6c1d9", "#b9e3f9", "#c9f2c7", "#fbe6a2", "#e3c4f7"].forEach((k, i) => sg.addColorStop(i / 4, k));
    c.fillStyle = sg; c.fill(); c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 2; c.stroke();
    c.beginPath(); c.arc(sx, sy, 16, 0, Math.PI * 2); c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "rgba(43,42,102,.6)"; c.font = F(700, 10); c.fillText("SIT", sx, sy + 4);
    slot(c); edge(c);
    c.restore();
    return { x: sx, y: H - sy, r: 22 }; // hologram centre in px, y from the bottom (texture space)
  }

  function drawBack(cv, d) {
    const c = cv.getContext("2d"), s = d.summary, max = d.maxMark;
    c.setTransform(S, 0, 0, S, 0, 0); c.clearRect(0, 0, W, H);
    c.save(); rr(c, 0, 0, W, H, 18); c.clip();
    c.fillStyle = "#fbf7ee"; c.fillRect(0, 0, W, H);
    c.fillStyle = "rgba(42,71,120,.07)"; for (let y = 24; y < H; y += 24) c.fillRect(0, y, W, 1);
    const mg = c.createLinearGradient(0, 36, 0, 72); mg.addColorStop(0, "#2b2620"); mg.addColorStop(0.6, "#14110d"); mg.addColorStop(1, "#2b2620"); c.fillStyle = mg; c.fillRect(0, 36, W, 36);
    c.textAlign = "left"; c.fillStyle = RED; c.font = F(700, 9.5); tracked(c, "LAB REPORT", 20, 98, 3, "left");
    c.fillStyle = NAVYD; c.font = F(600, 18); c.fillText(fit(c, d.subject, W - 40), 20, 120);
    // average gauge
    const gx = 20 + 46, gy = 132 + 46, t = window.LL.tier(s.average, max), pct = s.average == null ? 0 : s.average / max;
    c.lineWidth = 9.2; c.lineCap = "round";
    c.beginPath(); c.arc(gx, gy, 38.6, 0, Math.PI * 2); c.strokeStyle = DEEP; c.stroke();
    if (pct > 0) { c.beginPath(); c.arc(gx, gy, 38.6, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); c.strokeStyle = TC[t]; c.stroke(); }
    c.lineWidth = 1.1; c.beginPath(); c.arc(gx, gy, 44, 0, Math.PI * 2); c.strokeStyle = INK; c.stroke();
    c.textAlign = "center"; c.fillStyle = INK; c.font = F(600, 24); c.fillText(window.LL.fmt(s.average), gx, gy + 5);
    c.fillStyle = INK3; c.font = F(400, 10); c.fillText(`/ ${max} avg`, gx, gy + 20);
    // badges + trend
    let ty = 146; const tx = 128;
    c.textAlign = "left";
    const badge = (txt, bg, fg) => { c.font = F(700, 11); const w = c.measureText(txt).width + 18; rr(c, tx, ty - 13, w, 19, 9.5); c.fillStyle = bg; c.fill(); c.strokeStyle = INK; c.lineWidth = 1; c.stroke(); c.fillStyle = fg; c.fillText(txt, tx + 9, ty + 1); ty += 26; };
    if (s.star) badge("★ all fives", MARKER, INK);
    if (s.hazard) badge("! needs work", "#c4472f", "#fff");
    const trend = s.trend == null ? "A few more labs and your trend shows up here." : s.trend > 0.25 ? `Climbing: +${s.trend.toFixed(1)} over your recent labs.` : s.trend < -0.25 ? `Dipping: ${s.trend.toFixed(1)} over your recent labs.` : "Holding steady across your labs.";
    c.fillStyle = INK2; c.font = F(400, 12); lines(c, trend, W - tx - 20).slice(0, 4).forEach((l, i) => c.fillText(l, tx, ty + i * 15));
    // lab-by-lab mini bars
    const sc = s.scores, nb = Math.max(sc.length, 1), bx = 20, bw = W - 40, base = 306, gap = 3, w1 = (bw - gap * (nb - 1)) / nb;
    sc.forEach((v, i) => {
      const x = bx + i * (w1 + gap);
      if (v.score != null) { const hh = Math.max(6, (v.score / max) * 66); rr(c, x, base - hh, w1, hh + 3, 3); c.fillStyle = TC[window.LL.tier(v.score, max)]; c.fill(); c.strokeStyle = "rgba(28,25,20,.7)"; c.lineWidth = 1; c.stroke(); }
      else if (v.present) { c.setLineDash([3, 2]); c.strokeStyle = BLUE; c.lineWidth = 1.2; c.strokeRect(x + 0.5, base - 18, w1 - 1, 18); c.setLineDash([]); }
      else { c.save(); c.beginPath(); c.rect(x, base - 4, w1, 4); c.clip(); c.strokeStyle = "#b23f2b"; c.lineWidth = 1; for (let k = -6; k < w1 + 6; k += 3) { c.beginPath(); c.moveTo(x + k, base); c.lineTo(x + k + 4, base - 4); c.stroke(); } c.restore(); }
    });
    c.fillStyle = INK; c.fillRect(bx, base, bw, 1.5);
    c.fillStyle = INK3; c.font = F(400, 8, MONO); c.textAlign = "center";
    sc.forEach((v, i) => { const lbl = nb > 10 ? (v.labNumber % 2 ? String(v.labNumber) : "") : `L${v.labNumber}`; c.fillText(lbl, bx + i * (w1 + gap) + w1 / 2, base + 11); });
    // stats
    const sw = (W - 40 - 16) / 3, best = d.best;
    [[`${s.attendance.pct}%`, "ATTENDANCE", s.attendance.pct < 75], [`${s.attendance.attended}/${s.attendance.held}`, "LABS DONE"], [best ? `L${best.labNumber}` : "–", "BEST LAB"]].forEach(([v, k, warn], i) => {
      const x = 20 + i * (sw + 8), y = 326;
      rr(c, x, y, sw, 42, 8); c.fillStyle = "#fcfbf8"; c.fill(); c.strokeStyle = "rgba(28,25,20,.7)"; c.lineWidth = 1; c.stroke();
      c.fillStyle = warn ? "#b23f2b" : INK; c.font = F(600, 18); c.fillText(v, x + sw / 2, y + 22);
      c.fillStyle = INK3; c.font = F(400, 8); tracked(c, k, x + sw / 2, y + 35, 1, "center");
    });
    c.textAlign = "left"; c.fillStyle = INK3; c.font = F(400, 8);
    lines(c, `Marks as recorded in LabLedger for ${d.usn}. Labs are counted by lab number, not date. Questions about a mark? Ask your lab teacher.`, W - 40).slice(0, 3).forEach((l, i) => c.fillText(l, 20, H - 56 + i * 10));
    c.fillStyle = RED; c.fillRect(0, H - 18, W, 6); c.fillStyle = NAVY; c.fillRect(0, H - 12, W, 12);
    slot(c); edge(c);
    c.restore();
  }

  function webgl() { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl"))); } catch (e) { return false; } }

  /* ---------------- flat fallback (no WebGL, or reduced motion) ---------------- */
  function flat(stage, front, back, hooks) {
    stage.classList.add("flat");
    const b = document.createElement("div");
    b.className = "flatcard";
    front.className = "face f"; back.className = "face b";
    b.append(front, back); stage.append(b);
    let isBack = false;
    const flip = () => { isBack = !isBack; b.classList.toggle("back", isBack); hooks.onFlip?.(isBack); };
    b.addEventListener("click", flip);
    return { flip, isBack: () => isBack, update() {}, three: false };
  }

  /* ---------------- WebGL card ---------------- */
  function mount(stage, data, hooks = {}) {
    const front = mk(), back = mk();
    let holo = drawFront(front, data); drawBack(back, data);
    const T = window.THREE;
    if (!T || !webgl() || hooks.flat) {
      const api = flat(stage, front, back, hooks);
      api.update = (d) => { drawFront(front, d); drawBack(back, d); };
      return api;
    }
    const PAD = 230; let w = (stage.clientWidth || 360) + PAD * 2; const h = STAGE_H;
    const r = new T.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(w, h); r.setClearColor(0x000000, 0);
    stage.appendChild(r.domElement);
    Object.assign(r.domElement.style, { position: "absolute", left: -PAD + "px", top: "0", pointerEvents: "none" });
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(FOV, w / h, 0.1, 100);
    const dist = h / U / (2 * Math.tan((FOV * Math.PI) / 360));
    cam.position.set(0, 0, dist);
    scene.add(new T.AmbientLight(0xffffff, 0.75));
    const dl = new T.DirectionalLight(0xffffff, 0.6); dl.position.set(2, 3, 4); scene.add(dl);

    // textures + laminate shader (print colour shown as-is; sheen + hologram added on top)
    const tf = new T.CanvasTexture(front), tb = new T.CanvasTexture(back);
    for (const t of [tf, tb]) { t.anisotropy = r.capabilities.getMaxAnisotropy(); t.minFilter = T.LinearMipmapLinearFilter; }
    const vs = "varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){vUv=uv;vec4 wp=modelMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*normal);vV=normalize(cameraPosition-wp.xyz);gl_Position=projectionMatrix*viewMatrix*wp;}";
    const fs = "uniform sampler2D map;uniform float uSheen;uniform float uAngle;uniform vec3 uHolo;uniform vec2 uSize;varying vec2 vUv;varying vec3 vN;varying vec3 vV;" +
      "void main(){vec4 c=texture2D(map,vUv);if(c.a<.5)discard;" +
      "if(uHolo.z>0.){vec2 p=vUv*uSize;float d=distance(p,uHolo.xy);if(d<uHolo.z-1.5){float a=atan(p.y-uHolo.y,p.x-uHolo.x)+uAngle;vec3 hc=.62+.38*cos(a+vec3(0.,2.1,4.2));c.rgb=mix(c.rgb,hc,.6);}}" +
      "float t=vUv.x*.7+(1.-vUv.y)*.5;float b=smoothstep(.17,0.,abs(t-uSheen));c.rgb+=b*.2;" +
      "float f=clamp(dot(normalize(vN),normalize(vV)),0.,1.);c.rgb*=.86+.14*f;gl_FragColor=vec4(c.rgb,1.);}";
    const mat = (map, hz) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { map: { value: map }, uSheen: { value: 0.5 }, uAngle: { value: 0 }, uHolo: { value: new T.Vector3(holo.x, holo.y, hz ? holo.r : 0) }, uSize: { value: new T.Vector2(W, H) } } });
    const mf = mat(tf, true), mb = mat(tb, false);
    const plane = new T.PlaneGeometry(CW, CH);
    const fm = new T.Mesh(plane, mf); fm.position.z = THICK / 2 + 0.002;
    const bm = new T.Mesh(plane, mb); bm.rotation.y = Math.PI; bm.position.z = -(THICK / 2 + 0.002);
    const shape = new T.Shape(), rx = 0.18, hw = CW / 2, hh = CH / 2;
    shape.moveTo(-hw + rx, -hh); shape.lineTo(hw - rx, -hh); shape.quadraticCurveTo(hw, -hh, hw, -hh + rx); shape.lineTo(hw, hh - rx); shape.quadraticCurveTo(hw, hh, hw - rx, hh); shape.lineTo(-hw + rx, hh); shape.quadraticCurveTo(-hw, hh, -hw, hh - rx); shape.lineTo(-hw, -hh + rx); shape.quadraticCurveTo(-hw, -hh, -hw + rx, -hh);
    const bodyGeo = new T.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }); bodyGeo.translate(0, 0, -THICK / 2);
    const bodyM = new T.Mesh(bodyGeo, new T.MeshStandardMaterial({ color: 0xe2d9c6, roughness: 0.6 }));
    const body = new T.Group(); body.add(bodyM, fm, bm); body.position.y = -(CLIP + CH / 2);
    const metal = new T.MeshStandardMaterial({ color: 0xc4c8cf, metalness: 0.55, roughness: 0.3 });
    const ring = new T.Mesh(new T.TorusGeometry(0.1, 0.017, 10, 28), metal); ring.rotation.y = Math.PI / 2; ring.position.y = -CLIP - 0.06;
    const swivel = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.2, 12), metal); swivel.position.y = -0.17;
    const eye = new T.Mesh(new T.TorusGeometry(0.045, 0.014, 8, 16), metal); eye.position.y = -0.05;
    const cardG = new T.Group(); cardG.add(body, ring, swivel, eye); cardG.rotation.order = "ZYX"; scene.add(cardG);
    const crimp = new T.Mesh(new T.BoxGeometry(0.36, 0.14, 0.07), metal); scene.add(crimp);

    // strap: navy weave, red edges, placeholder text woven in
    const sc = document.createElement("canvas"); sc.width = 64; sc.height = 512;
    { const c = sc.getContext("2d"); const g = c.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, NAVYD); g.addColorStop(0.5, "#3a3980"); g.addColorStop(1, NAVYD); c.fillStyle = g; c.fillRect(0, 0, 64, 512);
      c.fillStyle = RED; c.fillRect(0, 0, 6, 512); c.fillRect(58, 0, 6, 512);
      c.fillStyle = "rgba(255,255,255,.06)"; for (let y = 0; y < 512; y += 4) c.fillRect(6, y, 52, 1);
      c.save(); c.translate(36, 0); c.rotate(Math.PI / 2); c.fillStyle = "rgba(251,248,241,.85)"; c.font = F(700, 15); tracked(c, "SAMPLE · CAMPUS · SAMPLE · CAMPUS", 10, 0, 5, "left"); c.restore(); }
    const st = new T.CanvasTexture(sc); st.wrapT = T.RepeatWrapping;
    const NP = 16, sp = new Float32Array(NP * 2 * 3), su = new Float32Array(NP * 2 * 2), idx = [];
    for (let i = 0; i < NP; i++) { su.set([0, i / 3, 1, i / 3], i * 4); if (i < NP - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const sg = new T.BufferGeometry(); sg.setAttribute("position", new T.BufferAttribute(sp, 3)); sg.setAttribute("uv", new T.BufferAttribute(su, 2)); sg.setIndex(idx);
    const strap = new T.Mesh(sg, new T.MeshStandardMaterial({ map: st, side: T.DoubleSide, roughness: 0.85 })); scene.add(strap);

    // rope (Verlet)
    const topY = h / U / 2, jointRest = topY - STRAP_TOP / U + CLIP, anchor = { x: 0, y: topY + 0.8 }, L = anchor.y - jointRest, seg = L / (NP - 1);
    const P = []; for (let i = 0; i < NP; i++) { const y = anchor.y - seg * i, x = hooks.still ? 0 : 0.55 * (i / (NP - 1)) ** 2; P.push({ x, y, px: x, py: y }); }
    let roll = 0, rollV = 0, tw = 0, av = 0, Tw = 0, tiltX = 0, tiltY = 0, hx = 0.5, hy = 0.5, grab = null, time = 0, visible = true, raf = 0, lastT = 0;
    const ray = new T.Raycaster(), ndc = new T.Vector2();
    const toWorld = (e) => { const rc = r.domElement.getBoundingClientRect(); ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(ndc, cam); const o = ray.ray.origin, dv = ray.ray.direction, k = -o.z / dv.z; return { x: o.x + dv.x * k, y: o.y + dv.y * k }; };
    const hit = (e) => { toWorld(e); return ray.intersectObjects([fm, bm, bodyM]).length > 0; };
    const isBack = () => Math.round(Tw / Math.PI) % 2 !== 0;
    const flip = (dir = 1) => { Tw += Math.PI * dir; hooks.onFlip?.(isBack()); kick(); };
    const cv = r.domElement;
    const inside = (e) => { const rc = cv.getBoundingClientRect(); return e.clientX >= rc.left && e.clientX <= rc.right && e.clientY >= rc.top && e.clientY <= rc.bottom; };
    addEventListener("pointerdown", (e) => {
      if (!visible || document.querySelector("dialog[open]") || !inside(e) || e.target.closest("button,a,input,textarea,.card,.menu,.dock") || !hit(e)) return;
      const wpt = toWorld(e), j = P[NP - 1];
      grab = { ox: wpt.x - j.x, oy: wpt.y - j.y, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, vx: 0, lx: wpt.x, lt: performance.now(), tx: j.x, ty: j.y, id: e.pointerId };
      stage.style.cursor = "grabbing"; document.body.style.userSelect = "none"; e.preventDefault(); kick();
    });
    addEventListener("pointermove", (e) => {
      if (grab) {
        const wpt = toWorld(e), now = performance.now();
        grab.moved = Math.max(grab.moved, Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy));
        let tx = wpt.x - grab.ox, ty = wpt.y - grab.oy;
        const dx = tx - anchor.x, dy = ty - anchor.y, dd = Math.hypot(dx, dy);
        if (dd > L) { tx = anchor.x + (dx / dd) * L; ty = anchor.y + (dy / dd) * L; }
        grab.tx = tx; grab.ty = ty;
        const dt = Math.max(1, now - grab.lt); grab.vx = grab.vx * 0.6 + ((wpt.x - grab.lx) / dt) * 1000 * 0.4; grab.lx = wpt.x; grab.lt = now;
        kick(); return;
      }
      if (!visible || !inside(e)) { if (hx !== 0.5) { hx = 0.5; hy = 0.5; stage.style.cursor = ""; kick(); } return; }
      const rc = cv.getBoundingClientRect(); hx = 0.5 + ((e.clientX - rc.left) / rc.width - 0.5) * 2.2; hy = (e.clientY - rc.top) / rc.height;
      hx = Math.max(0, Math.min(1, hx));
      if (e.pointerType === "mouse") stage.style.cursor = hit(e) ? "grab" : "";
      kick();
    }, { passive: true });
    const release = () => {
      if (!grab) return;
      const quick = grab.moved < 8 && performance.now() - grab.t < 400;
      if (quick) flip(hx < 0.5 ? -1 : 1);
      else if (Math.abs(grab.vx) > 5) { av += Math.sign(grab.vx) * 14; Tw = Math.round((tw + av * 0.28) / Math.PI) * Math.PI; hooks.onFlip?.(isBack()); }
      grab = null; stage.style.cursor = "grab"; document.body.style.userSelect = ""; kick();
    };
    addEventListener("pointerup", release); addEventListener("pointercancel", release);

    const v3 = new T.Vector3();
    const corners = [[-CW / 2, CH / 2], [CW / 2, CH / 2], [CW / 2, -CH / 2], [-CW / 2, -CH / 2]];
    function shadowQuad() {
      const rc = cv.getBoundingClientRect();
      if (rc.bottom < 0 || rc.top > innerHeight) return null;
      fm.updateMatrixWorld(true);
      return corners.map(([x, y]) => { v3.set(x, y, 0); fm.localToWorld(v3); v3.project(cam); return [rc.left + ((v3.x + 1) / 2) * rc.width + 16, rc.top + ((1 - v3.y) / 2) * rc.height + 22]; });
    }
    function step(dt) {
      time += dt;
      const g = -16, damp = 0.984, last = NP - 1;
      for (let i = 1; i < NP; i++) {
        const p = P[i];
        if (grab && i === last) { p.px = p.x; p.py = p.y; p.x = grab.tx; p.y = grab.ty; continue; }
        const vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
        p.px = p.x; p.py = p.y;
        const ax = i === last && !grab && !hooks.still ? Math.sin(time * 1.25) * 0.22 : 0;
        p.x += vx + ax * dt * dt; p.y += vy + g * dt * dt;
      }
      for (let it = 0; it < 22; it++)
        for (let s = 0; s < last; s++) {
          const a = P[s], b = P[s + 1], wa = s === 0 ? 0 : 1, wb = s + 1 === last ? (grab ? 0 : 0.35) : 1, tot = wa + wb;
          if (!tot) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, diff = (d - seg) / d;
          a.x += dx * diff * (wa / tot); a.y += dy * diff * (wa / tot); b.x -= dx * diff * (wb / tot); b.y -= dy * diff * (wb / tot);
        }
      const j = P[last], pj = P[last - 1], target = Math.atan2(j.x - pj.x, -(j.y - pj.y));
      rollV += ((target - roll) * 120 - rollV * 13) * dt; roll += rollV * dt;
      av += ((Tw - tw) * 40 - av * 7.5) * dt; tw += av * dt;
      const k = Math.min(1, dt * 8);
      tiltX += ((grab ? 0 : (hy - 0.55) * -0.22) - tiltX) * k; tiltY += ((grab ? 0 : (hx - 0.5) * 0.32) - tiltY) * k;
    }
    function frame(t) {
      raf = 0;
      if (!visible) { lastT = 0; return; }
      const dt = Math.min(1 / 30, (t - (lastT || t)) / 1000); lastT = t;
      step(dt / 2); step(dt / 2);
      const j = P[NP - 1];
      cardG.position.set(j.x, j.y, 0); cardG.rotation.set(tiltX, tw + tiltY, roll);
      crimp.position.set(j.x, j.y + 0.02, 0); crimp.rotation.z = roll;
      for (let i = 0; i < NP; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(NP - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tx, ty) || 1, nx = -ty / tl * 0.14, ny = tx / tl * 0.14, p = P[i];
        sp.set([p.x - nx, p.y - ny, -0.01, p.x + nx, p.y + ny, -0.01], i * 6);
      }
      sg.attributes.position.needsUpdate = true; sg.computeVertexNormals(); sg.computeBoundingSphere();
      const sheen = 0.5 + (tiltY + Math.sin(tw) * 0.6 + roll * 0.8) * 1.3;
      mf.uniforms.uSheen.value = mb.uniforms.uSheen.value = sheen;
      mf.uniforms.uAngle.value = tw * 2 + roll * 3 + tiltY * 5;
      r.render(scene, cam);
      hooks.shadow?.(shadowQuad());
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && visible) raf = requestAnimationFrame(frame); }
    const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); else hooks.shadow?.(null); });
    io.observe(stage);
    const ro = new ResizeObserver(() => { const nw = stage.clientWidth + PAD * 2; if (nw > PAD * 2 && nw !== w) { w = nw; r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); } });
    ro.observe(stage);
    kick();
    return {
      three: true, flip, isBack,
      update(d) { holo = drawFront(front, d); drawBack(back, d); tf.needsUpdate = true; tb.needsUpdate = true; kick(); },
      nudge(x) { const j = P[NP - 1]; j.px -= x; kick(); },
    };
  }
  window.Card3D = { mount, STAGE_H };
})();
