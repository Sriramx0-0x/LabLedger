# LabLedger: security

Defence in depth: each layer assumes the one in front of it might fail.

```
browser ─▶ headers (CSP, frame-ancestors, HSTS)            next.config.ts, src/middleware.ts
        ─▶ CSRF Origin check on /api writes                 src/middleware.ts
        ─▶ rate limits (per account / student / teacher)    src/lib/rate-limit.ts
        ─▶ input validation (zod) + upload validation       src/lib/validation.ts, src/lib/uploads.ts
        ─▶ authorization: who may touch THIS record         src/lib/authz.ts
        ─▶ database login with least privilege              prisma/sql/rls.sql
        ─▶ row-level security for every student request     prisma/sql/rls.sql, asStudent() in src/lib/db.ts
        ─▶ append-only audit log + mark locking (triggers)  prisma/sql/audit.sql
        ─▶ weekly encrypted, restore-tested backups         scripts/backup.sh
```

| # | Layer | What it stops | Proof (tests) |
|---|---|---|---|
| 1 | Central authorization (`authz.ts`) | IDOR: reading/changing someone else's record by changing an id | `tests/integration/authz.test.ts` |
| 2 | zod on every input | junk/oversized ids, `2.5`/`1e0` marks, impossible dates | `tests/unit/validation.test.ts` |
| 3 | Append-only audit + locking | rewriting history; changing final marks | "audit log", "mark locking" in authz.test.ts |
| 4 | Rate limits, counted before the password check | password guessing (also many guesses at once), upload floods (paid OCR), scripted QR guessing | `tests/unit/rate-limit.test.ts`, "signing in" in attacks.test.ts |
| 5 | Security headers | XSS (nonce CSP), clickjacking, camera abuse by embeds | `tests/unit/middleware.test.ts` |
| 6 | Origin check | CSRF on `/api` POSTs (incl. same-site other-port apps) | `tests/unit/middleware.test.ts` |
| 7 | Upload validation | memory floods, polyglot files, decompression bombs, GPS metadata, CSV formula injection | `tests/unit/uploads.test.ts` |
| 8 | Backups (scripts ready, switched on at hosting) | losing every mark (disk, mistake, ransomware) | each run restores into a throwaway DB and compares |
| 9 | DB roles + RLS + column grants | SQL injection / bugs reading other students' data or the QR secret; the app dropping tables or disabling triggers | "least privilege", "row-level security" |
| 10 | Sessions (`session.ts`) | stolen cookies (revoked on sign-out and password change), using the password you were given forever | `tests/integration/session.test.ts`, "changing a password" |
| 11 | Marks saved by a student's request only FILL an empty mark (trigger) | two photos at once, a photo overwriting the teacher's mark, scanning back in after being marked absent | "checking in", "marks from photos" in attacks.test.ts |
| 12 | C sandbox: hidden inputs enter the container only after compiling | `#include`/`.incbin` of a hidden test, forged results | `tests/integration/sandbox.test.ts` |
| 13 | Seed guard (`prisma/demo.ts`) | the demo seed or `db:reset` wiping real marks and bringing the demo logins back | `tests/integration/demo-data.test.ts` |
| 14 | `scripts/secret-scan.sh` before every checkpoint | pushing a key or password to the public repo | `tests/unit/secret-scan.test.ts` |

## Database logins

| Login | Used by | Can |
|---|---|---|
| `labledger` (owner) | `db:push`, `db:sql`, seed, backups | everything; bypasses RLS. Never used by the running app |
| `labledger_app` | teacher pages/actions, system work | only the grants in `rls.sql`; audit tables are INSERT-only; changes a password only for the signed-in person; no DDL, no TRUNCATE, can't disable triggers |
| `labledger_student` | every student request (`asStudent()`) | only its own rows (RLS on `app.user_id`); sees nothing if the id isn't set; never the QR secret; writes only the columns a check-in, a photo or a program needs; class average only via `labledger_classmate_marks()` (no ids/names, ≥5 present, closed labs) |

After a restore onto a new server, run `pnpm db:sql` once: roles are server-wide, so `pg_dump` doesn't carry them.

## What is logged

Append-only, with who, when and IP. `MarkEdit`: every mark or attendance change by a teacher, by hand or CSV.
`AuditEvent`: sign-ins (good and failed), password changes, check-ins, automatic marks (old to new), labs opened, ended,
locked and unlocked, problem edits, Excel exports. Check-ins, automatic marks and password changes are written by database
triggers, so no code path can skip them. Never logged: passwords, or what was typed when the ID doesn't exist.

## Backups (set up on the server, NOT on a dev machine)

Decision (2026-12-01): backups don't run on the developer's machine. They are switched on when
LabLedger is hosted, so they live on / next to the server. The scripts are ready:

1. On the server: `pnpm backup:keygen` (creates `ops/backup-public.asc` and `secrets/backup-private.asc`).
   Move the PRIVATE key off the server (USB stick / password manager); without it no backup can be read.
2. Set `BACKUP_OFFSITE` in `.env` (another disk or `user@host:/path`).
3. Install the weekly timer from `ops/systemd/` (fix `WorkingDirectory`/`ExecStart` paths to the server's), or a system cron/systemd service.
4. Run `pnpm backup` once by hand, then a restore drill: `pnpm backup:restore backups/<file>.gpg <private-key.asc>`.

What each run does: `pg_dump` → restore into a throwaway database and compare row counts → encrypt
with the public key → sha256 checksum → keep the newest 8 → copy off-site. The restore script decrypts
first, so a wrong key never drops anything, and restores into a NEW database unless told otherwise.

## Before going live (in addition to docs/product.md)

- [ ] **Before any real student data is loaded:** bind Postgres to `127.0.0.1` (not every network interface) and set a new
      password for the owner login. Deleting the demo rows doesn't close this: the owner login can read and change
      everything that is loaded afterwards, the audit log included.
- [ ] `pnpm golive:check` passes on the server, after `pnpm build`. It fails while a demo account or demo student exists, while
      any account opens with a demo password, or while the built pages contain one. Start the live database empty
      (`pnpm db:push`) instead of cleaning the demo one. The seed refuses `NODE_ENV=production` and any database with real
      people or subjects in it, unless `--wipe-database=<host>/<name>` names that database.
- [ ] Accounts get a random first password (`pnpm account:password <login id>`); each person must replace it at first sign-in
- [ ] A mark reader is configured. Without one, production sends every photo to the teacher (it never guesses)
- [ ] Decide and write down: how long photos, logs and accounts are kept; the notice students see, including that sheet photos
      go to Google/Anthropic to be read; who answers a request to correct or delete data (India's DPDP Act)
- [ ] HTTPS everywhere (HSTS is already sent in production; session cookies are only ever sent over HTTPS)
- [ ] Reverse proxy (nginx/Caddy) that OVERWRITES `X-Real-IP` / `X-Forwarded-For`, then set `TRUST_PROXY=1`. Until then the IP in the audit log and the per-IP login limit are best-effort (a client can fake the header). Per-account limits don't depend on it.
- [ ] More than one app server → move rate-limit counters to Redis/Upstash (they're in memory now)
- [ ] Backups: follow the 4 steps in "Backups" above on the server (keygen, off-site target, timer, restore drill)
- [ ] New random passwords for all three database logins on the server; `.env` never in git
