# LabLedger

Lab attendance and marks, entered once. Students scan the lab's QR, photograph their graded record and test paper, and the marks land in the teacher's ledger.

Stack: Next.js 15 (Node) · TypeScript · shadcn/ui · Tailwind 4 · Prisma · PostgreSQL · Framer Motion / GSAP / Lenis · Claude vision for reading marks.

## Run locally
```bash
cp .env.example .env          # set SESSION_SECRET (openssl rand -hex 32)
pnpm install
pnpm db:up                    # podman container "labledger-db" (Postgres 17)
pnpm db:push && pnpm db:seed  # schema + demo data
pnpm dev                      # http://localhost:3000
```
Phones need HTTPS for the camera: `pnpm dev:lan`, then open `https://<your-LAN-IP>:3000` on the lab PC so the QR points there.

First-time DB container:
```bash
podman run -d --name labledger-db -e POSTGRES_USER=labledger -e POSTGRES_PASSWORD=labledger_dev \
  -e POSTGRES_DB=labledger -p 5432:5432 -v labledger-pgdata:/var/lib/postgresql/data docker.io/library/postgres:17-alpine
```

Demo logins (remove before launch): teacher `teacher@labledger.dev` / `teacher123`, student `1LL26CS001` / `student123`.

## Checkpoints
```bash
pnpm checkpoint "what changed"   # typecheck + lint + visual regression → commit
```
See `docs/product.md` for product decisions, IA and the go-live checklist.
