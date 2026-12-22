/** Forgetting the reader's keys in production must not turn on the pretend reader, which gives every photo 4/5. */
import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/reader/document-ai", () => ({ documentAiConfigured: false }));
vi.mock("@/lib/reader/claude", () => ({ claudeConfigured: false }));
afterEach(() => vi.unstubAllEnvs());

const read = async (env: string) => {
  vi.stubEnv("NODE_ENV", env);
  vi.resetModules();
  const { readSheet } = await import("@/lib/reader");
  return readSheet(Buffer.from(""), "image/jpeg", { kind: "TEST", labNumber: 1, usn: "X", maxMark: 5, history: new Map() });
};

it("production without a reader: no mark, an error (the upload route sends the photo to the teacher)", async () => {
  await expect(read("production")).rejects.toThrow("No mark reader is configured");
});
it("development still has the pretend reader", async () => {
  expect(await read("development")).toMatchObject({ outcome: "ACCEPT", mark: 4 });
});
