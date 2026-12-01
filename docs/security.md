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
| 4 | Rate limits | password guessing, upload floods (paid OCR), scripted QR guessing | `tests/unit/rate-limit.test.ts`, "rate limits" |
| 5 | Security headers | XSS (nonce CSP), clickjacking, camera abuse by embeds | `tests/unit/middleware.test.ts` |
| 6 | Origin check | CSRF on `/api` POSTs (incl. same-site other-port apps) | `tests/unit/middleware.test.ts` |
| 7 | Upload validation | memory floods, polyglot files, decompression bombs, GPS metadata, CSV formula injection | `tests/unit/uploads.test.ts` |
| 8 | Backups | losing every mark (disk, mistake, ransomware) | each run restores into a throwaway DB and compares |
| 9 | DB roles + RLS | SQL injection / bugs reading other students' data; the app dropping tables or disabling triggers | "least privilege", "row-level security" |

## Database logins

| Login | Used by | Can |
|---|---|---|
| `labledger` (owner) | `db:push`, `db:sql`, seed, backups | everything; bypasses RLS. Never used by the running app |
| `labledger_app` | teacher pages/actions, system work | only the grants in `rls.sql`; audit tables are INSERT-only; no DDL, no TRUNCATE, can't disable triggers |
| `labledger_student` | every student request (`asStudent()`) | only its own rows (RLS on `app.user_id`); sees nothing if the id isn't set; class average only via `labledger_classmate_marks()` (no ids/names, ≥3 present, closed labs) |

After a restore onto a new server, run `pnpm db:sql` once: roles are server-wide, so `pg_dump` doesn't carry them.

## Backups

- `pnpm backup` (also weekly via the systemd user timer in `ops/systemd/`, Sundays 02:00, catches up if the PC was off)
- Encrypted to the PUBLIC key `ops/backup-public.asc`. The PRIVATE key was written once to `secrets/backup-private.asc`: **move it off this machine** (USB stick / password manager) and delete it here. Without it no backup can be read.
- Restore: `pnpm backup:restore backups/<file>.gpg <private-key.asc>`: restores into a NEW database `labledger_restored` unless you name `labledger` and type `replace`. It decrypts first, so a wrong key never drops anything.

## Before going live (in addition to docs/product.md)

- [ ] HTTPS everywhere (HSTS is already sent in production; `secure` cookies already on in production)
- [ ] Reverse proxy (nginx/Caddy) that OVERWRITES `X-Real-IP` / `X-Forwarded-For`, then set `TRUST_PROXY=1`. Until then the IP in the audit log and the per-IP login limit are best-effort (a client can fake the header). Per-account limits don't depend on it.
- [ ] More than one app server → move rate-limit counters to Redis/Upstash (they're in memory now)
- [ ] Set `BACKUP_OFFSITE` (another disk or `user@host:/path`), move the backup private key off the server, do one restore drill
- [ ] `loginctl enable-linger $USER` so the backup timer runs even when nobody is logged in (or run it as a system service on the server)
- [ ] New random passwords for all three database logins on the server; `.env` never in git
- [ ] Remove demo accounts and seed data
