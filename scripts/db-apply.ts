/**
 * Apply the database rules that schema.prisma can't express.   pnpm db:sql
 * (also run by db:push, db:reset and the seed). Safe to run again.
 *
 *   1. the app's two login roles, with passwords taken from .env
 *   2. prisma/sql/audit.sql   append-only audit log + mark-lock triggers
 *   3. prisma/sql/rls.sql     grants (least privilege) + row-level security
 *
 * Runs as the OWNER (DATABASE_OWNER_URL): only the owner may create roles,
 * triggers and policies. The running app never has these powers.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

try {
  process.loadEnvFile(".env");
} catch {
  /* env may come from the environment instead (CI, hosting) */
}

const owner = process.env.DATABASE_OWNER_URL;
if (!owner) throw new Error("DATABASE_OWNER_URL is not set (see .env.example)");

/** user + password out of a postgres URL; both are validated before going near SQL. */
function login(envName: string) {
  const raw = process.env[envName];
  if (!raw) throw new Error(`${envName} is not set (see .env.example)`);
  const u = new URL(raw);
  const user = decodeURIComponent(u.username);
  const password = decodeURIComponent(u.password);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(user)) throw new Error(`${envName}: unexpected role name`);
  if (!/^[A-Za-z0-9]{16,}$/.test(password)) throw new Error(`${envName}: use a long random [A-Za-z0-9] password (openssl rand -hex 24)`);
  return { user, password };
}
const app = login("DATABASE_URL");
const student = login("DATABASE_STUDENT_URL");
if (app.user !== "labledger_app" || student.user !== "labledger_student")
  throw new Error("DATABASE_URL must log in as labledger_app and DATABASE_STUDENT_URL as labledger_student (rls.sql grants to those names)");

// NOLOGIN for nothing but these two; never superuser, never able to create roles/databases, never bypass RLS.
const role = (r: { user: string; password: string }) => `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r.user}') THEN
    CREATE ROLE ${r.user} LOGIN;
  END IF;
END $$;
ALTER ROLE ${r.user} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT PASSWORD '${r.password}';`;

// Pass SQL through a private temp file (not argv, where other users could see it in `ps`).
const dir = mkdtempSync(path.join(tmpdir(), "labledger-sql-"));
function run(sql: string, name: string) {
  const file = path.join(dir, name);
  writeFileSync(file, sql, { mode: 0o600 });
  execFileSync("pnpm", ["-s", "prisma", "db", "execute", "--schema", "prisma/schema.prisma", "--file", file], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, DATABASE_URL: owner }, // run as the owner
  });
}

try {
  run(role(app) + role(student), "roles.sql");
  run(readFileSync("prisma/sql/audit.sql", "utf8"), "audit.sql");
  run(readFileSync("prisma/sql/rls.sql", "utf8"), "rls.sql");
  console.log("✓ roles, audit triggers, grants and row-level security applied");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
