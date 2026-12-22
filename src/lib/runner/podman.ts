import "server-only";
/**
 * Runs a student's C program in a throwaway podman container.
 *
 * The code is untrusted: it could try to read files, use the network, fork
 * forever, fill the disk or loop forever. Each run gets its own container with:
 *
 *   --network=none                 no internet, no reaching our database or other servers
 *   --read-only + small tmpfs      can't change the image; can write only 32 MB of scratch
 *   job folder mounted read-only   sees ONLY this run's main.c, nothing else on the host
 *   inputs sent after compiling    the compiler can't be made to print a hidden test's input
 *   --user 10001, --cap-drop=ALL,  not root, no special kernel powers, can't gain any (setuid)
 *     no-new-privileges
 *   --memory / --pids-limit /      can't eat the server's RAM, fork-bomb it, or hog every core
 *     --cpus
 *   --ulimit fsize / nofile        caps on file size and open files
 *   per-test `timeout` + an outer  an endless loop is stopped, and so is a stuck container
 *     kill deadline
 *
 * Only RUNNER_CONCURRENCY runs happen at once (a whole class pressing Run together
 * queues instead of starting 60 compilers); a long queue is refused politely.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRunnerOutput, type RawRun } from "./judge";

const IMAGE = process.env.RUNNER_IMAGE ?? "localhost/labledger-c-runner:2";
const PODMAN = process.env.RUNNER_PODMAN ?? "podman";
const CONCURRENCY = Math.max(1, Number(process.env.RUNNER_CONCURRENCY ?? 2));
const MAX_QUEUE = 40;

export const LIMITS = {
  codeBytes: 64 * 1024, // a lab program is a page or two of C
  inputBytes: 64 * 1024,
  tests: 30,
  timeLimitMs: { min: 500, max: 10_000 },
} as const;

export type RunError = "busy" | "unavailable";

/** The podman arguments for one run. Pure, so tests can check every lock is there. */
export function podmanArgs(name: string, jobDir: string, timeLimitMs: number): string[] {
  return [
    "run",
    "--rm",
    "--interactive", // the test inputs come in on stdin
    `--name=${name}`,
    "--network=none",
    "--read-only",
    "--tmpfs=/work:rw,exec,nosuid,nodev,size=32m,mode=1777",
    "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m,mode=1777",
    `--volume=${jobDir}:/job:ro,Z`,
    "--user=10001:10001",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--memory=256m",
    "--memory-swap=256m",
    "--pids-limit=64",
    "--cpus=1",
    "--ulimit=fsize=8388608:8388608",
    "--ulimit=nofile=64:64",
    "--log-driver=none",
    `--env=TL=${(timeLimitMs / 1000).toFixed(2)}`,
    IMAGE,
  ];
}

/* ───────────── a tiny in-process queue ───────────── */
let active = 0;
const waiting: (() => void)[] = [];
async function slot(): Promise<() => void> {
  if (active >= CONCURRENCY) await new Promise<void>((r) => waiting.push(r));
  active++;
  return () => {
    active--;
    waiting.shift()?.();
  };
}

/**
 * Compile `code` and run it once per input. Returns what the sandbox saw; judging
 * (expected outputs, marks) happens in the caller, so expected answers never enter
 * the container.
 */
export async function runC(code: string, inputs: string[], timeLimitMs: number): Promise<RawRun | { error: RunError }> {
  if (waiting.length >= MAX_QUEUE) return { error: "busy" };
  const release = await slot();
  const job = await mkdtemp(path.join(tmpdir(), "ll-run-"));
  const name = `ll-run-${randomBytes(6).toString("hex")}`;
  try {
    // world-readable: inside the container the program runs as an unprivileged user
    await chmod(job, 0o755);
    await writeFile(path.join(job, "main.c"), code, { mode: 0o644 });
    // compile (10 s at most) + every test's limit + a second each to kill + slack for container start
    const deadline = 15_000 + inputs.length * (timeLimitMs + 1000);
    const stdin = inputs.map((input) => `${Buffer.from(input).toString("base64")}\n`).join("");
    const out = await exec(PODMAN, podmanArgs(name, job, timeLimitMs), stdin, deadline, name);
    if (out == null) return { error: "unavailable" };
    return parseRunnerOutput(out) ?? { error: "unavailable" };
  } finally {
    release();
    await rm(job, { recursive: true, force: true });
  }
}

/**
 * Run podman, collect stdout (capped at 4 MB), kill the container if it overruns. null = podman failed.
 * `stdin` (the test inputs) is sent only once the first line is in: the compiler has finished by then.
 */
function exec(cmd: string, args: string[], stdin: string, deadlineMs: number, name: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.on("error", () => {}); // the container ended before reading everything
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = "";
    child.stdout.on("data", (b: Buffer) => {
      if (b.includes(10) && !child.stdin.writableEnded) child.stdin.end(stdin);
      size += b.length;
      if (size <= 4 * 1024 * 1024) chunks.push(b);
    });
    child.stderr.on("data", (b: Buffer) => {
      if (stderr.length < 2000) stderr += b.toString();
    });
    const timer = setTimeout(() => {
      spawn(cmd, ["kill", name], { stdio: "ignore" }).on("error", () => {});
      child.kill("SIGKILL");
    }, deadlineMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      console.error("runner: podman could not start", e.message);
      resolve(null);
    });
    child.on("close", () => {
      clearTimeout(timer);
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text.includes("COMPILE ")) console.error("runner: no result from the sandbox", stderr.slice(0, 500));
      resolve(text);
    });
  });
}
