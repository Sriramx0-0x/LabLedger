# LabLedger

Lab attendance and marks, entered once. Students scan the lab's QR, photograph their graded record and test paper, and the marks land in the teacher's ledger.

Stack: Next.js 15 (Node) · TypeScript · shadcn/ui · Tailwind 4 · Prisma · PostgreSQL · Framer Motion / GSAP / Lenis · Claude vision for reading marks.

## First-time setup
```bash
cp .env.example .env && chmod 600 .env   # fill in SESSION_SECRET (openssl rand -hex 32) and your own database passwords
pnpm install
# 127.0.0.1 matters: without it, everyone on your Wi-Fi can reach the database
podman run -d --name labledger-db -e POSTGRES_USER=labledger -e POSTGRES_PASSWORD='<the one in DATABASE_OWNER_URL>' \
  -e POSTGRES_DB=labledger -p 127.0.0.1:5432:5432 -v labledger-pgdata:/var/lib/postgresql/data docker.io/library/postgres:17-alpine
pnpm db:push && pnpm db:seed  # tables + security rules, then demo data
pnpm runner:build             # only for the C code runner (podman gcc sandbox image)
```

## Start (laptop + phone)
Every time you start work (the database container does not start by itself after a reboot):
```bash
pnpm db:up                    # start Postgres (= podman start labledger-db)
pnpm dev                      # start the site; prints the laptop and phone URLs
```
`pnpm dev` (same as `pnpm dev:lan`) runs `scripts/dev-lan.sh`. It works on any network:
- listens on every interface (`0.0.0.0`), so phones on the same Wi-Fi can reach it;
- serves HTTPS, which phones need for the camera (QR scan, photos);
- remakes the self-signed certificate when the laptop's IP changes, and `next.config.ts` allows whatever IP the laptop has now.

Open `https://localhost:3000` on the laptop and the printed `https://<LAN-IP>:3000` on the phone. Each device shows a certificate warning once: tap **Advanced → Proceed** (Chrome) or **Show details → visit this website** (Safari). Open the teacher screen on the LAN address too, so its QR code points at an address phones can reach.

Stop the server with `Ctrl+C`. To use another port: `PORT=3001 pnpm dev`.

### Phone can't open it?
1. **Same network?** Phone and laptop must be on the same Wi-Fi.
2. **College or public Wi-Fi blocks it.** Many such networks use *client isolation*: devices reach the internet but not each other. Code can't change that. Turn on the **phone's hotspot**, connect the laptop to it, run `pnpm dev` again and open the new printed address (any home router also works).
3. **New address after switching networks:** stop the server and start it again, so it prints and certifies the new IP.
4. **Firewall (Fedora):** `firewall-cmd --list-ports` should include 3000 (or a range covering it). If not: `sudo firewall-cmd --add-port=3000/tcp --permanent && sudo firewall-cmd --reload`.
5. **"Port 3000 is already in use":** an older server is still running. Stop it with `Ctrl+C` in its terminal, or find it with `ss -ltnp | grep 3000`.

## Database
| Command | What it does |
|---|---|
| `pnpm db:up` | start the Postgres container |
| `podman stop labledger-db` | stop it |
| `pnpm db:push` | apply `prisma/schema.prisma` changes + the SQL security rules (roles, audit triggers, row-level security) |
| `pnpm db:seed` | add the demo data |
| `pnpm db:reset` | **wipe everything** and rebuild: drop all tables, push the schema, reapply the SQL rules, reseed |
| `pnpm db:sql` | reapply only the SQL security rules |
| `pnpm db:studio` | browse and edit rows in the browser (Prisma Studio) |

Reset the database to fresh demo data (deletes every attendance record, mark and upload in the local DB):
```bash
pnpm db:up && pnpm db:reset
```
If login fails with "Can't reach database server at localhost:5432", the container is stopped: run `pnpm db:up`.

Demo logins (remove before launch): teacher `teacher@labledger.dev` / `teacher123`, student `1LL26CS001` / `student123`.

## Other commands
| Command | What it does |
|---|---|
| `pnpm build && pnpm start` | production build and server (no phone HTTPS; for checking the real build) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format` | TypeScript check / Biome lint / Biome auto-format |
| `pnpm test:unit` | unit tests (Vitest) |
| `pnpm test:authz` | permission tests against the real database (needs `pnpm db:up`) |
| `pnpm test:visual` | screenshot tests (Playwright; starts its own dev server) |
| `pnpm test:visual:update` | accept new screenshots after an intended visual change |
| `pnpm runner:build` | rebuild the C runner sandbox image |
| `pnpm account:password <login id>` | give someone a new temporary password (they must replace it at the next sign-in) |
| `pnpm secrets` | look for keys and passwords in what is staged (every checkpoint does this too) |
| `pnpm golive:check` | before real use: fails while any demo account, student or password is left |
| `pnpm checkpoint "msg"` | typecheck + lint + visual tests, then commit |

Backups run on the hosting server, not this laptop: see `docs/` and `scripts/backup*.sh`.

## More docs
See `docs/product.md` for product decisions, IA and the go-live checklist.
