/**
 *   pnpm golive:check   before real use: fails while anything from the demo is left
 *   (guard)             run by db:reset before it drops the tables: fails unless they hold only demo data
 */
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { DEMO, demoLeftovers, refuseToWipe } from "../prisma/demo";

try {
  process.loadEnvFile(".env");
} catch {
  /* env may come from the environment instead (hosting) */
}

/** The sign-in page once showed the demo logins. Look for the passwords in the JavaScript we send to browsers. */
function shippedPasswords() {
  const args = ["-rlF", ...Object.values(DEMO).flatMap((d) => ["-e", d.password]), ".next/static"];
  try {
    return execFileSync("grep", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n");
  } catch (e) {
    if ((e as { status?: number }).status === 1) return []; // grep's "no match"
    throw new Error("No build to check: run this where the site is built (pnpm build first)");
  }
}

async function main() {
  const guard = process.argv[2] === "guard";
  const url = guard ? process.env.DATABASE_OWNER_URL : process.env.DATABASE_URL;
  if (!url) throw new Error("The database URL isn't set (see .env.example)");
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    if (guard) return await refuseToWipe(db, url, []); // db:reset has no override
    const left = [...(await demoLeftovers(db)), ...shippedPasswords().map((f) => `${f}: contains a demo password`)];
    if (left.length) throw new Error(`Not ready for real use:\n  - ${left.join("\n  - ")}`);
    console.log("✓ no demo accounts, demo passwords or demo students left");
  } finally {
    await db.$disconnect();
  }
}
main().catch((e: Error) => {
  console.error(`✗ ${e.message}`);
  process.exit(1);
});
