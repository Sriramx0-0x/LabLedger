#!/usr/bin/env bash
# Refuse to commit secrets: looks at what is STAGED (run by checkpoint.sh, or: pnpm secrets).
# Prints file names and the rule, never the match. Git history is public forever, so a secret that
# was pushed must be replaced, not just deleted.
set -euo pipefail
bad=0
report() { [[ -z "$2" ]] || { bad=1; echo "✗ $1:"; sed 's/^/    /' <<<"$2"; } >&2; }

files=$(git diff --cached --name-only --diff-filter=ACMR)
report "file that should never be in git" "$(grep -E '(^|/)(\.env(\..+)?|secrets/.*|uploads/.*|id_(rsa|ed25519)|.*\.(pem|key|p12|pfx|dump))$' <<<"$files" | grep -vE '(^|/)\.env\.example$' || true)"

rule() { report "$1" "$(git grep --cached -lP -e "$2" -- . ':!pnpm-lock.yaml' ':!scripts/secret-scan.sh' || true)"; }
rule "private key" '-----BEGIN [A-Z ]*PRIVATE KEY'
rule "API key" '\b(sk-ant-[\w-]{20,}|AIza[\w-]{35}|gh[pousr]_\w{36,}|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|xox[baprs]-[\w-]{10,})'
rule "random password in a database URL" 'postgres(ql)?://[^:/\s]+:[A-Za-z0-9]{24,}@'
rule "SESSION_SECRET with a value" 'SESSION_SECRET\s*=\s*["'"'"']?[A-Za-z0-9+/=]{32,}'

[[ $bad = 0 ]] || { echo "Nothing was committed. Unstage it (git restore --staged <file>), or fix the rule if it is a false alarm." >&2; exit 1; }
echo "✓ no secrets staged"
