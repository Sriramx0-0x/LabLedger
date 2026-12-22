#!/usr/bin/env bash
# Dev server reachable from this laptop AND phones on the same network, on any network.
# The laptop's LAN IP changes with every Wi-Fi, so on each start we:
#   1. read the current IPv4 addresses,
#   2. remake the self-signed HTTPS cert if one of them is missing from it (phones need HTTPS for the camera),
#   3. print the URLs to open, then start Next on 0.0.0.0 (every interface).
# next.config.ts reads the same addresses for allowedDevOrigins.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-3000}"
CERT=certificates/dev-cert.pem
KEY=certificates/dev-key.pem
IPS=$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9.]+$' || true)

if ss -ltn "sport = :$PORT" | grep -q LISTEN; then
  echo "Port $PORT is already in use: a dev server is probably still running. Stop it first (Ctrl+C in its terminal)." >&2
  exit 1
fi

sans="DNS:localhost,IP:127.0.0.1"
for ip in $IPS; do sans+=",IP:$ip"; done

missing=0
[[ -f $CERT && -f $KEY ]] || missing=1
for ip in $IPS; do
  [[ $missing == 1 ]] && break
  openssl x509 -in "$CERT" -noout -ext subjectAltName 2>/dev/null | grep -q "IP Address:$ip\b" || missing=1
done
if [[ $missing == 1 ]]; then
  echo "New network address: making a fresh dev certificate for $sans"
  mkdir -p certificates
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=LabLedger dev" \
    -keyout "$KEY" -out "$CERT" -addext "subjectAltName=$sans" 2>/dev/null
  chmod 600 "$KEY"
fi

echo
echo "  Laptop:  https://localhost:$PORT"
for ip in $IPS; do echo "  Phone:   https://$ip:$PORT   (same Wi-Fi; accept the certificate warning once)"; done
[[ -z $IPS ]] && echo "  No network address: connect to Wi-Fi or a hotspot for phone access."
echo

exec next dev -H 0.0.0.0 -p "$PORT" --experimental-https --experimental-https-key "$KEY" --experimental-https-cert "$CERT"
