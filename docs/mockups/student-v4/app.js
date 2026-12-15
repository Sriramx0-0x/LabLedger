/* The student page: every section of src/app/student/page.tsx, in the v3 look. */
(() => {
  const L = window.LL, Grid = window.Grid, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const root = document.documentElement, reduced = Grid.reduced;
  const S = { sub: 0, checked: store.get("ll-mock-in") === "1", remind: store.get("ll-mock-remind") === "1", hl: null, justIn: false };
  let notes = null;
  try { notes = JSON.parse(store.get("ll-mock-notes") || "null"); } catch (e) { notes = null; }
  if (!Array.isArray(notes)) notes = L.defaultNotes.slice();
  notes = notes.filter((n) => n && typeof n.text === "string" && /^\d{4}-\d{2}-\d{2}$/.test(n.date)).map((n) => ({ id: String(n.id), date: n.date, text: n.text.slice(0, 200) }));
  const saveNotes = () => store.set("ll-mock-notes", JSON.stringify(notes));

  let tt = 0;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3600); }

  const IC = {
    up: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M4.5 9.5 10 4l5.5 5.5" fill="none" stroke="var(--green)" stroke-width="2.4"/></svg>',
    down: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4.5 10.5 10 16l5.5-5.5" fill="none" stroke="var(--red)" stroke-width="2.4"/></svg>',
    level: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12" stroke="currentColor" stroke-width="2.4"/></svg>',
    live: '<svg class="pulse" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 2.5h5M8.5 2.5v5L3.8 15.6A1.3 1.3 0 0 0 5 17.5h10a1.3 1.3 0 0 0 1.2-1.9L11.5 7.5v-5" fill="color-mix(in srgb,var(--blue) 22%,transparent)" stroke="var(--blue)" stroke-width="1.6"/></svg>',
    lab: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="13" rx="2" fill="none" stroke="var(--blue)" stroke-width="1.6"/><path d="M3 8h14M7 2.5v3M13 2.5v3M7.5 12.5l2 2 3.5-4" fill="none" stroke="var(--blue)" stroke-width="1.6"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg>',
    bellOff: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="1.8"/></svg>',
  };

  /* ---------------- what the page shows (same derivations as the server page) ---------------- */
  function view() {
    const s = L.subjects[S.sub], max = s.maxMark, ent = L.entriesFor(s, S.checked);
    const summary = L.summarise(ent.filter((e) => !e.live || e.present), max), cls = L.classAvgFor(s);
    const best = summary.scores.reduce((b, x) => (x.score != null && (!b || x.score > b.score) ? { labNumber: x.labNumber, score: x.score } : b), null);
    const comps = L.FIELDS.map((f) => { const v = ent.map((e) => e[f]).filter((x) => x != null); return { f, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }; });
    const shown = cls.map((c) => c.avg).filter((x) => x != null), classMean = shown.length ? shown.reduce((a, b) => a + b, 0) / shown.length : null;
    return { s, max, ent, summary, cls, best, comps, classMean, live: ent.find((e) => e.live)?.labNumber ?? null };
  }
  const cardData = (v) => ({ ...L.student, college: L.college, subject: v.s.name, summary: v.summary, maxMark: v.max, best: v.best });
  const tierVar = (x, max) => `var(${L.TIERV[L.tier(x, max)]})`;

  /* ---------------- hero ---------------- */
  function renderHero(v) {
    const st = L.student;
    $("#first").textContent = st.name.trim().split(/\s+/)[0];
    $("#meta").textContent = `${st.programme} ${st.section} · Batch ${st.batch} · ${st.year}`;
    $("#subs").innerHTML = L.subjects.map((s, i) => `<button type="button" data-i="${i}"${i === S.sub ? ' aria-current="page"' : ""}>${esc(s.name)}</button>`).join("");
    const t = L.today;
    $("#calMon").textContent = t.toLocaleDateString("en-IN", { month: "short" });
    $("#calDay").textContent = t.getDate();
    const up = notes.filter((n) => n.date >= L.key(t)).length;
    $("#calSub").textContent = up ? `${up} upcoming note${up > 1 ? "s" : ""}` : "labs and notes";
    $("#scanSub").textContent = S.checked ? "checked in to Lab 9" : "sign in to today's lab";
    $("#remBtn").setAttribute("aria-pressed", S.remind);
    $("#remIc").className = "ic" + (S.remind ? " on" : "");
    $("#remIc").innerHTML = S.remind ? IC.bell : IC.bellOff;
    $("#remSub").textContent = S.remind ? "on" : "off";
  }
  function renderGlance(v) {
    const { summary: s, max, classMean } = v, diff = s.average != null && classMean != null ? s.average - classMean : null;
    const marked = s.scores.filter((x) => x.score != null).length;
    const items = [
      { k: "your average", v: `${L.fmt(s.average)} <small>/ ${max}</small>`, c: tierVar(s.average, max), n: marked ? `across ${marked} marked labs` : "no marks yet" },
      { k: "vs your class", v: diff == null ? "–" : Math.abs(diff) <= 0.15 ? "level" : Math.abs(diff).toFixed(1), i: diff == null ? "" : diff > 0.15 ? IC.up : diff < -0.15 ? IC.down : IC.level,
        n: diff == null ? "shows up once a few labs are marked" : Math.abs(diff) <= 0.15 ? `right on the class average (${L.fmt(classMean)})` : `${diff > 0 ? "above" : "below"} the class average of ${L.fmt(classMean)}` },
      { k: "attendance", v: `${s.attendance.pct}%`, c: s.attendance.pct < 75 ? "var(--red)" : "var(--t5)", n: `${s.attendance.attended} of ${s.attendance.held} labs${s.attendance.pct < 75 && s.attendance.held ? ", below 75%" : ""}` },
    ];
    if (v.live != null) items.push({ k: "right now", v: `Lab ${v.live}`, i: IC.live, n: S.checked ? "you're checked in. Photograph your sheets after the lab" : "is on: scan the QR in class to check in" });
    else { const u = L.nextLab(); items.push(u ? { k: "next lab", v: `Lab ${u.labNumber}`, i: IC.lab, n: `${u.when}, ${esc(u.subject)}` } : { k: "next lab", v: "–", n: "no more labs planned" }); }
    $("#glance").innerHTML = items.map((it) => `<li class="card" data-calm><p class="k">${it.k}</p><p class="v"${it.c ? ` style="color:${it.c}"` : ""}>${it.i || ""}${it.v}</p><p class="n">${it.n}</p></li>`).join("");
  }

  /* ---------------- attendance stamps + components ---------------- */
  function renderStrip(v) {
    const { s, ent, summary } = v, a = summary.attendance;
    $("#attPct").textContent = `${a.pct}%`;
    $("#attPct").style.color = a.pct < 75 ? "var(--red)" : "var(--t5)";
    $("#attWarn").hidden = !(a.pct < 75 && a.held);
    let h = "";
    for (let n = 1; n <= s.labCount; n++) {
      const e = ent.find((x) => x.labNumber === n), st = e ? (e.live ? "live" : e.present ? "in" : "out") : "future";
      const what = { in: "attended", out: "missed", future: "not held yet", live: e && e.present ? "happening now, you're checked in" : "happening now" }[st];
      h += `<li class="stamp ${st}${st === "live" && e.present ? " here" : ""}" data-lab="${n}" style="animation-delay:${0.3 + n * 0.035}s" title="Lab ${n}: ${what}">${n}<span class="sr">: ${what}</span></li>`;
    }
    $("#strip").innerHTML = h;
  }
  function renderComps(v) {
    $("#comps").innerHTML = v.comps.map((c) => `<div class="row"><span>${L.LABELS[c.f].long}</span><span class="track" role="img" aria-label="${L.LABELS[c.f].long}: ${L.fmt(c.avg)} out of ${v.max}"><i data-w="${c.avg == null ? 0 : (c.avg / v.max) * 100}" style="background:${tierVar(c.avg, v.max)}"></i></span><b>${L.fmt(c.avg)}</b></div>`).join("");
    requestAnimationFrame(() => $$("#comps .track i").forEach((i) => (i.style.width = i.dataset.w + "%")));
  }

  /* ---------------- chart: you vs class average (as progress-chart.tsx) ---------------- */
  const fig = $("#fig"), svg = $("#chart"), tip = $("#tip");
  let geo = null, lastV = null;
  function mono(p) {
    const n = p.length; if (n < 2) return n ? `M${p[0]}` : "";
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    let d = `M${p[0]}`;
    for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += `C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1]}`; }
    return d;
  }
  function points(v) {
    return v.cls.map((c) => { const e = v.ent.find((x) => x.labNumber === c.labNumber); return { lab: c.labNumber, you: e && e.present ? L.labScore(e) : null, cls: c.avg, present: !!(e && e.present), live: c.live }; });
  }
  function drawChart(v, animate) {
    lastV = v;
    const W = fig.clientWidth, H = fig.clientHeight; if (!W) return;
    const d = points(v), n = d.length, max = v.max, L0 = 30, R = 14, T = 12, B = 46, x = (i) => L0 + (n > 1 ? (i * (W - L0 - R)) / (n - 1) : (W - L0 - R) / 2), y = (val) => T + (1 - val / max) * (H - T - B), short = W < 520;
    let g = '<defs><linearGradient id="yf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--blue)" stop-opacity=".22"/><stop offset="1" stop-color="var(--blue)" stop-opacity=".02"/></linearGradient></defs>';
    [[0, 0.4, 1], [0.4, 0.55, 2], [0.55, 0.72, 3], [0.72, 0.9, 4], [0.9, 1, 5]].forEach(([a, b, k]) => (g += `<rect x="${L0}" y="${y(b * max)}" width="${W - L0 - R}" height="${y(a * max) - y(b * max)}" fill="var(--t${k})" opacity=".08"/>`));
    for (let val = 0; val <= max; val++) g += `<line x1="${L0}" x2="${W - R}" y1="${y(val)}" y2="${y(val)}" stroke="var(--rule)" stroke-dasharray="2 6"/><text x="${L0 - 8}" y="${y(val) + 4}" text-anchor="end">${val}</text>`;
    g += `<line x1="${L0}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--ink3)" opacity=".5"/>`;
    d.forEach((p, i) => {
      g += `<text x="${x(i)}" y="${H - B + 20}" text-anchor="middle">${short ? "L" : "Lab "}${p.lab}</text>`;
      if (p.live && !p.present) g += `<text class="lv" x="${x(i)}" y="${H - B + 37}" text-anchor="middle">live</text>`;
      else if (!p.present) g += `<text class="ab" x="${x(i)}" y="${H - B + 37}" text-anchor="middle">${short ? "abs" : "absent"}</text><rect x="${x(i) - 5}" y="${y(0) - 5}" width="10" height="10" fill="var(--sheet)" stroke="var(--red)" stroke-width="2"/>`;
      else if (p.you == null) g += `<text class="lv" x="${x(i)}" y="${H - B + 37}" text-anchor="middle">pending</text>`;
    });
    const cp = d.map((p, i) => (p.cls == null ? null : [x(i), y(p.cls)])).filter(Boolean), sp = d.map((p, i) => (p.you == null ? null : [x(i), y(p.you)])).filter(Boolean);
    g += `<path d="${mono(cp)}" fill="none" stroke="var(--ink3)" stroke-width="1.75" stroke-dasharray="5 5"/>`;
    const line = mono(sp);
    if (sp.length > 1) g += `<path class="${animate ? "fade" : ""}" d="${line}L${sp[sp.length - 1][0]},${y(0)}L${sp[0][0]},${y(0)}Z" fill="url(#yf)"/>`;
    g += `<path class="${animate ? "draw" : ""}" pathLength="1" d="${line}" fill="none" stroke="var(--blue)" stroke-width="2.75" stroke-linecap="round"/>`;
    d.forEach((p, i) => { if (p.you != null) g += `<circle class="${animate ? "fade" : ""}" cx="${x(i)}" cy="${y(p.you)}" r="5.5" fill="${tierVar(p.you, max)}" stroke="var(--sheet)" stroke-width="2"/>`; });
    g += `<line id="guide" x1="0" x2="0" y1="${T}" y2="${y(0)}" stroke="var(--ink3)" stroke-dasharray="3 4" opacity="0"/>`;
    svg.innerHTML = g;
    geo = { x, L0, R, W, n, d };
    svg.setAttribute("aria-label", "Line chart of your score in each lab compared with the class average. " + d.map((p) => `Lab ${p.lab}: you ${p.present ? (p.you == null ? "pending" : L.fmt(p.you)) : p.live ? "not checked in" : "absent"}, class ${L.fmt(p.cls)}`).join("; ") + ".");
    const diff = v.summary.average != null && v.classMean != null ? v.summary.average - v.classMean : null;
    $("#chSubj").textContent = v.s.name;
    $("#chips").innerHTML = `<div class="k2"><dt><i class="sw" style="border-color:${tierVar(v.summary.average, max)}"></i>your average</dt><dd>${L.fmt(v.summary.average)} <small>/ ${max}</small></dd></div><div class="k2"><dt><i class="sw d"></i>class average</dt><dd>${L.fmt(v.classMean)} <small>/ ${max}</small></dd></div>` +
      (diff == null ? "" : `<div class="k2 diff ${diff > 0.15 ? "up" : diff < -0.15 ? "dn" : ""}">${Math.abs(diff) <= 0.15 ? "right on the class average" : `${diff > 0 ? "&uarr;" : "&darr;"} ${Math.abs(diff).toFixed(1)} ${diff > 0 ? "above" : "below"} the class`}</div>`);
    if (S.hl != null) guide(S.hl);
  }
  function guide(lab) {
    const gl = $("#guide"); if (!gl || !geo) return;
    const i = geo.d.findIndex((p) => p.lab === lab);
    if (i < 0) { gl.setAttribute("opacity", 0); return; }
    gl.setAttribute("x1", geo.x(i)); gl.setAttribute("x2", geo.x(i)); gl.setAttribute("opacity", 1);
  }
  fig.addEventListener("pointermove", (e) => {
    if (!geo) return;
    const r = fig.getBoundingClientRect(), px = e.clientX - r.left, step = geo.n > 1 ? (geo.W - geo.L0 - geo.R) / (geo.n - 1) : 1;
    const i = Math.max(0, Math.min(geo.n - 1, Math.round((px - geo.L0) / step))), p = geo.d[i], gx = geo.x(i), max = lastV.max;
    setHL(p.lab);
    const df = p.you != null && p.cls != null ? p.you - p.cls : null;
    tip.innerHTML = `<b>Lab ${p.lab}</b>` +
      (p.live && !p.present ? '<p style="color:var(--blue)">Happening now</p>' : !p.present ? '<p style="color:var(--red);font-weight:600">You were absent</p>' : `<p><span>You</span><strong style="color:${tierVar(p.you, max)}">${p.you == null ? "pending" : `${L.fmt(p.you)} / ${max}`}</strong></p>`) +
      `<p><span>Class average</span><span>${L.fmt(p.cls)}</span></p>` +
      (df == null ? "" : `<p style="color:${df >= 0 ? "var(--green)" : "var(--red)"};font-size:.875rem">${Math.abs(df) < 0.05 ? "level with the class" : `${df > 0 ? "+" : "−"}${Math.abs(df).toFixed(1)} ${df > 0 ? "above" : "below"} class`}</p>`);
    tip.classList.add("on");
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(r.width - tw, gx + 14 > r.width - tw ? gx - tw - 14 : gx + 14)) + "px"; tip.style.top = "8px";
  });
  fig.addEventListener("pointerleave", () => { tip.classList.remove("on"); setHL(null); });
  const chartRO = new ResizeObserver(() => lastV && drawChart(lastV, false));
  chartRO.observe(fig);

  /* ---------------- lab by lab ---------------- */
  function renderTable(v) {
    $("#outOf").textContent = `every mark, out of ${v.max}`;
    let h = `<thead><tr><th scope="col">Lab</th><th scope="col">Status</th>${L.FIELDS.map((f) => `<th scope="col" title="${L.LABELS[f].long}">${L.LABELS[f].short}</th>`).join("")}<th scope="col">Score</th></tr></thead><tbody>`;
    if (!v.ent.length) h += `<tr><td colspan="7" style="text-align:center;padding:40px">No labs yet. Scan the QR in your first lab.</td></tr>`;
    for (const e of v.ent) {
      const sc = e.present ? L.labScore(e) : null, st = e.live ? (e.present ? "in progress" : "live now") : e.present ? "present" : "absent";
      h += `<tr data-lab="${e.labNumber}"><td>Lab ${e.labNumber}</td><td><span class="st ${e.live ? "live" : e.present ? "present" : "absent"}">${st}</span></td>${L.FIELDS.map((f) => `<td>${e.present ? L.fmt(e[f]) : "–"}</td>`).join("")}<td><span class="sc" style="background:color-mix(in srgb,${tierVar(sc, v.max)} 35%,transparent)">${L.fmt(sc)}</span></td></tr>`;
    }
    $("#lt").innerHTML = h + "</tbody>";
  }

  /* ---------------- linked highlight: one lab lights up in the stamps, chart and table ---------------- */
  function setHL(n) {
    if (S.hl === n) return;
    S.hl = n;
    $$(".stamp").forEach((s) => s.classList.toggle("hl", +s.dataset.lab === n));
    $$("#lt tr[data-lab]").forEach((r) => r.classList.toggle("hl", +r.dataset.lab === n));
    if (n == null) $("#guide")?.setAttribute("opacity", 0); else guide(n);
  }
  $("#strip").addEventListener("pointerover", (e) => { const s = e.target.closest(".stamp"); if (s) setHL(+s.dataset.lab); });
  $("#strip").addEventListener("pointerleave", () => setHL(null));
  $("#lt").addEventListener("pointerover", (e) => { const r = e.target.closest("tr[data-lab]"); if (r) setHL(+r.dataset.lab); });
  $("#lt").addEventListener("pointerleave", () => setHL(null));

  /* ---------------- the ID card ---------------- */
  let card = null, lastQ = null;
  function shadow(q) {
    if (!q) { if (lastQ) { lastQ = null; Grid.setShadow(null); } return; }
    if (lastQ && q.every((p, i) => Math.abs(p[0] - lastQ[i][0]) < 0.6 && Math.abs(p[1] - lastQ[i][1]) < 0.6)) return;
    lastQ = q; Grid.setShadow(q);
  }
  function describeCard(v, back) {
    const s = v.summary;
    $("#cardText").textContent = back
      ? `Back of your ID card, lab report for ${v.s.name}: average ${L.fmt(s.average)} out of ${v.max}, attendance ${s.attendance.pct}%, ${s.attendance.attended} of ${s.attendance.held} labs done${v.best ? `, best lab ${v.best.labNumber}` : ""}.${s.hazard ? " Marked: needs work." : ""}${s.star ? " All fives." : ""}`
      : `Front of your ID card: ${L.student.name}, ${L.student.programme} ${L.student.section}, batch ${L.student.batch}, ${L.college.name}.`;
  }
  function onFlip(back) { $("#flipLbl").textContent = back ? "Tap to see the front" : "Tap or swipe the card to see your marks"; describeCard(view(), back); }
  function mountCard(flat) {
    const st = $("#cardStage"); st.innerHTML = ""; st.classList.remove("flat"); Grid.setShadow(null); lastQ = null;
    card = window.Card3D.mount(st, cardData(view()), { shadow, onFlip, flat, still: reduced });
    onFlip(false);
  }
  $("#flipBtn").addEventListener("click", () => card && card.flip());

  /* ---------------- render everything ---------------- */
  function renderAll(animate) {
    const v = view();
    renderHero(v); renderGlance(v); renderStrip(v); renderComps(v); drawChart(v, animate && !reduced); renderTable(v);
    if (card) card.update(cardData(v));
    describeCard(v, card ? card.isBack() : false);
    Grid.setMarks(v.summary.scores.filter((x) => x.score != null).map((x) => L.TIERI[L.tier(x.score, v.max)]));
    requestAnimationFrame(Grid.calm);
  }

  $("#subs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]"); if (!b || +b.dataset.i === S.sub) return;
    S.sub = +b.dataset.i; renderAll(true);
    const v = view(), cols = v.summary.scores.filter((x) => x.score != null).map((x) => L.TIERI[L.tier(x.score, v.max)]);
    Grid.halo($("#subs").getBoundingClientRect(), 34, cols.length ? cols : 0, 0.7, 1100, 30);
    $("#subs button[aria-current]")?.focus();
  });

  /* ---------------- scan lab QR (camera is off in the mockup) ---------------- */
  const scanDlg = $("#scanDlg"), scanBody = $("#scanBody");
  const CHECK = [[1, 4], [2, 5], [3, 6], [4, 5], [5, 4], [6, 3], [7, 2], [1, 5], [2, 6], [3, 7], [4, 6], [5, 5], [6, 4], [7, 3]];
  function scanSuccess(already) {
    const t = new Date().toTimeString().slice(0, 5);
    scanBody.innerHTML = `<div class="ok"><svg viewBox="0 0 9 9" aria-hidden="true">${CHECK.map(([x, y], i) => `<rect x="${x}" y="${y}" width=".9" height=".9" fill="var(--t5)" style="animation:pop .4s var(--ease) ${i * 0.04}s both;transform-box:fill-box;transform-origin:center"/>`).join("")}</svg>
      <h3>${already ? "You're already checked in" : "You're checked in"}</h3><p>Lab 9, Data Structures Lab${already ? "" : `, ${t}`}</p></div>
      <div class="next"><b>Next:</b> after the lab, photograph your record and test sheet here. The marks are read for you, and your teacher checks them before they count.</div>
      <button class="btn" type="button" data-close>Done</button>`;
  }
  function scanStart() {
    if (S.checked) scanSuccess(true);
    else scanBody.innerHTML = `<div class="finder" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b><p>Camera preview is off in this mockup</p></div>
      <p class="hint">Point your camera at the QR on the lab screen. It changes every minute, so it only works in class.</p>
      <button class="btn" type="button" id="simScan">Simulate a successful scan</button><button class="btn ghost" type="button" data-close>Cancel</button>`;
    scanDlg.showModal();
  }
  $("#scanBtn").addEventListener("click", scanStart);
  scanDlg.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]") || e.target === scanDlg) return scanDlg.close();
    if (e.target.closest("#simScan")) { S.checked = true; S.justIn = true; store.set("ll-mock-in", "1"); scanSuccess(false); renderAll(false); scanBody.querySelector("[data-close]").focus(); }
  });
  scanDlg.addEventListener("close", () => {
    if (!S.justIn) return;
    S.justIn = false;
    setTimeout(() => { if (!Grid.celebrate("PRESENT", 1)) toast("Checked in to Lab 9."); else toast("Checked in to Lab 9."); Grid.pulse($("#strip"), 1, 10, $(".tabs a")); }, 150);
  });
  // while a lab is open and you haven't checked in, the paper nudges you toward the button
  setInterval(() => { if (!S.checked && !document.querySelector("dialog[open]")) Grid.pulse($("#scanBtn"), 2, 7); }, 7000);

  /* ---------------- lab reminders (notifications are blocked inside the mockup frame) ---------------- */
  $("#remBtn").addEventListener("click", () => {
    S.remind = !S.remind; store.set("ll-mock-remind", S.remind ? "1" : "0"); renderHero(view());
    toast(S.remind ? "Reminders on. You'd get a notification when your lab opens, and an hour before your next one." : "Reminders off.");
    if (S.remind) Grid.pulse($("#remBtn"), 0, 8);
  });

  /* ---------------- account menu ---------------- */
  const menu = $("#menu"), av = $("#avBtn");
  $("#mName").textContent = L.student.name; $("#mUsn").textContent = L.student.usn;
  const setMenu = (o) => { menu.hidden = !o; av.setAttribute("aria-expanded", o); if (o) $("#signOut").focus(); };
  av.addEventListener("click", (e) => { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest("#menu")) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setMenu(false); av.focus(); } });
  $("#signOut").addEventListener("click", () => { setMenu(false); toast("Sign-out is switched off in this mockup."); });

  /* ---------------- desk calendar ---------------- */
  const calDlg = $("#calDlg");
  let tent = null, cy = 0, cm = 0, csel = null;
  function byDay() {
    const cal = L.calendar(S.checked), m = new Map(), push = (k, it) => (m.get(k) || m.set(k, []).get(k)).push(it);
    for (const l of cal.labs) push(l.date, { kind: "lab", ...l });
    for (const p of cal.planned) push(p.date, { kind: "planned", ...p });
    return m;
  }
  const noteDays = () => new Set(notes.map((n) => n.date));
  const monthLbl = () => ($("#mLbl").textContent = `${window.Tent3D.MONTHS[cm]} ${cy}`);
  function srDays() {
    const dim = new Date(cy, cm + 1, 0).getDate(), bd = byDay(), nd = notes;
    let h = "";
    for (let d = 1; d <= dim; d++) {
      const k = L.key(new Date(cy, cm, d)), labs = (bd.get(k) || []).length, nn = nd.filter((x) => x.date === k).length;
      h += `<button type="button" data-k="${k}" aria-label="${d} ${window.Tent3D.MONTHS[cm]}${labs ? `, ${labs} lab${labs > 1 ? "s" : ""}` : ""}${nn ? `, ${nn} note${nn > 1 ? "s" : ""}` : ""}">${d}</button>`;
    }
    $("#srDays").innerHTML = h;
  }
  $("#srDays").addEventListener("click", (e) => { const b = e.target.closest("button[data-k]"); if (b) selectDay(b.dataset.k); });
  function selectDay(k) { csel = k; tent.select(k); tent.refresh(); renderDay(k); }
  function renderDay(k) {
    const d = L.parse(k), items = byDay().get(k) || [], dn = notes.filter((n) => n.date === k);
    const labs = items.map((it) => {
      if (it.kind === "planned") return `<li><b>${esc(it.subject)}, Lab ${it.labNumber}</b><span>Planned, ${it.start} to ${it.end}, ${esc(it.room)}</span></li>`;
      const st = it.state === "live" ? (S.checked ? "Happening now, you're checked in" : "Happening now: scan the QR in class") : it.state === "absent" ? "You were absent" : `Present, scored ${L.fmt(it.score)} out of ${it.maxMark}`;
      return `<li><b>${esc(it.subject)}, Lab ${it.labNumber}</b><span>${st}</span></li>`;
    }).join("");
    $("#dayPanel").innerHTML = `<h3>${d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</h3><p class="sub">${k === L.key(L.today) ? "Today" : d < L.today ? "Past" : "Coming up"}</p>
      <ul class="dl">${labs || '<li><span>No labs on this day.</span></li>'}</ul>
      <ul class="dl">${dn.map((n) => `<li class="note"><span class="pinn" aria-hidden="true"></span><p>${esc(n.text)}</p><button type="button" data-del="${esc(n.id)}" aria-label="Remove note">Remove</button></li>`).join("")}</ul>
      <form class="addn" id="addn" novalidate><label for="nt">Pin a note to this day</label><textarea id="nt" maxlength="200" placeholder="Bring the record book, revise for the viva..."></textarea>
      <div class="row2"><small id="ncount">0 / 200</small><button class="btn" type="submit">Pin note</button></div></form>`;
  }
  $("#dayPanel").addEventListener("input", (e) => { if (e.target.id === "nt") { const c = $("#ncount"); c.textContent = `${e.target.value.length} / 200`; c.classList.remove("err"); } });
  $("#dayPanel").addEventListener("submit", (e) => {
    e.preventDefault();
    const ta = $("#nt"), text = ta.value.trim(), c = $("#ncount");
    if (!text) { c.textContent = "Write something first."; c.classList.add("err"); ta.focus(); return; }
    if (text.length > 200) { c.textContent = "Keep it under 200 characters."; c.classList.add("err"); return; }
    notes.push({ id: "n" + Date.now(), date: csel, text });
    saveNotes(); tent.refresh(csel); renderDay(csel); srDays(); renderHero(view());
    toast(`Note pinned to ${L.parse(csel).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}.`);
  });
  $("#dayPanel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]"); if (!b) return;
    notes = notes.filter((n) => n.id !== b.dataset.del); saveNotes(); tent.refresh(); renderDay(csel); srDays(); renderHero(view());
  });
  function openCal() {
    calDlg.showModal();
    if (!tent) tent = window.Tent3D.mount($("#tentStage"), { byDay, notes: noteDays, today: L.key(L.today), onSelect: selectDay });
    cy = L.today.getFullYear(); cm = L.today.getMonth(); csel = L.key(L.today);
    tent.select(csel); tent.show(cy, cm, 0); tent.open(); renderDay(csel); srDays(); monthLbl();
  }
  function go(k) { const d = new Date(cy, cm + k, 1); cy = d.getFullYear(); cm = d.getMonth(); tent.show(cy, cm, k); monthLbl(); srDays(); }
  function closeCal() {
    let done = false; const fin = () => { if (!done) { done = true; calDlg.close(); } };
    if (tent) { tent.close(fin); setTimeout(fin, 1200); } else fin();
  }
  $("#calBtn").addEventListener("click", openCal);
  $("#mPrev").addEventListener("click", () => go(-1));
  $("#mNext").addEventListener("click", () => go(1));
  $("#mToday").addEventListener("click", () => { const t = L.today, k = (t.getFullYear() - cy) * 12 + (t.getMonth() - cm); if (k) go(k); selectDay(L.key(t)); });
  $("#calClose").addEventListener("click", closeCal);
  calDlg.addEventListener("cancel", (e) => { e.preventDefault(); closeCal(); });

  /* ---------------- larger text ---------------- */
  const bt = $("#bigText");
  function setBig(v) { root.classList.toggle("large", v); bt.setAttribute("aria-pressed", v); store.set("ll-large", v ? "1" : "0"); requestAnimationFrame(Grid.calm); }
  bt.addEventListener("click", () => setBig(!root.classList.contains("large")));
  setBig(store.get("ll-large") === "1");

  /* ---------------- top bar: condenses, hides on request, pixel progress, scroll streaks ---------------- */
  const top = $("#top");
  let ticking = false, lastY = scrollY, bar = "shrink";
  function onScroll() {
    ticking = false;
    const y = scrollY, max = root.scrollHeight - innerHeight;
    top.style.setProperty("--p", Math.min(1, y / 120).toFixed(3));
    top.style.setProperty("--sp", max > 0 ? (y / max).toFixed(4) : 0);
    if (bar === "hide") { if (y > lastY + 6 && y > 300) top.classList.add("gone"); else if (y < lastY - 6 || y < 300) top.classList.remove("gone"); }
    Grid.wind(y - lastY);
    lastY = y; Grid.calm();
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  const tabs = $$(".tabs a"), spy = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) tabs.forEach((a) => (a.getAttribute("href") === "#" + e.target.id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); }, { rootMargin: "-40% 0px -55% 0px" });
  ["#you", "#progress", "#labs"].forEach((s) => spy.observe($(s)));

  /* ---------------- mockup controls ---------------- */
  const pick = (g, fn) => $(g).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; $(g).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); fn(b.dataset.v); });
  pick("#modes", (v) => Grid.setMode(v));
  pick("#paper", (v) => { Grid.setPaper(v); if (v === "marks") { const vv = view(); Grid.intro(vv.summary.scores.filter((x) => x.score != null).map((x) => L.TIERI[L.tier(x.score, vv.max)])); } });
  pick("#sizes", (v) => Grid.setSize(+v));
  pick("#bars", (v) => { bar = v; top.classList.remove("gone"); });
  pick("#themes", (v) => { if (v) root.dataset.theme = v; else delete root.dataset.theme; });
  pick("#three", (v) => mountCard(v === "flat"));
  $("#str").addEventListener("input", (e) => Grid.setStrength(e.target.value / 100));
  $("#replay").addEventListener("click", () => { if (!Grid.celebrate("PRESENT", 1)) toast("Turn the background animation on to see it."); });
  $("#resetIn").addEventListener("click", () => { S.checked = false; store.set("ll-mock-in", "0"); renderAll(false); toast("Check-in reset. Lab 9 is waiting for a scan again."); });
  $("#dock").addEventListener("toggle", () => requestAnimationFrame(Grid.calm));

  /* ---------------- boot ---------------- */
  renderAll(true);
  mountCard(false);
  onScroll();
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    const v = view();
    card && card.update(cardData(v));
    Grid.calm();
    Grid.intro(v.summary.scores.filter((x) => x.score != null).map((x) => L.TIERI[L.tier(x.score, v.max)]));
    if (!S.checked) setTimeout(() => Grid.pulse($("#scanBtn"), 2, 7), 1400);
  });
})();
