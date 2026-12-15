/* The pixel-grid paper (from v2/v3) plus new tricks:
   - setShadow(quad): a pixel shadow cast by the 3D ID card, following it as it swings
   - celebrate(text): pixel letters stamped over the page that crumble into falling squares,
     pile up at the bottom and melt
   - wind(v): fast scrolling leaves short streaks
   - halo/intro accept a list of colours (used for "paper colours: my marks" and subject washes)
   Only lit squares are tracked (an active list), so a quiet page costs almost nothing. */
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  let seed = 19; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const KEYS = ["--blue", "--t5", "--marker", "--t1", "--t2", "--t3", "--t4", "--t5"];
  const lc = $("#lines").getContext("2d"), hc = $("#hot").getContext("2d"), ctx = $("#px").getContext("2d"), fxc = $("#fx").getContext("2d");
  const G = { mode: "live", C: 10, str: 0.8, paused: reduced || store.get("ll-grid-paused") === "1", paper: "ink", marks: [6] };
  let W = 0, H = 0, cols = 0, rows = 0, n = 0, born, dur, peak, col, act, list, block, pal = [], lineC = "", hotC = "", shadeC = "", dark = false, raf = 0, last = 0, acc = 0, hue = 0, lx = -1, ly = -1, shadow = null;

  const probe = $("#probe");
  const rgb = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number); };
  const mix = (a, b, t) => `rgb(${a.map((x, i) => Math.round(x * t + b[i] * (1 - t))).join(",")})`;
  function palette() {
    const ink = rgb("--ink"), bg = rgb("--bg"), bl = rgb("--blue");
    dark = bg[0] < 100;
    pal = KEYS.map((k) => `rgb(${rgb(k).join(",")})`);
    lineC = mix(ink, bg, dark ? 0.07 : 0.075);
    hotC = mix(bl, bg, dark ? 0.4 : 0.32);
    shadeC = dark ? "rgb(0,0,0)" : `rgb(${ink.join(",")})`;
    drawLines();
  }
  function drawLines() {
    for (const [c, f] of [[lc, lineC], [hc, hotC]]) {
      c.clearRect(0, 0, W, H); c.fillStyle = f;
      for (let x = 0; x <= cols; x++) c.fillRect(x * G.C, 0, 1, H);
      for (let y = 0; y <= rows; y++) c.fillRect(0, y * G.C, W, 1);
    }
  }
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    for (const c of [lc, hc, ctx, fxc]) { c.canvas.width = Math.round(W * d); c.canvas.height = Math.round(H * d); c.setTransform(d, 0, 0, d, 0, 0); }
    cols = Math.ceil(W / G.C); rows = Math.ceil(H / G.C);
    const N = cols * rows; n = 0;
    born = new Float32Array(N); dur = new Float32Array(N); peak = new Float32Array(N); col = new Uint8Array(N); act = new Uint8Array(N); list = new Int32Array(N); block = new Uint8Array(N);
    drawLines(); calm(); kick();
  }
  /* calm zones: no squares behind text or cards */
  function calm() {
    if (!block) return;
    block.fill(0);
    const C = G.C;
    for (const el of $$("[data-calm]")) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H || !r.width) continue;
      const x0 = Math.max(0, Math.floor(r.left / C)), x1 = Math.min(cols - 1, Math.floor(r.right / C)), y0 = Math.max(0, Math.floor(r.top / C)), y1 = Math.min(rows - 1, Math.floor(r.bottom / C));
      for (let y = y0; y <= y1; y++) block.fill(1, y * cols + x0, y * cols + x1 + 1);
    }
  }
  const env = (u) => (u < 0.16 ? 1 - (1 - u / 0.16) ** 3 : (1 - (u - 0.16) / 0.84) ** 2);
  function light(x, y, pk, c, delay, d, t) {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    const i = y * cols + x;
    if (block[i]) return;
    if (act[i]) { const u = (t - born[i]) / dur[i]; if (u >= 0 && u < 1 && peak[i] * env(u) > pk * 0.7) return; } else { act[i] = 1; list[n++] = i; }
    born[i] = t + delay; dur[i] = d; peak[i] = pk; col[i] = c;
  }
  const picker = (c) => (Array.isArray(c) ? () => c[(rnd() * c.length) | 0] : () => c);
  /** a glow spreading outward from a rectangle's edges (a point is a 0-size rect); c = colour index or list */
  function halo(r, M, c, pk, d, speed) {
    if (!running()) return;
    const C = G.C, t = performance.now(), pc = picker(c);
    const x0 = Math.floor(r.left / C), x1 = Math.floor(r.right / C), y0 = Math.floor(r.top / C), y1 = Math.floor(r.bottom / C);
    for (let y = Math.max(0, y0 - M); y <= Math.min(rows - 1, y1 + M); y++)
      for (let x = Math.max(0, x0 - M); x <= Math.min(cols - 1, x1 + M); x++) {
        const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0, e = Math.hypot(dx, dy);
        if (e > M) continue;
        const f = e / M;
        if (rnd() > 0.9 - f * 0.75) continue;
        light(x, y, pk * (1 - f) ** 1.3, pc(), e * speed + rnd() * 90, d, t);
      }
    kick();
  }
  const top = () => $("#top").getBoundingClientRect().bottom;
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.bottom > top() + 20 && r.top < H - 40 && r.width ? r : null; };
  /** pulse from an element, or from a fallback (a tab) when it is off screen */
  function pulse(el, c, M, fallback) {
    if (!running()) return;
    const v = vis(el);
    if (v) halo(v, M, c, 0.75, 900, 38);
    else if (fallback) halo(fallback.getBoundingClientRect(), 16, c, 0.75, 900, 38);
  }
  function ambientColor() {
    if (G.paper === "marks" && G.marks.length) return G.marks[(rnd() * G.marks.length) | 0];
    const q = rnd();
    return q < 0.8 ? 0 : q < 0.9 ? 2 : 1;
  }
  function spawn(dt) {
    acc += dt;
    const every = G.mode === "calm" ? 70 : G.mode === "live" ? 120 : 220;
    while (acc > every) {
      acc -= every;
      const x = (rnd() * cols) | 0, y = (rnd() * rows) | 0, t = performance.now(), c = ambientColor(), pk = 0.22 + rnd() * 0.22, d = 2400 + rnd() * 1800;
      const sh = [[0, 0]].concat(rnd() < 0.5 ? [[1, 0]] : [], rnd() < 0.35 ? [[0, 1], [1, 1]] : []);
      for (const [a, b] of sh) light(x + a, y + b, pk, c, rnd() * 240, d, t);
    }
  }
  /* the card's shadow: cells whose centre falls inside the projected quad */
  function drawShadow() {
    const q = shadow, C = G.C;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const [x, y] of q) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const x0 = Math.max(0, Math.floor(minX / C)), x1 = Math.min(cols - 1, Math.floor(maxX / C)), y0 = Math.max(0, Math.floor(minY / C)), y1 = Math.min(rows - 1, Math.floor(maxY / C));
    const inside = (px, py) => {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const [ax, ay] = q[k], [bx, by] = q[(k + 1) % 4];
        const cr = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        if (cr !== 0) { const sg = cr > 0 ? 1 : -1; if (s && sg !== s) return false; s = sg; }
      }
      return true;
    };
    ctx.fillStyle = shadeC;
    ctx.globalAlpha = (dark ? 0.32 : 0.085) * (0.6 + 0.4 * G.str);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (block[y * cols + x]) continue;
      if (inside(x * C + C / 2, y * C + C / 2)) ctx.fillRect(x * C + 1, y * C + 1, C - 1, C - 1);
    }
    ctx.globalAlpha = 1;
  }
  function render(t) {
    ctx.clearRect(0, 0, W, H);
    if (shadow && G.mode !== "off") drawShadow();
    const C = G.C, A = G.str * (dark ? 0.85 : 0.62);
    let fs = -1;
    for (let k = n - 1; k >= 0; k--) {
      const i = list[k], u = (t - born[i]) / dur[i];
      if (u >= 1 || block[i]) { act[i] = 0; list[k] = list[--n]; continue; }
      if (u < 0) continue;
      const e = env(u), v = peak[i] * e;
      if (v < 0.01) continue;
      if (col[i] !== fs) { fs = col[i]; ctx.fillStyle = pal[fs]; }
      const s = (C - 1) * (0.3 + 0.7 * e), o = (C - 1 - s) / 2;
      ctx.globalAlpha = Math.min(1, v * A);
      ctx.fillRect((i % cols) * C + 1 + o, ((i / cols) | 0) * C + 1 + o, s, s);
    }
    ctx.globalAlpha = 1;
  }
  const running = () => !G.paused && G.mode !== "off" && !document.hidden;
  function loop(t) {
    raf = 0;
    const dt = Math.min(64, t - (last || t)); last = t;
    if (running()) spawn(dt);
    render(t);
    if (running() || n) raf = requestAnimationFrame(loop); else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }
  document.addEventListener("visibilitychange", kick);

  /* pointer: spotlight on the lines, optional trail, click on bare paper to ripple */
  const hot = $("#hot");
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    hot.style.setProperty("--mx", e.clientX + "px"); hot.style.setProperty("--my", e.clientY + "px");
    if (G.mode === "cursor" && running()) {
      const C = G.C, x = (e.clientX / C) | 0, y = (e.clientY / C) | 0, t = performance.now();
      if (lx < 0) { lx = x; ly = y; }
      const st = Math.max(Math.abs(x - lx), Math.abs(y - ly), 1);
      hue = (hue + 0.015) % 5;
      for (let k = 1; k <= st; k++) {
        const px = Math.round(lx + ((x - lx) * k) / st), py = Math.round(ly + ((y - ly) * k) / st);
        light(px, py, 0.85, 3 + (hue | 0), 0, 700, t);
        if (rnd() < 0.5) light(px + ((rnd() * 3) | 0) - 1, py + ((rnd() * 3) | 0) - 1, 0.45, 3 + (hue | 0), 60, 600, t);
      }
      lx = x; ly = y; kick();
    }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { hot.style.setProperty("--mx", "-999px"); lx = -1; });
  addEventListener("pointerdown", (e) => {
    if (document.querySelector("dialog[open]") || e.target.closest("[data-calm],a,button,input,textarea,summary,canvas,.card,.menu,.idcard")) return;
    halo({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, 14, 0, 0.8, 800, 30);
  });

  /* ---------- fast scroll leaves streaks ---------- */
  function wind(v) {
    if (!running() || Math.abs(v) < 22) return;
    const t = performance.now(), dir = v > 0 ? 1 : -1, k = Math.min(6, Math.abs(v) / 14) | 0;
    for (let s = 0; s < k; s++) {
      const x = (rnd() * cols) | 0, y = (rnd() * rows) | 0, len = 4 + ((rnd() * 4) | 0), c = ambientColor();
      for (let j = 0; j < len; j++) light(x, y + dir * j, 0.5 * (1 - j / len), c, j * 16, 520, t);
    }
    kick();
  }

  /* ---------- celebration: pixel letters → falling squares that pile up and melt ---------- */
  const GL = {
    P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    " ": ["000", "000", "000", "000", "000", "000", "000"],
  };
  let fx = null;
  function celebrate(text, c = 1) {
    if (!running()) return false;
    const chars = [...text.toUpperCase()].filter((ch) => GL[ch]);
    const wCols = chars.reduce((a, ch) => a + GL[ch][0].length + 1, -1);
    let b = Math.max(G.C, Math.floor((W * 0.8) / wCols / G.C) * G.C);
    if (b * wCols > W * 0.94) b = Math.max(5, Math.floor((W * 0.94) / wCols));
    const x0 = Math.round((W - b * wCols) / 2), y0 = Math.round(H * 0.36);
    const ps = [];
    let cx = 0;
    for (const ch of chars) {
      const g = GL[ch];
      for (let r = 0; r < 7; r++) for (let k = 0; k < g[r].length; k++) if (g[r][k] === "1") ps.push({ x: x0 + (cx + k) * b, y: y0 + r * b, vx: 0, vy: 0, col: cx + k, c, land: false });
      cx += g[0].length + 1;
    }
    fx = { ps, b, t0: performance.now(), heights: new Map() };
    requestAnimationFrame(fxLoop);
    return true;
  }
  function fxLoop(t) {
    if (!fx) return;
    const e = t - fx.t0, b = fx.b, g = 2600;
    fxc.clearRect(0, 0, W, H);
    const dt = Math.min(0.033, (t - (fx.lt || t)) / 1000); fx.lt = t;
    let alpha = 1;
    if (e > 3900) alpha = Math.max(0, 1 - (e - 3900) / 700);
    fxc.fillStyle = pal[fx.ps[0]?.c ?? 1];
    for (const p of fx.ps) {
      const appear = p.col * 14;
      if (e < appear) continue;
      const release = 1250 + p.col * 9;
      if (e > release && !p.land) {
        if (!p.go) { p.go = 1; p.vx = (rnd() - 0.5) * 260; p.vy = -rnd() * 420; }
        p.vy += g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        p.x = Math.max(0, Math.min(W - b, p.x));
        const ci = Math.floor(p.x / b), h = fx.heights.get(ci) || 0, floor = H - (h + 1) * b;
        if (p.y >= floor) { p.y = floor; p.land = true; p.x = ci * b; fx.heights.set(ci, h + 1); }
      }
      const grow = Math.min(1, (e - appear) / 140), s = (b - 1) * grow, o = (b - 1 - s) / 2;
      fxc.globalAlpha = alpha * (p.land ? 0.75 : 0.92);
      fxc.fillRect(Math.round(p.x / b) * b + o, Math.round(p.y / b) * b + o, s, s);
    }
    fxc.globalAlpha = 1;
    if (e < 4600) requestAnimationFrame(fxLoop); else { fxc.clearRect(0, 0, W, H); fx = null; }
  }

  /* ---------- intro: a diagonal wash, in the given colours ---------- */
  function intro(colors) {
    if (!running()) return;
    const t = performance.now(), pc = picker(colors && colors.length ? colors : 0);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (rnd() < 0.14) light(x, y, 0.35 + rnd() * 0.2, pc(), (x + y) * 7 + rnd() * 120, 900, t);
    kick();
  }

  const pb = $("#pause");
  function setPause(v) {
    G.paused = v;
    pb.setAttribute("aria-pressed", v);
    const l = v ? "Play background animation" : "Pause background animation";
    pb.setAttribute("aria-label", l); pb.title = l;
    pb.innerHTML = v ? '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2l9 5-9 5z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="2" width="4" height="10" fill="currentColor"/><rect x="8" y="2" width="4" height="10" fill="currentColor"/></svg>';
    store.set("ll-grid-paused", v ? "1" : "0");
    kick();
  }
  pb.addEventListener("click", () => setPause(!G.paused));

  const themeObs = new MutationObserver(palette);
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", palette);
  let rt = 0;
  addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { size(); palette(); }, 120); });
  const bodyObs = new ResizeObserver(() => calm());
  bodyObs.observe(document.body);

  palette(); size(); setPause(G.paused);
  document.fonts?.ready.then(calm);

  window.Grid = {
    G, reduced, rnd, running, kick, calm, halo, pulse, intro, wind, celebrate,
    setShadow(q) { shadow = q; kick(); },
    setMode(v) { G.mode = v; lx = -1; if (v === "off") { n = 0; act.fill(0); ctx.clearRect(0, 0, W, H); } kick(); },
    setSize(v) { G.C = v; size(); },
    setStrength(v) { G.str = v; kick(); },
    setPaper(v) { G.paper = v; },
    setMarks(list) { G.marks = list.length ? list : [6]; },
  };
})();
