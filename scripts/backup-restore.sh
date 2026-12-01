#!/usr/bin/env bash
# Restore a backup.   pnpm backup:restore <backups/labledger-….dump.gpg> <private-key.asc> [target-db]
#
# target-db defaults to "labledger_restored" (a NEW database), so trying a restore
# never touches the live data. To really replace the live database, stop the app,
# pass "labledger" as target-db, and confirm.
set -euo pipefail
cd "$(dirname "$0")/.."
file=${1:?backup file}; key=${2:?private key file}; target=${3:-labledger_restored}
CONTAINER=labledger-db; DBUSER=labledger

(cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256") || { echo "✗ checksum mismatch: file damaged or altered" >&2; exit 1; }

home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
export GNUPGHOME="$home"
gpg --batch --quiet --import "$key"

# Decrypt FIRST, into a private temp file. Only touch any database once this has worked:
# a wrong key must never leave you with a dropped database and nothing to put back.
dump="$home/db.dump"
if ! gpg --batch --quiet --output "$dump" --decrypt "$file" 2>"$home/gpg.err"; then
  echo "✗ can't decrypt: is that the right private key? ($(tail -1 "$home/gpg.err"))" >&2
  exit 1
fi

if [[ "$target" == "labledger" ]]; then
  read -r -p "This REPLACES the live database. Type 'replace' to go on: " ok
  [[ "$ok" == "replace" ]] || exit 1
fi
podman start "$CONTAINER" >/dev/null
podman exec "$CONTAINER" dropdb -U "$DBUSER" --if-exists "$target"
podman exec "$CONTAINER" createdb -U "$DBUSER" "$target"
podman exec -i "$CONTAINER" pg_restore -U "$DBUSER" -d "$target" --no-owner --exit-on-error <"$dump"
echo "✓ restored into database \"$target\""
