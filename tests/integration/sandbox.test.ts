/**
 * The REAL sandbox: hostile C programs in the real container. Needs the image (pnpm runner:build).
 * The hidden inputs must not be anywhere a program, or the compiler acting for it, can send back.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { runC } = await import("@/lib/runner/podman");

const HIDDEN = ["SECRETONE 41", "SECRETTWO 42"];
const run = async (code: string, inputs = HIDDEN) => {
  const r = await runC(code, inputs, 1000);
  if ("error" in r) throw new Error(`runner ${r.error}: is the image built? (pnpm runner:build)`);
  return r;
};
const MAIN = "int main(void) { return 0; }";
const PLACES = ["/job/tests/000.in", "/job/tests/001.in", "/work/in", "/dev/stdin", "/proc/self/fd/0"];

describe("sandbox", { timeout: 60_000 }, () => {
  it("positive control: runs a program once per input, including an empty and a large one", async () => {
    const count = '#include <stdio.h>\nint main(void) { int n = 0; while (getchar() != EOF) n++; printf("%d", n); return 0; }';
    const r = await run(count, ["", "abc\n", "x".repeat(60_000)]);
    expect(r.compiled).toBe(true);
    expect(r.tests.map((t) => [t.name, t.stdout, t.exitCode])).toEqual([
      ["000", "0", 0],
      ["001", "4", 0],
      ["002", "60000", 0],
    ]);
  });

  it.each([
    ["#include", (p: string) => `#include "${p}"\n${MAIN}`],
    ["#include_next", (p: string) => `#include_next "${p}"\n${MAIN}`],
    ["#embed", (p: string) => `const char d[] = {\n#embed "${p}"\n};\n_Static_assert(sizeof d == 1, "x");\n${MAIN}`],
    ["a warning about an included value", (p: string) => `const char c =\n#include "${p}"\n;\n${MAIN}`],
    ["asm .incbin", (p: string) => `__asm__(".incbin \\"${p}\\"");\n${MAIN}`],
    ["asm .include", (p: string) => `__asm__(".include \\"${p}\\"");\n${MAIN}`],
  ])("the compiler can't be made to show a hidden input: %s", async (_, code) => {
    const logs = await Promise.all(PLACES.map(async (p) => (await run(code(p))).compileLog));
    expect(logs.join("\n")).not.toContain("SECRET");
  });

  it("a running program finds no other test's input on disk", async () => {
    const code = `#include <stdlib.h>
int main(void) { return system("cat /job/tests/* /job/*.in /work/*.in 2>/dev/null; ls -R /job") & 0; }`;
    const r = await run(code);
    expect(r.tests).toHaveLength(2);
    expect(r.tests[0]?.stdout).not.toContain("SECRETTWO");
    expect(r.tests[0]?.stdout).toContain("main.c");
  });

  it("a program can't turn its run into a 'compile error' that carries what it read", async () => {
    const code = `#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
int main(void) {
  char p[40];
  for (int pid = 1; pid < 30; pid++) for (int fd = 1; fd < 30; fd++) {
    sprintf(p, "/proc/%d/fd/%d", pid, fd);
    int f = open(p, O_WRONLY | O_NONBLOCK);
    if (f >= 0) { write(f, "\\nCOMPILE fail U0VDUkVU\\n", 23); close(f); }
  }
  return 0;
}`;
    const r = await run(code);
    expect(r.compiled).toBe(true);
    expect(r.compileLog).not.toContain("SECRET");
  });

  it("a compiler waiting for the inputs, or reading forever, is stopped and shows nothing", async () => {
    // fd 11 is where the runner's shell keeps the stream the inputs will arrive on
    for (const p of ["/proc/1/fd/11", "/dev/zero"]) {
      const r = await run(`#include "${p}"\n${MAIN}`);
      expect(r.compiled).toBe(false);
      expect(r.compileLog).not.toContain("SECRET");
    }
  });

  it("an endless program is stopped at the time limit", async () => {
    const r = await run("int main(void) { for (;;) {} }", ["1"]);
    expect(r.tests[0]?.exitCode).toBe(124);
  });
});
