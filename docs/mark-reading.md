# Reading marks from photos

Marks affect students, so the goal is not "the AI is usually right". It is:
**a mark is only saved automatically when there is no doubt at all; anything else
goes to the teacher, highlighted, before it counts.**

## The two sheets (fixed layouts)

| Sheet | Where | What we read | What we check it against |
|---|---|---|---|
| **Record**: index page of the lab record | Table: Lab no · Lab name · Start date · End date · Marks · Signature | Only **Lab no** and **Marks**; the Marks cell of today's row is the one unknown | Today's lab number; every earlier row's mark vs what we already stored for this student |
| **Test**: A4 sheet | Mark in a circle **top right**, USN **top right**, lab number **top middle** | The circled mark | Today's lab number; the signed-in student's USN |

Marks are whole numbers 0–5, written as just the number. Anything else ("4.5", "4/5", two numbers in the corner) goes to the teacher.

## Pipeline

```
phone camera ─▶ upload (JPEG, duplicate-photo check)
             ─▶ Google Document AI (Form Parser)  ┐ in parallel,
             ─▶ Claude vision (second reader)     ┘ independent
             ─▶ layout parsing   src/lib/reader/layout.ts
             ─▶ safety rules     src/lib/reader/decide.ts
             ─▶ ACCEPT  → mark saved
                REVIEW  → teacher's queue, mark NOT saved until decided
                RETAKE  → student is told exactly what to fix
```

**Auto-accept only if every one of these holds**
- both readers produced a reading (`READER_REQUIRED=2`)
- both read the same mark, a whole number 0–5
- every relevant field ≥ `READER_MIN_CONFIDENCE` (0.85), no suspected overwriting
- lab number on the sheet = today's lab
- TEST: USN = the signed-in student
- RECORD: every readable earlier row matches what we stored (a different record book or a changed old mark both fail this)

**RETAKE** (student-fixable, both readers agree): old sheet for another lab, no table on the photo, today's lab not in the index yet, mark cell blank (not graded). After 2 refused retakes the 3rd goes to the teacher, so a misread can never trap a student.

**REVIEW**: everything else, including either reader failing.

## Teacher side

- Students with a mark to check are **highlighted in marker yellow** with a "check" tag; the cell shows a pulsing **?**
- Banner on the class page: "N marks need your check" → **Review now**
- Counts on the batch tiles and subject cards; amber badge in the live-lab roster
- Review dialog: photo zoomed to the mark, why it was flagged, what each reader saw, mark buttons 0–5 (keys 0–5, Enter, R)
- Accept / Edit / Ask to retake; every decision is written to the audit log (`MarkEdit`)
- "End lab" asks for confirmation while anything is unchecked

## Setting up Google Document AI

1. Google Cloud project → enable **Cloud Document AI API**
2. Document AI → **Create processor** → **Form Parser** (region `us` or `eu`)
3. IAM → service account with role **Document AI API User** → create a JSON key. Keep it outside the repo.
4. `.env`: `DOCAI_PROJECT_ID`, `DOCAI_LOCATION`, `DOCAI_PROCESSOR_ID`, `GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/key.json`
5. Second reader: `ANTHROPIC_API_KEY`

Privacy: photos of student work are sent to Google and Anthropic. Confirm this with the college's data policy and inform students.

## Testing

| Layer | Command | What it proves |
|---|---|---|
| Rules + layouts | `pnpm test:unit` | 339 cases, incl. a brute-force grid: nothing uncertain is ever auto-accepted |
| Whole flow in a browser | `pnpm test:visual` | Uncertain sheet → highlighted → teacher review → exact mark reaches the student |
| **Real photos** | `pnpm eval:reader` | Wrong auto-accepts on labelled photos. **Must be 0**; the script fails otherwise |

### Pilot with Google alone (current plan)
Only Document AI is switched on. With `READER_REQUIRED=2` nothing is auto-accepted: every mark
goes to the teacher, pre-filled with Google's reading (Enter accepts it). Each decision is evidence.
`pnpm reader:report` replays them as if Google alone were trusted and shows how many WRONG marks
auto-accept would have saved. When that is 0 over a large number of marks, set `READER_REQUIRED=1`.
Known gap without a second reader: Document AI has no explicit "overwritten" signal; overwritten
digits usually come back low-confidence (→ review), and teachers keep the mark spot clean.

### Before switching auto-accept on
1. Collect real photos of both sheets: different teachers' handwriting, phones, lighting. Have **two people** label each one independently, and resolve any disagreement.
2. Include the hard cases on purpose: overwritten marks, two numbers in the corner, an old test sheet, a friend's record book, a changed old mark, blur, glare, shadows, a tilted page.
3. Put them in `dataset/` (git-ignored) with `dataset/labels.json` (format at the top of `scripts/eval-reader.ts`) and run `pnpm eval:reader`.
4. **Shadow pilot**: for a few weeks teachers keep entering marks by hand while the readers run; compare.
5. Statistics: 0 wrong out of N auto-accepts means the true error rate is below 3/N at 95% confidence (0 in 3,000 → under 0.1%). The script prints this.

### Local development without keys
A clearly-labelled dev reader stands in. It is never used once a real reader is configured, and never in production. Tests can force its outcome with the `x-dev-reader: accept | review | retake` header (also ignored in production).
