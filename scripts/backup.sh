#!/usr/bin/env bash
# Encrypted database backup.   pnpm backup
#
#   1. pg_dump the whole database (custom format: compressed, restorable table by table)
#   2. RESTORE TEST: load that dump into a throwaway database and compare row counts
#      with the live one. A backup that was never restored is only a hope.
#   3. encrypt it with the PUBLIC key in ops/backup-public.asc. This machine can
#      lock backups but not unlock them: the private key lives off this machine.
#   4. keep the newest $KEEP here, and copy to $BACKUP_OFFSITE (another disk or
#      machine) if set. One copy on the same disk as the database isn't a backup.
#
# Config (env or .env): BACKUP_OFFSITE=/run/media/usb/labledger  or  user@host:/path
set -euo pipefail
cd "$(dirname "$0")/.."

CONTAINER=labledger-db
DB=labledger
DBUSER=labledger
KEEP=8 # 8 weekly backups = 2 months
PUBKEY=ops/backup-public.asc
OUT=backups
[[ -f .env ]] && BACKUP_OFFSITE="${BACKUP_OFFSITE:-$(grep -E '^BACKUP_OFFSITE=' .env | cut -d= -f2- | tr -d '"' || true)}"

[[ -f "$PUBKEY" ]] || { echo "✗ missing $PUBKEY (run: pnpm backup:keygen)" >&2; exit 1; }
podman start "$CONTAINER" >/dev/null

mkdir -p "$OUT"
chmod 700 "$OUT"
stamp=$(date +%Y-%m-%d_%H%M)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"; podman exec "$CONTAINER" dropdb -U "$DBUSER" --if-exists labledger_restore_test >/dev/null 2>&1 || true' EXIT

echo "▸ dump"
podman exec "$CONTAINER" pg_dump -U "$DBUSER" -d "$DB" --format=custom --no-owner >"$tmp/db.dump"

echo "▸ restore test"
podman exec "$CONTAINER" dropdb -U "$DBUSER" --if-exists labledger_restore_test
podman exec "$CONTAINER" createdb -U "$DBUSER" labledger_restore_test
podman exec -i "$CONTAINER" pg_restore -U "$DBUSER" -d labledger_restore_test --no-owner --exit-on-error <"$tmp/db.dump"
count_sql="SELECT string_agg(t || '=' || n, ' ' ORDER BY t) FROM (
  SELECT 'User' t, count(*) n FROM \"User\" UNION ALL SELECT 'Student', count(*) FROM \"Student\"
  UNION ALL SELECT 'LabSession', count(*) FROM \"LabSession\" UNION ALL SELECT 'LabEntry', count(*) FROM \"LabEntry\"
  UNION ALL SELECT 'MarkEdit', count(*) FROM \"MarkEdit\" UNION ALL SELECT 'AuditEvent', count(*) FROM \"AuditEvent\") x"
live=$(podman exec "$CONTAINER" psql -U "$DBUSER" -d "$DB" -tAc "$count_sql")
restored=$(podman exec "$CONTAINER" psql -U "$DBUSER" -d labledger_restore_test -tAc "$count_sql")
if [[ "$live" != "$restored" ]]; then
  echo "✗ restore test FAILED: live [$live] vs restored [$restored]" >&2
  exit 1
fi
echo "  ✓ restored copy matches: $restored"

echo "▸ encrypt"
file="$OUT/labledger-$stamp.dump.gpg"
gpg --batch --yes --quiet --trust-model always --recipient-file "$PUBKEY" --output "$file" --encrypt "$tmp/db.dump"
chmod 600 "$file"
(cd "$OUT" && sha256sum "$(basename "$file")" >"$(basename "$file").sha256")
echo "  ✓ $file ($(du -h "$file" | cut -f1))"

echo "▸ keep newest $KEEP"
ls -1t "$OUT"/labledger-*.dump.gpg | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old" "$old.sha256"; done

if [[ -n "${BACKUP_OFFSITE:-}" ]]; then
  echo "▸ off-site copy → $BACKUP_OFFSITE"
  rsync -a --chmod=F600 "$file" "$file.sha256" "$BACKUP_OFFSITE/"
  echo "  ✓ copied"
else
  echo "⚠ BACKUP_OFFSITE is not set: this backup is only on THIS disk. Set it in .env (a USB drive or another machine)." >&2
fi
echo "✓ backup done"
