# LabLedger: product notes

## The problem
Teachers write each lab mark twice: once on the test sheet or record, then again in the register, one USN at a time. LabLedger cuts that to once. Students scan in, photograph their graded sheets, and the marks land in the teacher's ledger.

## Who uses it
| | Teacher | Student |
|---|---|---|
| Device | Lab PC or laptop, often on a projector | Their own phone, standing at a lab bench |
| Moment | Running a lab with ~10 students in a batch | 2 minutes at the end of a lab |
| Wants | No double entry; spot weak and strong students early; CSV for the office | Proof of attendance; see their own marks |
| Risk to manage | Malpractice: old sheets, edited marks, proxy attendance | Friction: login, camera permissions, bad light |

## Key decisions
- **Labs are keyed by number, never by date.** Cancelled labs don't shift anything. A `LabSession` is unique per (subject, batch, lab number).
- **One fixed QR per lab, not one per student.** A per-student QR would mean printing or distributing 800 codes. Pressing **Start lab** gives the session a fresh random secret and the QR is `HMAC(secret)`, so it stays the same for the whole lab (a slow phone connection can't make it expire mid-scan; the earlier 20-second rotating code proved too short in testing). Scanning needs the student to be signed in, and checks they belong to that batch.
- **The lab is open from Start lab until End lab.** Closing the QR screen, reloading or the laptop sleeping doesn't end it; only **End lab** does. Once ended, the code is refused and so are sheet uploads (students see "Lab N isn't open"). Re-opening a held lab issues a new secret, so a new QR.
- **Camera only, no gallery.** The UI has no file input. Photos come from a live `getUserMedia` stream drawn to a canvas. The server accepts JPEG only and rejects any photo whose exact bytes were submitted before. (A determined student could still script an upload; the sheet checks below are the real guard.)
- **Sheet checks (AI reader).** Claude vision returns structured JSON: lab number, mark, out-of, and whether there's an overwrite. Any overwrite → *invalid mark*. The lab number must match the session. When `LabProgram.signature` is filled in, the program on the sheet must match too. Once a sheet is accepted it's locked, and only the teacher can change it. Without `ANTHROPIC_API_KEY` a dev stub reader is used.
- **4 marks per lab:** Record and Test (from photos), plus Observation and Viva (from the college portal, `src/lib/college-portal.ts`, waiting on the portal URL). Teachers can enter any mark by hand or by CSV. Every manual change goes to `MarkEdit` (the audit log).

## Information architecture
```
/                       landing: what it is + "I'm a teacher / student"
/login                  choose role (two notebooks) → form
/teacher                subjects (skipped if only one)
  /[subject]            year
    /[year]             streams → sections → batches (one screen)
      /[cse-a-1]        CLASS LEDGER: stats, heat table, start lab, CSV
/teacher/session/[id]   live QR + roster (projector view)
/scan/[id]?t=token      student check-in → 2 photos (phone)
/student                ID card, attendance, charts, lab-by-lab table
```

## Navigation
- No top bar or sidebar. Every page is one centred sheet.
- The **chapter trail** above the title is the way back up (Subjects › C Lab › 1st year › CSE A · B1).
- The **bookmark ribbon** (top right) holds identity and sign-out. Blue for teachers, red for students.
- Date and time are pinned top left, like a diary header.
- Sections and batches share one screen, since that's only 1 click per batch.

## Performance signals (teacher ledger)
- Lab score = mean of the 4 marks. Colour ramp red → orange → yellow → light green → green at ≤40 / 55 / 72 / 90 / 100%.
- ⚠ **Hazard:** at least 3 scored labs, with 2 of the last 3 at or below 2/5, or an overall average at or below 2/5.
- ★ **Star:** full marks in every component of every lab held, with full attendance.
- **Trend:** the last 3 labs vs. all earlier labs. Shown as "slipping" at -0.75 or lower.
- Sort by USN, name, average, attendance or trend. Filter by everyone, needs attention, all fives or slipping.

## Onboarding and conversion
- Landing says the value in one line, explains it in 3 steps, and has two clear doors.
- Login: picking a role first means the form shows the right ID field (email vs USN).
- A student scanning while signed out is sent to login with `?next=`, then straight back to the lab.
- Every dead end (expired QR, wrong batch, closed lab) says why and what to do next.

## Motion language
- Book loader: plays once per tab session. It opens, flips pages while loading, then closes.
- Page turn: a leaf swings away around the left edge on every route change.
- Hand-drawn doodle wallpaper drifts slowly and blurs whenever anything is focused.
- Buttons have an ink offset shadow that lifts on hover and presses flat on click. Dialogs pop with a spring.
- `prefers-reduced-motion` turns off every animation, including Framer and GSAP.

## Quality workflow
- `pnpm checkpoint "message"` runs typecheck, lint, unit tests, authorization/security tests (real database) and visual regression, and commits only if all pass. That keeps a known-good commit to roll back to.
- Visual baselines live in `tests/visual.spec.ts-snapshots/` (desktop 1440×900, plus Pixel 7). Accept an intended change with `pnpm test:visual:update`.

## Going live: checklist
Security items are in [docs/security.md](security.md#before-going-live-in-addition-to-docsproductmd).

- [ ] Replace demo data (`prisma/seed.ts`) with the real roster and subjects; delete the demo sticky note in `login-flow.tsx`
- [ ] Teacher ↔ subject mapping from the college
- [ ] Map lab programs to lab numbers (`LabProgram.title`/`signature`) for stricter sheet checks
- [ ] College portal integration for Observation/Viva
- [ ] Move to Neon (Postgres + Neon Auth / Better Auth), with secure cookies over HTTPS
- [ ] Hand ADMIN role to teachers (the role exists; `requireRole` already lets ADMIN through)
- [ ] Store sheet photos in object storage instead of `./uploads`
- [ ] Browser notifications (lab opened, low attendance)
- [ ] C program runner on the server: rootless podman + `pnpm runner:build`, set `RUNNER_CONCURRENCY` to the spare cores (see [docs/code-runner.md](code-runner.md)); remove the demo "Sum of digits" problem from the seed
