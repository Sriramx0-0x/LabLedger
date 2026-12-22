#!/usr/bin/env bash
# Checkpoint = a commit you can always roll back to.
# Runs typecheck → lint → visual regression; commits only if all pass.
#
#   pnpm checkpoint "teacher ledger: add trend column"
#
# Roll back to the last good checkpoint:
#   git log --oneline --grep '^checkpoint:'
#   git switch -c rescue <hash>      (or: git reset --hard <hash>)
set -euo pipefail

msg="${1:-}"
if [[ -z "$msg" ]]; then
  echo "usage: pnpm checkpoint \"what changed\"" >&2
  exit 1
fi

echo "▸ typecheck"; pnpm -s typecheck
echo "▸ lint";      pnpm -s lint
echo "▸ unit tests"; pnpm -s test:unit
echo "▸ authorization tests"; pnpm -s test:authz
echo "▸ visual regression"
if ! pnpm -s test:visual; then
  echo
  echo "✗ Screens changed. Open playwright-report/index.html to compare."
  echo "  If the change is intended: pnpm test:visual:update, then run checkpoint again."
  exit 1
fi

git add -A
bash scripts/secret-scan.sh
git commit -m "checkpoint: $msg"
echo "✓ checkpoint saved: $(git rev-parse --short HEAD)"
