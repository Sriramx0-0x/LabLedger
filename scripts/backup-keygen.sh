#!/usr/bin/env bash
# One-time: make the backup key pair.   pnpm backup:keygen
#   ops/backup-public.asc      PUBLIC key: encrypts backups. Safe to commit.
#   secrets/backup-private.asc PRIVATE key: the only way to read a backup.
#                              Move it OFF this machine (USB stick / password manager),
#                              then delete it here. Lose it = backups are unreadable.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f ops/backup-public.asc ]] && { echo "✗ ops/backup-public.asc already exists; not overwriting" >&2; exit 1; }
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
export GNUPGHOME="$home"
gpg --batch --quiet --pinentry-mode loopback --passphrase '' --quick-gen-key "LabLedger backups" future-default default never
fpr=$(gpg --list-keys --with-colons | awk -F: '/^fpr/ {print $10; exit}')
mkdir -p ops secrets
chmod 700 secrets
gpg --armor --export "$fpr" >ops/backup-public.asc
(umask 077 && gpg --armor --pinentry-mode loopback --passphrase '' --export-secret-keys "$fpr" >secrets/backup-private.asc)
echo "✓ public key  → ops/backup-public.asc"
echo "✓ PRIVATE key → secrets/backup-private.asc   ← move this off the machine, then delete it here"
