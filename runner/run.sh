#!/bin/sh
# Runs INSIDE the sandbox. /job is read-only and holds only main.c; /work is a small tmpfs.
#
# The test inputs arrive on standard input, one base64 line each, and the app sends them only after
# it has read the COMPILE line. So the compiler can't be tricked into showing one: an #include or
# .incbin of a hidden input finds nothing, because the input isn't in the container yet.
#
# Prints one line per step, payloads base64-encoded so a program's own output can't fake a line:
#   COMPILE ok|fail <compiler messages>
#   TEST <name> <exit code> <stdout> <stderr>
set -u
TL="${TL:-2}"
export TMPDIR=/work
cd /work || exit 70

if timeout -k 1 10 gcc -std=c17 -O2 -Wall -Wextra -pipe -o /work/a.out /job/main.c -lm </dev/null >/work/cc.log 2>&1; then
  status=ok
else
  status=fail
fi
printf 'COMPILE %s %s\n' "$status" "$(head -c 8000 /work/cc.log | base64 -w0)"
[ "$status" = ok ] || exit 0

i=0
while read -r input; do
  n=$(printf %03d "$i")
  i=$((i + 1))
  printf %s "$input" | base64 -d >/work/in
  # Its own process group (setsid), so everything it forks can be killed afterwards: leftover
  # children would otherwise hold the process limit and stop this script reporting the result.
  # TERM after TL seconds, KILL one second later if the program ignores it.
  setsid sh -c 'echo $$ >/work/pg; exec timeout -k 1 "$TL" /work/a.out' </work/in >/work/out 2>/work/err
  code=$?
  read -r pg </work/pg && kill -KILL -- "-$pg" 2>/dev/null
  sleep 0.05
  printf 'TEST %s %s %s %s\n' "$n" "$code" "$(head -c 65536 /work/out | base64 -w0)" "$(head -c 4000 /work/err | base64 -w0)"
  rm -f /work/in /work/out /work/err
done
