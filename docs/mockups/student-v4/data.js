/* Sample student data + the same mark rules as src/lib/marks.ts and src/lib/calendar.ts.
   Everything here is made up for the mockup. */
(() => {
  const pad = (n) => String(n).padStart(2, "0");
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const isoW = (d) => ((d.getDay() + 6) % 7) + 1; // Monday = 1
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tw = isoW(today);
  const osW = tw === 4 ? 5 : 4;

  const FIELDS = ["recordMark", "testMark", "portalMark1", "portalMark2"];
  const LABELS = {
    recordMark: { short: "Rec", long: "Record" },
    testMark: { short: "Test", long: "Test paper" },
    portalMark1: { short: "Obs", long: "Observation" },
    portalMark2: { short: "Viva", long: "Viva" },
  };

  const student = { name: "Ananya Iyer", usn: "1LL22CS014", programme: "CSE", section: "A", batch: 2, year: "2nd year" };
  const college = { name: "Sample Institute of Technology", place: "Sample City" };

  const subjects = [
    {
      code: "CS301", short: "DS", name: "Data Structures Lab", maxMark: 5, labCount: 12, weekday: tw, start: "09:30", end: "12:30", room: "CS Lab 2",
      comps: [[4, 4, 5, 4], [4, 3, 4, 4], [5, 4, 4, 5], [3, 3, 4, 3], null, [4, 5, 4, 4], [5, 4, 5, 5], [4, 4, 4, 5]],
      cls: [3.6, 3.4, 3.9, 3.1, 3.5, 3.7, 3.8, 3.6],
      live: 9,
    },
    {
      code: "CS302", short: "OS", name: "Operating Systems Lab", maxMark: 5, labCount: 10, weekday: osW, start: "14:00", end: "17:00", room: "CS Lab 4",
      comps: [[3, 3, 4, 3], [3, 3, 3, 3], [3, 2, 3, 3], [2, 2, 2, 2], [2, 2, 2, 2], [3, 3, 3, 2]],
      cls: [3.3, 3.2, 3.0, 3.1, 3.2, 3.0],
      live: null,
    },
  ];
  // lab dates: weekly, by lab number
  {
    const ds = subjects[0];
    ds.dates = ds.comps.map((_, i) => key(addDays(today, -(ds.comps.length - i) * 7)));
    ds.liveDate = key(today);
    const os = subjects[1];
    const back = (tw - osW + 7) % 7 || 7;
    const last = addDays(today, -back);
    os.dates = os.comps.map((_, i) => key(addDays(last, -(os.comps.length - 1 - i) * 7)));
  }

  /** A lab score = mean of its 4 components, each out of maxMark. */
  const labScore = (e) => {
    const v = FIELDS.map((f) => e[f]).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const tier = (score, max) => {
    if (score == null) return "none";
    const r = score / max;
    if (r <= 0.4) return "poor";
    if (r <= 0.55) return "low";
    if (r <= 0.72) return "avg";
    if (r < 0.9) return "good";
    return "great";
  };
  const TIERV = { poor: "--t1", low: "--t2", avg: "--t3", good: "--t4", great: "--t5", none: "--rule" };
  const TIERI = { poor: 3, low: 4, avg: 5, good: 6, great: 7, none: 0 }; // grid palette index
  const fmt = (n, d = 1) => (n == null ? "–" : n.toFixed(d).replace(/\.0$/, ""));

  /** This student's entries for a subject (the live lab is present only once they check in). */
  function entriesFor(s, checkedIn) {
    const rows = s.comps.map((c, i) => ({
      labNumber: i + 1, live: false, present: !!c, date: s.dates[i],
      recordMark: c ? c[0] : null, testMark: c ? c[1] : null, portalMark1: c ? c[2] : null, portalMark2: c ? c[3] : null,
    }));
    if (s.live) rows.push({ labNumber: s.live, live: true, present: !!checkedIn, date: s.liveDate, recordMark: null, testMark: null, portalMark1: null, portalMark2: null });
    return rows;
  }
  /** Class average per lab: withheld while the lab is still open (as the real page). */
  function classAvgFor(s) {
    const rows = s.cls.map((avg, i) => ({ labNumber: i + 1, live: false, avg }));
    if (s.live) rows.push({ labNumber: s.live, live: true, avg: null });
    return rows;
  }
  /** Same as summarise() in src/lib/marks.ts. */
  function summarise(entries, max) {
    const sorted = [...entries].sort((a, b) => a.labNumber - b.labNumber);
    const scores = sorted.map((e) => ({ labNumber: e.labNumber, score: e.present ? labScore(e) : null, present: e.present }));
    const scored = scores.filter((s) => s.score != null);
    const average = scored.length ? scored.reduce((a, s) => a + s.score, 0) / scored.length : null;
    const held = sorted.length, attended = sorted.filter((e) => e.present).length;
    const th = (2 / 5) * max, last3 = scored.slice(-3);
    const hazard = scored.length >= 3 && (last3.filter((s) => s.score <= th).length >= 2 || (average != null && average <= th));
    const att = sorted.filter((e) => e.present);
    const star = att.length >= 2 && att.every((e) => FIELDS.every((f) => e[f] === max)) && attended === held;
    let trend = null;
    if (scored.length >= 4) {
      const avg = (xs) => xs.reduce((a, s) => a + s.score, 0) / xs.length;
      trend = avg(scored.slice(-3)) - avg(scored.slice(0, -3));
    }
    return { average, attendance: { attended, held, pct: held ? Math.round((attended / held) * 100) : 0 }, trend, hazard, star, scores };
  }

  /* ---------- calendar (own data only, as calendarFor in src/lib/calendar.ts) ---------- */
  function calendar(checkedIn) {
    const labs = [];
    for (const s of subjects) {
      s.comps.forEach((c, i) => labs.push({ date: s.dates[i], subject: s.name, short: s.short, labNumber: i + 1, state: c ? "present" : "absent", score: c ? labScore({ recordMark: c[0], testMark: c[1], portalMark1: c[2], portalMark2: c[3] }) : null, maxMark: s.maxMark }));
      if (s.live) labs.push({ date: s.liveDate, subject: s.name, short: s.short, labNumber: s.live, state: "live", score: null, maxMark: s.maxMark, checkedIn: !!checkedIn });
    }
    const slots = subjects.map((s) => ({ weekday: s.weekday, start: s.start, end: s.end, room: s.room, subject: s.name, short: s.short, nextLab: (s.live || s.comps.length) + 1, labCount: s.labCount }));
    const planned = [];
    for (const sl of slots) {
      const ahead = (sl.weekday - tw + 7) % 7 || 7;
      for (let n = sl.nextLab, w = 0; n <= sl.labCount; n++, w++) planned.push({ date: key(addDays(today, ahead + w * 7)), subject: sl.subject, short: sl.short, labNumber: n, start: sl.start, end: sl.end, room: sl.room });
    }
    return { today: key(today), labs, slots, planned };
  }
  /** The next planned lab across the batch's weekly slots (same rule as the real page). */
  function nextLab() {
    const { planned, slots } = calendar(false);
    let best = null;
    for (const p of planned) if (!best || p.date < best.date || (p.date === best.date && p.start < best.start)) best = p;
    if (!best) return null;
    const d = parse(best.date);
    const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const [h, m] = best.start.split(":").map(Number);
    const time = `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ""} ${h < 12 ? "am" : "pm"}`;
    return { labNumber: best.labNumber, subject: best.subject, when: `${day}, ${time}`, slots };
  }

  const defaultNotes = [
    { id: "n1", date: key(addDays(today, 2)), text: "Viva on linked lists: revise insertion and deletion" },
    { id: "n2", date: key(addDays(today, 6)), text: "Submit record book for labs 6 to 8" },
  ];

  window.LL = { today, key, parse, addDays, isoW, pad, FIELDS, LABELS, student, college, subjects, labScore, tier, TIERV, TIERI, fmt, entriesFor, classAvgFor, summarise, calendar, nextLab, defaultNotes };
})();
