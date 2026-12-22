/**
 * Give someone a new temporary password (forgotten, or a new account).   pnpm account:password <loginId>
 * Prints it once. They must choose their own at the next sign-in, and every device is signed out.
 * Runs as the database OWNER on the server: the app itself can only change the password of whoever is signed in.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

process.loadEnvFile(".env");
const loginId = process.argv[2];
if (!loginId) throw new Error("usage: pnpm account:password <loginId>");
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });

async function main(id: string) {
  const password = randomBytes(12).toString("base64url"); // 96 random bits
  const { count } = await db.user.updateMany({
    where: { loginId: id },
    data: { passwordHash: await hashPassword(password), mustChangePassword: true },
  });
  if (!count) throw new Error(`No account called ${id}`);
  console.log(`Temporary password for ${id}: ${password}`);
}
main(loginId)
  .catch((e: Error) => {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
