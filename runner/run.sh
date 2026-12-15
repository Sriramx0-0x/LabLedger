#!/bin/sh
# Runs INSIDE the sandbox. /job is read-only (main.c, tests/NNN.in); /work is a small tmpfs.
# Prints one line per step, payloads base64-encoded so a program's own output can't fake a line:
#   COMPILE ok|fail <compiler messages>
#   TEST <name> <exit code> <stdout> <stderr>
set -u
TL="${TL:-2}"
export TMPDIR=/work
cd /work || exit 70

if gcc -std=c17 -O2 -Wall -Wextra -pipe -o /work/a.out /job/main.c -lm >/work/cc.log 2>&1; then
  status=ok
else
  status=fail
fi
printf 'COMPILE %s %s\n' "$status" "$(head -c 8000 /work/cc.log | base64 -w0)"
[ "$status" = ok ] || exit 0

for f in /job/tests/*.in; do
  [ -e "$f" ] || break
  n=$(basename "$f" .in)
  # Its own process group (setsid), so everything it forks can be killed afterwards: leftover
  # children would otherwise hold the process limit and stop this script reporting the result.
  # TERM after TL seconds, KILL one second later if the program ignores it.
  setsid sh -c 'echo $$ >/work/pg; exec timeout -k 1 "$TL" /work/a.out' <"$f" >/work/out 2>/work/err
  code=$?
  read -r pg </work/pg && kill -KILL -- "-$pg" 2>/dev/null
  sleep 0.05
  printf 'TEST %s %s %s %s\n' "$n" "$code" "$(head -c 65536 /work/out | base64 -w0)" "$(head -c 4000 /work/err | base64 -w0)"
  rm -f /work/out /work/err
done
