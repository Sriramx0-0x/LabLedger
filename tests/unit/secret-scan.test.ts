/** scripts/secret-scan.sh in a throwaway git repo. The fake secrets are joined here so this file passes the scan itself. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const scan = (file: string, text: string) => {
  const cwd = mkdtempSync(path.join(tmpdir(), "secret-scan-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd });
    writeFileSync(path.join(cwd, file), text);
    execFileSync("git", ["add", "-A", "-f"], { cwd });
    const r = spawnSync("bash", [path.resolve("scripts/secret-scan.sh")], { cwd, encoding: "utf8" });
    return { ok: r.status === 0, said: r.stdout + r.stderr };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};
const random = "a1B2c3D4".repeat(5);

it.each([
  ["a .env file", ".env", "X=1"],
  ["a private key", "notes.txt", `-----BEGIN ${"PRIVATE KEY"}-----`],
  ["an Anthropic key", "a.ts", `const k = "${"sk-ant"}-${random}"`],
  ["a random database password", "a.md", `postgresql${"://"}app:${random}@db:5432/x`],
])("stops %s, and doesn't repeat the secret on screen", (_, file, text) => {
  const r = scan(file, text);
  expect(r.ok).toBe(false);
  expect(r.said).toContain(file);
  expect(r.said).not.toContain(random);
});
it("lets ordinary code and .env.example through", () => {
  expect(scan("a.ts", "export const x = process.env.SESSION_SECRET;").ok).toBe(true);
  expect(scan(".env.example", 'DATABASE_URL="postgresql://labledger_app:<openssl rand -hex 24>@localhost:5432/labledger"').ok).toBe(true);
});
