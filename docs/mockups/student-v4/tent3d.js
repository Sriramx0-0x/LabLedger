/* Desk tent calendar (mockup of src/components/student/calendar/tent-3d.tsx).
     closed  - lying flat on the desk, the two boards folded together
     opening - lifts up and unfolds into an A-shape, turning to face you
     months  - each page bends as it flips over the spiral binding
     pins    - a note is a 3D push pin that drops into its day
   Tent space: hinge at y = HB. A sheet hanging at angle phi from the hinge runs along
   d(phi) = (0, -cos phi, sin phi); a frame group with rotation.x = -phi holds it.
   Without WebGL (or with reduced motion) the same printed month is shown flat. */
(() => {
  const BW = 4.4, BH = 3.3, LEAN = (22 * Math.PI) / 180, HB = BH * Math.cos(LEAN), TW = 1100, TH = 825, SEGS = 24;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const X0 = 28, Y0 = 176, CWD = (TW - 56) / 7, CHT = (TH - Y0 - 22) / 6;
  const SANS = "Geist, system-ui, sans-serif";
  const TC = { poor: "#c4472f", low: "#d9762f", avg: "#dca83a", good: "#8aa24a", great: "#4d7a45" };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  const cellOf = (y, m, day) => { const off = (new Date(y, m, 1).getDay() + 6) % 7, i = off + day - 1; return { r: (i / 7) | 0, c: i % 7 }; };
  const cellRect = (r, c) => ({ x: X0 + c * CWD, y: Y0 + r * CHT, w: CWD, h: CHT });

  /** one printed month sheet; `printed` = no selection/pins (those are 3D objects) */
  function drawMonth(cv, y, m, o) {
    const c = cv.getContext("2d"), LL = window.LL;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#fdfbf6"; c.fillRect(0, 0, TW, TH);
    c.strokeStyle = "#e2dacb"; c.lineWidth = 2; c.strokeRect(1, 1, TW - 2, TH - 2);
    c.fillStyle = "#3b352c"; for (let i = 0; i < 11; i++) { c.beginPath(); c.arc(130 + i * 84, 30, 8, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = "#1c1914"; c.font = `700 54px ${SANS}`; c.textAlign = "left"; c.fillText(MONTHS[m], X0 + 4, 112);
    const mw = c.measureText(MONTHS[m]).width; c.fillStyle = "#6f675b"; c.font = `500 40px ${SANS}`; c.fillText(String(y), X0 + 18 + mw, 112);
    c.fillStyle = "#b23f2b"; c.font = `600 20px ${SANS}`; c.textAlign = "right"; c.fillText("LabLedger", TW - X0, 108);
    c.textAlign = "center"; c.font = `600 19px ${SANS}`;
    DAYS.forEach((d, i) => { c.fillStyle = i > 4 ? "#b23f2b" : "#4a443b"; c.fillText(d, X0 + CWD * i + CWD / 2, Y0 - 14); });
    const first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
    for (let r = 0; r < 6; r++) for (let k = 0; k < 7; k++) {
      const { x, y: yy, w, h } = cellRect(r, k), dn = r * 7 + k - off + 1, inM = dn >= 1 && dn <= dim;
      const date = new Date(y, m, dn), key = LL.key(date);
      if (k > 4) { c.fillStyle = "rgba(178,63,43,.035)"; c.fillRect(x, yy, w, h); }
      if (inM && key === o.selected) { c.fillStyle = "rgba(42,71,120,.10)"; c.fillRect(x, yy, w, h); }
      else if (inM && key === o.hover) { c.fillStyle = "rgba(28,25,20,.05)"; c.fillRect(x, yy, w, h); }
      c.strokeStyle = "#ebe5d9"; c.lineWidth = 1.5; c.strokeRect(x, yy, w, h);
      if (inM && key === o.selected) { c.strokeStyle = "#2a4778"; c.lineWidth = 3; c.strokeRect(x + 1.5, yy + 1.5, w - 3, h - 3); }
      c.textAlign = "left"; c.font = `600 24px ${SANS}`; c.fillStyle = inM ? "#1c1914" : "#cfc6b6";
      c.fillText(String(date.getDate()), x + 12, yy + 32);
      if (inM && key === o.today) { c.beginPath(); c.arc(x + 12 + c.measureText(String(date.getDate())).width / 2, yy + 24, 19, 0, Math.PI * 2); c.strokeStyle = "#2a4778"; c.lineWidth = 2.5; c.stroke(); }
      if (!inM) continue;
      const items = (o.byDay.get(key) || []).slice(0, 2);
      items.forEach((it, i) => {
        const py = yy + 46 + i * 27; let txt, bg = null, fg = "#1c1914", stroke = null, dash = false;
        if (it.kind === "planned") { txt = `${it.short} L${it.labNumber} ${it.start}`; stroke = "#6f675b"; dash = true; fg = "#4a443b"; }
        else if (it.state === "live") { txt = `${it.short} L${it.labNumber} ${it.checkedIn ? "here" : "live"}`; bg = "#2a4778"; fg = "#fff"; }
        else if (it.state === "absent") { txt = `${it.short} L${it.labNumber} absent`; stroke = "#b23f2b"; fg = "#b23f2b"; }
        else { txt = `${it.short} L${it.labNumber} · ${LL.fmt(it.score)}`; bg = TC[LL.tier(it.score, it.maxMark)] || "#e2dacb"; }
        c.font = `600 16px ${SANS}`;
        let tw = c.measureText(txt).width; const maxW = w - 16;
        while (tw + 16 > maxW && txt.length > 3) { txt = txt.slice(0, -2) + "…"; tw = c.measureText(txt).width; }
        rr(c, x + 8, py, Math.min(maxW, tw + 16), 22, 11);
        if (bg) { c.globalAlpha = it.state === "live" ? 1 : 0.42; c.fillStyle = bg; c.fill(); c.globalAlpha = 1; }
        if (stroke) { c.setLineDash(dash ? [5, 4] : []); c.strokeStyle = stroke; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]); }
        c.fillStyle = fg; c.fillText(txt, x + 16, py + 16);
      });
      const more = (o.byDay.get(key) || []).length - 2;
      if (more > 0) { c.fillStyle = "#6f675b"; c.font = `500 14px ${SANS}`; c.fillText(`+${more} more`, x + 10, yy + h - 8); }
      if (o.pinDots && o.notes.has(key)) { const px = x + w - 20, py = yy + 20; c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(px + 3, py + 5, 7, 4, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#c0392b"; c.beginPath(); c.arc(px, py, 9, 0, Math.PI * 2); c.fill(); c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.arc(px - 3, py - 3, 3, 0, Math.PI * 2); c.fill(); }
    }
  }
  /** texture px → day key inside month (or null) */
  function keyAt(px, py, y, m) {
    const k = Math.floor((px - X0) / CWD), r = Math.floor((py - Y0) / CHT);
    if (k < 0 || k > 6 || r < 0 || r > 5) return null;
    const off = (new Date(y, m, 1).getDay() + 6) % 7, dn = r * 7 + k - off + 1, dim = new Date(y, m + 1, 0).getDate();
    return dn >= 1 && dn <= dim ? window.LL.key(new Date(y, m, dn)) : null;
  }
  function webgl() { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl"))); } catch (e) { return false; } }

  /**
   * api: { byDay(): Map<key, items[]>, notes(): Set<key>, today, onSelect(key), onHover?(key) }
   * returns { show(y, m, dir), select(key), refresh(dropKey?), open(), close(cb), three }
   */
  function mount(stage, api) {
    const T = window.THREE, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let Y = 0, M = 0, sel = null, hov = null;
    const opts = () => ({ today: api.today, byDay: api.byDay(), notes: api.notes(), selected: sel, hover: hov });
    const mkCanvas = () => { const cv = document.createElement("canvas"); cv.width = TW; cv.height = TH; return cv; };

    /* ---------- flat fallback ---------- */
    if (!T || !webgl() || reduced) {
      const cv = mkCanvas(); cv.className = "flatmonth"; stage.append(cv);
      const draw = () => drawMonth(cv, Y, M, { ...opts(), pinDots: true });
      const pick = (e) => { const rc = cv.getBoundingClientRect(); return keyAt(((e.clientX - rc.left) / rc.width) * TW, ((e.clientY - rc.top) / rc.height) * TH, Y, M); };
      cv.addEventListener("click", (e) => { const k = pick(e); if (k) api.onSelect(k); });
      cv.addEventListener("pointermove", (e) => { const k = pick(e); if (k !== hov) { hov = k; cv.style.cursor = k ? "pointer" : "default"; draw(); } });
      return { three: false, show(y, m) { Y = y; M = m; draw(); }, select(k) { sel = k; draw(); }, refresh() { draw(); }, open() { draw(); }, close(cb) { cb(); } };
    }

    /* ---------- WebGL tent ---------- */
    const r = new T.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setClearColor(0, 0);
    stage.append(r.domElement);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 100);
    scene.add(new T.AmbientLight(0xffffff, 0.82));
    const dl = new T.DirectionalLight(0xffffff, 0.45); dl.position.set(1.5, 4, 5); scene.add(dl);
    function fitCam() {
      const w = stage.clientWidth || 600, h = stage.clientHeight || 400;
      r.setSize(w, h); cam.aspect = w / h;
      const d = 9.6 * Math.max(1, 1.35 / cam.aspect);
      cam.position.set(0, HB * 0.7 + d * 0.16, d); cam.lookAt(0, HB * 0.45, 0); cam.updateProjectionMatrix();
    }
    // desk shadow
    const shc = document.createElement("canvas"); shc.width = shc.height = 128;
    { const c = shc.getContext("2d"), g = c.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, "rgba(40,30,15,.35)"); g.addColorStop(1, "rgba(40,30,15,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
    const deskSh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(shc), transparent: true, depthWrite: false }));
    deskSh.rotation.x = -Math.PI / 2; deskSh.position.y = 0.002; scene.add(deskSh);
    const tent = new T.Group(); scene.add(tent);
    const frame = () => { const g = new T.Group(); g.position.y = HB; tent.add(g); return g; };
    const frontF = frame(), backF = frame(), flipF = frame();
    const board = new T.MeshStandardMaterial({ color: 0x5b5148, roughness: 0.9 });
    for (const f of [frontF, backF]) { const b = new T.Mesh(new T.BoxGeometry(BW + 0.12, BH + 0.06, 0.04), board); b.position.set(0, -BH / 2 - 0.02, -0.03); f.add(b); }
    const paperBack = new T.MeshStandardMaterial({ color: 0xf3eee2, roughness: 0.95 });
    { const bs = new T.Mesh(new T.PlaneGeometry(BW, BH), paperBack); bs.position.set(0, -BH / 2, 0.012); backF.add(bs); }
    const cvCur = mkCanvas(), cvUnder = mkCanvas(), cvFlip = mkCanvas();
    const tex = (cv) => { const t = new T.CanvasTexture(cv); t.anisotropy = r.capabilities.getMaxAnisotropy(); return t; };
    const tCur = tex(cvCur), tUnder = tex(cvUnder), tFlip = tex(cvFlip);
    const cur = new T.Mesh(new T.PlaneGeometry(BW, BH), new T.MeshBasicMaterial({ map: tCur })); cur.position.set(0, -BH / 2, 0.014); frontF.add(cur);
    const under = new T.Mesh(new T.PlaneGeometry(BW, BH), new T.MeshBasicMaterial({ map: tUnder })); under.position.set(0, -BH / 2, 0.008); frontF.add(under);
    const fg = new T.PlaneGeometry(BW, BH, 1, SEGS);
    const flipFront = new T.Mesh(fg, new T.MeshBasicMaterial({ map: tFlip, side: T.FrontSide }));
    const flipBack = new T.Mesh(fg, new T.MeshStandardMaterial({ color: 0xf3eee2, roughness: 0.95, side: T.BackSide }));
    flipF.add(flipFront, flipBack); flipF.visible = false;
    const metal = new T.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.6, roughness: 0.35 });
    for (let i = 0; i < 11; i++) { const ring = new T.Mesh(new T.TorusGeometry(0.1, 0.014, 8, 20), metal); ring.rotation.y = Math.PI / 2; ring.position.set(-BW / 2 + 0.6 + i * ((BW - 1.2) / 10), HB + 0.01, 0); tent.add(ring); }
    const pins = new T.Group(); frontF.add(pins);

    function bend(amt) {
      const pos = fg.attributes.position; let yy = 0, zz = 0; const ds = BH / SEGS;
      for (let j = 0; j <= SEGS; j++) {
        pos.setXYZ(j * 2, -BW / 2, yy, zz + 0.016); pos.setXYZ(j * 2 + 1, BW / 2, yy, zz + 0.016);
        const b = amt * ((j + 0.5) / SEGS) ** 1.5; yy -= Math.cos(b) * ds; zz += Math.sin(b) * ds;
      }
      pos.needsUpdate = true; fg.computeVertexNormals(); fg.computeBoundingSphere();
    }
    bend(0);

    /* pins */
    let pinParts = null;
    function pinMesh() {
      if (!pinParts) {
        const prof = [[0, 0.0], [0.05, 0.0], [0.058, 0.012], [0.05, 0.024], [0.032, 0.04], [0.03, 0.07], [0.06, 0.085], [0.066, 0.1], [0.06, 0.118], [0.03, 0.128], [0, 0.13]].map(([a, b]) => new T.Vector2(a * 1.5, b * 1.5));
        pinParts = { head: new T.LatheGeometry(prof, 20), needle: new T.CylinderGeometry(0.006, 0.002, 0.12, 6), red: new T.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.3, metalness: 0.05 }), steel: new T.MeshStandardMaterial({ color: 0xd0d4da, metalness: 0.8, roughness: 0.25 }) };
      }
      const g = new T.Group(), head = new T.Mesh(pinParts.head, pinParts.red), needle = new T.Mesh(pinParts.needle, pinParts.steel);
      head.position.y = 0.0; needle.position.y = -0.05; g.add(head, needle);
      const outer = new T.Group(); g.rotation.x = Math.PI / 2; outer.add(g); return outer;
    }
    const pinAnims = [];
    function buildPins(dropKey) {
      pins.clear(); pinAnims.length = 0;
      for (const key of api.notes()) {
        const d = window.LL.parse(key);
        if (d.getFullYear() !== Y || d.getMonth() !== M) continue;
        const { r: rr2, c } = cellOf(Y, M, d.getDate()), rc = cellRect(rr2, c);
        const p = pinMesh(), lx = ((rc.x + rc.w - 22) / TW - 0.5) * BW, ly = -((rc.y + 22) / TH) * BH;
        p.position.set(lx, ly, 0.014); p.rotation.z = 0.3; p.rotation.y = -0.25;
        pins.add(p);
        if (key === dropKey && !reduced) { pinAnims.push({ p, t0: performance.now() }); p.position.z = 1.1; }
      }
    }
    function animPins(t) {
      for (let i = pinAnims.length - 1; i >= 0; i--) {
        const a = pinAnims[i], u = (t - a.t0) / 900;
        if (u >= 1) { a.p.position.z = 0.014; a.p.rotation.y = -0.25; pinAnims.splice(i, 1); continue; }
        const fall = clamp01(u / 0.45);
        a.p.position.z = 0.014 + 1.1 * (1 - fall * fall) - (u > 0.45 && u < 0.6 ? Math.sin(((u - 0.45) / 0.15) * Math.PI) * 0.03 : 0);
        a.p.rotation.y = -0.25 + (u < 0.45 ? (1 - fall) * 6 : Math.sin(u * 40) * 0.25 * (1 - u));
      }
    }

    /* textures */
    const printCur = () => { drawMonth(cvCur, Y, M, opts()); tCur.needsUpdate = true; };
    const plain = () => ({ ...opts(), selected: null, hover: null });
    const nextOf = (y, m, k) => { const d = new Date(y, m + k, 1); return [d.getFullYear(), d.getMonth()]; };

    /* state + animations */
    let phiF = 0.015, phiB = -0.015, lie = -Math.PI / 2, turn = -0.6, turnT = 0, openU = 0, openDir = 0, openCb = null, flipA = null, raf = 0, last = 0, drag = null;
    function layout() {
      const lift = ease(clamp01(openU / 0.5)), unf = ease(clamp01((openU - 0.4) / 0.6));
      lie = (-Math.PI / 2) * (1 - lift);
      phiF = 0.015 + (LEAN - 0.015) * unf; phiB = -(0.015 + (LEAN - 0.015) * unf);
      tent.rotation.x = lie; tent.rotation.y = -0.6 * (1 - lift) + turn;
      frontF.rotation.x = -phiF; backF.rotation.x = -phiB;
      const sw = BW + 1.2, sd = 0.6 + 2.4 * unf * lift + (1 - lift) * BH * 0.9;
      deskSh.scale.set(sw, sd, 1); deskSh.position.z = (1 - lift) * -BH * 0.45;
    }
    function tick(t) {
      raf = 0;
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      if (openDir) { openU = clamp01(openU + (openDir * dt) / (openDir > 0 ? 1.35 : 0.8)); if ((openDir > 0 && openU >= 1) || (openDir < 0 && openU <= 0)) { openDir = 0; const cb = openCb; openCb = null; cb?.(); } }
      if (!drag) turnT *= 0.9;
      turn += (turnT - turn) * Math.min(1, dt * 10);
      if (flipA) {
        const u = clamp01((t - flipA.t0) / 850), e = ease(u), from = flipA.dir > 0 ? LEAN : 2 * Math.PI - LEAN, to = flipA.dir > 0 ? 2 * Math.PI - LEAN : LEAN;
        flipF.rotation.x = -(from + (to - from) * e);
        bend(-0.95 * Math.sin(Math.PI * u) * flipA.dir);
        if (u >= 1) { const done = flipA.done; flipA = null; flipF.visible = false; done(); }
      }
      animPins(t);
      layout();
      r.render(scene, cam);
      if (openDir || flipA || pinAnims.length || Math.abs(turn - turnT) > 0.001 || drag || Math.abs(turnT) > 0.001) raf = requestAnimationFrame(tick); else last = 0;
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

    function show(y, m, dir) {
      if (!dir || flipA) {
        Y = y; M = m; printCur(); const [ny, nm] = nextOf(Y, M, 1); drawMonth(cvUnder, ny, nm, plain()); tUnder.needsUpdate = true; buildPins(); kick(); return;
      }
      if (dir > 0) {
        drawMonth(cvFlip, Y, M, plain()); tFlip.needsUpdate = true;
        Y = y; M = m; drawMonth(cvUnder, Y, M, plain()); tUnder.needsUpdate = true;
        cur.visible = false; pins.visible = false; flipF.visible = true; bend(0);
        flipA = { t0: performance.now(), dir: 1, done: () => { printCur(); cur.visible = true; pins.visible = true; buildPins(); const [ny, nm] = nextOf(Y, M, 1); drawMonth(cvUnder, ny, nm, plain()); tUnder.needsUpdate = true; } };
      } else {
        Y = y; M = m; drawMonth(cvFlip, Y, M, plain()); tFlip.needsUpdate = true;
        pins.visible = false; flipF.visible = true; bend(0);
        flipA = { t0: performance.now(), dir: -1, done: () => { printCur(); pins.visible = true; buildPins(); const [ny, nm] = nextOf(Y, M, 1); drawMonth(cvUnder, ny, nm, plain()); tUnder.needsUpdate = true; } };
      }
      kick();
    }

    /* pointer: hover + click a day; drag sideways to turn the tent */
    const ray = new T.Raycaster(), ndc = new T.Vector2(), cv = r.domElement;
    function dayAt(e) {
      const rc = cv.getBoundingClientRect(); ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      if (!cur.visible || openU < 1) return null;
      const h = ray.intersectObject(cur)[0];
      return h && h.uv ? keyAt(h.uv.x * TW, (1 - h.uv.y) * TH, Y, M) : null;
    }
    cv.addEventListener("pointermove", (e) => {
      if (drag) { const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true; turnT = Math.max(-0.9, Math.min(0.9, drag.t + dx * 0.006)); kick(); return; }
      const k = dayAt(e);
      if (k !== hov) { hov = k; cv.style.cursor = k ? "pointer" : "grab"; printCur(); kick(); }
    });
    cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, t: turnT, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (d && !d.moved) { const k = dayAt(e); if (k) api.onSelect(k); } kick(); });
    cv.addEventListener("pointercancel", () => { drag = null; kick(); });
    cv.addEventListener("pointerleave", () => { if (hov) { hov = null; printCur(); kick(); } });
    const ro = new ResizeObserver(() => { fitCam(); kick(); }); ro.observe(stage);
    fitCam(); layout();

    return {
      three: true,
      show,
      select(k) { sel = k; },
      refresh(dropKey) { printCur(); buildPins(dropKey); kick(); },
      open() { openU = reduced ? 1 : 0; openDir = 1; turn = 0; turnT = 0; fitCam(); kick(); },
      close(cb) { if (reduced) return cb(); openDir = -1; openCb = cb; kick(); },
    };
  }
  window.Tent3D = { mount, drawMonth, MONTHS };
})();
