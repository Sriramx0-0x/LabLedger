import { expect, type Page, test } from "@playwright/test";

const TEACHER = { id: "teacher@labledger.dev", pw: "teacher123" };
const STUDENT = { id: "1LL26CS001", pw: "student123" };

test.beforeEach(async ({ page }) => {
  // Skip the book loader (it plays once per tab) and keep screenshots stable.
  await page.addInitScript(() => sessionStorage.setItem("ll-opened", "1"));
});

async function signIn(page: Page, role: "teacher" | "student") {
  const who = role === "teacher" ? TEACHER : STUDENT;
  await page.goto(`/login?as=${role}`);
  await page.fill("#loginId", who.id);
  await page.fill("#password", who.pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(role === "teacher" ? /\/teacher/ : /\/student/);
  // Wait until React has hydrated: before that, buttons are server HTML with no click handlers,
  // so an early click silently does nothing (seen with the calendar launcher).
  await page.waitForFunction(() => document.documentElement.hasAttribute("data-hydrated"));
}

/** Wait for fonts, then hide things that change every second. */
async function snap(page: Page, name: string) {
  // React has hydrated, so reduced-motion settings apply and entrance fades have finished
  await page.waitForFunction(() => document.documentElement.hasAttribute("data-hydrated"));
  await page.evaluate(() => document.fonts.ready);
  // the code on the desk follows the clock, so no two pictures of it match: leave only the leather
  await page.evaluate(() => document.querySelector<HTMLElement>(".desk-code")?.style.setProperty("visibility", "hidden"));
  await page.waitForLoadState("networkidle");
  // let any entrance animation finish (infinite ones are frozen by Playwright)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Number.POSITIVE_INFINITY),
  );
  await page.waitForTimeout(900); // JS-driven springs (Framer) settle within this
  // A cold dev server can briefly answer 404 while it compiles a route. Never let that
  // screen become (or be compared against) a baseline: fail loudly instead.
  await expect(page.getByRole("heading", { name: "Page not found" })).toHaveCount(0);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
    mask: [page.locator("[data-volatile]")],
  });
}

test.describe.configure({ mode: "serial" });

// a small error badge is under the 1% the pictures may differ by, so errors in the page are checked on their own
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
});
test.afterEach(() => expect(errors).toEqual([]));

test("the site opens on sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("login: role choice and teacher form", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /Student/ })).toBeVisible();
  await snap(page, "login-choose");
  await page.getByRole("button", { name: /Teacher/ }).click();
  await expect(page.locator("#loginId")).toBeVisible();
  await page.locator("#loginId").blur();
  await snap(page, "login-teacher");
});

test("login: wrong password shows an error", async ({ page }) => {
  await page.goto("/login?as=student");
  await page.fill("#loginId", STUDENT.id);
  await page.fill("#password", "nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
});

test("teacher: subject → year → section → class ledger", async ({ page }) => {
  test.setTimeout(90_000); // five page loads; each compiles from cold on a fresh dev server
  await signIn(page, "teacher");
  await snap(page, "teacher-subjects");
  await page.goto("/teacher/bcs103");
  await snap(page, "teacher-year");
  await page.goto("/teacher/bcs103/1");
  await snap(page, "teacher-sections");
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await snap(page, "teacher-class");
  // the filter chips became a sort order + an always-visible "need attention" sidebar
  await page.getByRole("button", { name: "Lowest marks first" }).click();
  await snap(page, "teacher-class-order-marks");
});

test("teacher: edit a mark", async ({ page }) => {
  await signIn(page, "teacher");
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await page.getByRole("button", { name: /Riya Joshi, lab 1/ }).click();
  await snap(page, "teacher-edit-dialog");
});

test("student: dashboard", async ({ page }) => {
  await signIn(page, "student");
  await snap(page, "student-dashboard");
});

test("flow: open lab → student scans → teacher ends lab", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "mutates data; run once");
  test.setTimeout(120_000); // two browsers, several cold page compiles
  await signIn(page, "teacher");
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await page.getByRole("button", { name: /Start Lab 8/ }).click();
  await page.getByRole("button", { name: /Open Lab 8/ }).click();
  await page.waitForURL(/\/teacher\/session\//);
  await expect(page.getByText("Who's in")).toBeVisible();

  const id = page.url().split("/").pop();
  const token = await page.evaluate(async (sid) => (await (await fetch(`/api/sessions/${sid}/live`)).json()).token as string, id);

  const phone = await browser.newPage({ reducedMotion: "reduce" });
  await phone.addInitScript(() => sessionStorage.setItem("ll-opened", "1"));
  await phone.goto(`/login?as=student`);
  await phone.fill("#loginId", STUDENT.id);
  await phone.fill("#password", STUDENT.pw);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await phone.waitForURL(/\/student/);
  await phone.goto(`/scan/${id}?t=${token}`);
  await expect(phone.getByText("You're marked present for Lab 8")).toBeVisible();
  await expect(phone).not.toHaveURL(/t=/); // token stripped from the URL

  // Teacher roster picks the student up on its next poll.
  await expect
    .poll(async () =>
      page.evaluate(async (sid) => {
        const d = await (await fetch(`/api/sessions/${sid}/live`)).json();
        return (d.roster as { present: boolean }[]).filter((r) => r.present).length;
      }, id),
    )
    .toBe(1);

  // Upload a camera-style JPEG: accepted once, the identical photo rejected after.
  const upload = await phone.evaluate(async (sid) => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "#abc";
      g.fillRect(0, 0, 64, 64);
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b as Blob), "image/jpeg", 0.9));
    const send = async () => {
      const fd = new FormData();
      fd.set("kind", "RECORD");
      fd.set("image", blob, "record.jpg");
      const res = await fetch(`/api/scan/${sid}/sheet`, { method: "POST", body: fd });
      return { code: res.status, body: await res.json() };
    };
    return { first: await send(), second: await send() };
  }, id);
  expect(upload.first.body.status).toBe("ACCEPTED");
  expect(upload.second.code).toBe(409);

  await page.getByRole("button", { name: /End lab/ }).click();
  await page.waitForURL(/\/teacher\/bcs103/);
  await expect(phone.getByText("Lab 8 is closed")).toBeVisible({ timeout: 10_000 });
  await phone.close();
});

test("privacy: a student only ever receives their own marks", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("/student")) bodies.push(await r.text().catch(() => ""));
  });
  await signIn(page, "student");
  await page.goto("/student");
  await page.waitForLoadState("networkidle");
  bodies.push(await page.content());
  for (const other of ["1LL26CS002", "1LL26CS003", "Ishita", "Rohan Das"]) {
    expect(
      bodies.some((b) => b.includes(other)),
      `${other} leaked to a student`,
    ).toBe(false);
  }
  // teacher pages bounce a student back to their own book (no redirect loop)
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await expect(page).toHaveURL(/\/student$/);
  const csv = await page.request.get("/api/export?subject=x&batch=y");
  expect(csv.status()).toBe(403);
});

test("student: desk calendar with labs, notes and pins", async ({ page }) => {
  await signIn(page, "student");
  await page.getByRole("button", { name: /My calendar/ }).click();
  const dialog = page.getByRole("dialog", { name: "Your lab calendar" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("gridcell", { name: /16 November.*Lab 6/ })).toBeVisible();
  await snap(page, "student-calendar");

  // pin a note on 20 November, then remove it
  await dialog.getByRole("gridcell", { name: /Friday, 20 November/ }).click();
  await page.fill("#note-text", "Visual test note");
  await page.getByRole("button", { name: "Pin note" }).click();
  await expect(dialog.getByRole("gridcell", { name: /20 November.*1 note/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete note" }).click();
  await expect(dialog.getByRole("gridcell", { name: /20 November.*note/ })).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("grid", { name: "December 2026" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("login: Enter moves email → password, only signs in when both are filled; back works", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /^Teacher: sign in/ }).click();
  await expect(page.locator("#loginId")).toBeFocused();
  await expect(page).toHaveURL(/\/login\?as=teacher$/);

  await page.locator("#loginId").press("Enter");
  await expect(page.locator("#loginId")).toBeFocused(); // empty: stays
  await page.keyboard.type("teacher@labledger.dev");
  await page.keyboard.press("Enter");
  await expect(page.locator("#password")).toBeFocused(); // moves on, no submit
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/login/); // empty password: no submit

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Student: sign in/ })).toBeVisible();
  await page.getByRole("button", { name: /^Teacher: sign in/ }).click();
  await expect(page).toHaveURL(/\?as=teacher$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: /^Student: sign in/ })).toBeVisible();

  await page.getByRole("button", { name: /^Teacher: sign in/ }).click();
  await expect(page.locator("#loginId")).toBeFocused();
  await page.keyboard.type("teacher@labledger.dev");
  await page.keyboard.press("Enter");
  await expect(page.locator("#password")).toBeFocused();
  await page.keyboard.type("teacher123");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/teacher$/);
});

test("uncertain marks go to the teacher: highlighted, reviewed, then saved", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "mutates data; run once");
  test.setTimeout(90_000);
  // teacher opens the next lab
  await signIn(page, "teacher");
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await page.getByRole("button", { name: /Start Lab \d+/ }).click();
  await page.getByRole("button", { name: /Open Lab \d+/ }).click();
  await page.waitForURL(/\/teacher\/session\//);
  const id = page.url().split("/").pop();
  const { token, lab } = await page.evaluate(async (sid) => {
    const d = await (await fetch(`/api/sessions/${sid}/live`)).json();
    return { token: d.token as string, lab: Number(document.querySelector("h1")?.textContent?.match(/\d+/)?.[0]) };
  }, id);

  // student checks in and sends a test sheet the (dev) readers disagree on
  const phone = await browser.newPage({ reducedMotion: "reduce", ignoreHTTPSErrors: true });
  await phone.addInitScript(() => sessionStorage.setItem("ll-opened", "1"));
  await phone.goto("/login?as=student");
  await phone.fill("#loginId", STUDENT.id);
  await phone.fill("#password", STUDENT.pw);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await phone.waitForURL(/\/student/);
  await phone.goto(`/scan/${id}?t=${token}`);
  await expect(phone.getByText(/marked present for Lab/)).toBeVisible();
  const send = () =>
    phone.evaluate(async (sid) => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 60;
      c.getContext("2d")?.fillRect(0, 0, Math.random() * 80, 60);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b as Blob), "image/jpeg", 0.9));
      const fd = new FormData();
      fd.set("kind", "TEST");
      fd.set("image", blob, "t.jpg");
      const res = await fetch(`/api/scan/${sid}/sheet`, { method: "POST", body: fd, headers: { "x-dev-reader": "review" } });
      return { code: res.status, body: await res.json() };
    }, id);
  const first = await send();
  expect(first.body.status).toBe("NEEDS_REVIEW"); // never auto-accepted
  expect((await send()).code).toBe(409); // can't resubmit while the teacher is checking

  // teacher: highlighted, review, edit to 3, saved
  await page.goto("/teacher/bcs103/1/cse-a-1");
  await expect(page.getByText(/1 mark needs your check/)).toBeVisible();
  await expect(page.getByRole("button", { name: /need your check\. Review/ }).first()).toBeVisible(); // the highlighted cell
  await page.getByRole("button", { name: "Review now" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/readers disagree/)).toBeVisible();
  await dialog.getByRole("button", { name: "3", exact: true }).click();
  await dialog.getByRole("button", { name: /Save 3/ }).click();
  await expect(page.getByText(/needs your check/)).toHaveCount(0, { timeout: 15_000 }); // after the page refresh

  // the student now sees exactly the teacher's mark for that lab
  await phone.goto("/student");
  const row = phone.getByRole("row", { name: new RegExp(`Lab ${lab}\\b`) });
  await expect(row.getByRole("cell").nth(3)).toHaveText("3"); // Test column
  await phone.close();

  // leave no live lab behind for the tests that follow
  await page.goto(`/teacher/session/${id}`);
  await page.getByRole("button", { name: /End lab/ }).click();
  await page.waitForURL(/\/teacher\/bcs103\/1\/cse-a-1$/);
});
