#!/bin/bash
# Writes the secrets to ~/vocab-coach.env on the server. Run it yourself, in your own terminal.
# Run it again to change the key or the address; the database and app passwords are kept.
. "$(dirname "$0")/lib.sh"

DEFAULT_SITE="${HOST//./-}.sslip.io"
read -rp "Web address [$DEFAULT_SITE]: " SITE
read -rsp "Claude API key (hidden): " API_KEY
echo
[[ "$API_KEY" == sk-ant-* ]] || { echo "That doesn't look like a Claude API key" >&2; exit 1; }

# Sent over stdin, so the key never shows up in a process list or the shell history
printf '%s\n%s\n' "${SITE:-$DEFAULT_SITE}" "$API_KEY" | remote '
  set -eu
  umask 077
  f=~/vocab-coach.env
  read -r site
  read -r key
  old() { [ -f "$f" ] && sed -n "s/^$1=//p" "$f" || true; }
  db=$(old POSTGRES_PASSWORD); app=$(old APP_PASSWORD)
  new=${app:+no}
  [ -n "$db" ] || db=$(openssl rand -hex 24)
  [ -n "$app" ] || app=$(openssl rand -hex 16)
  printf "SITE_ADDRESS=%s\nANTHROPIC_API_KEY=%s\nPOSTGRES_PASSWORD=%s\nAPP_PASSWORD=%s\n" \
    "$site" "$key" "$db" "$app" > "$f.tmp"
  mv "$f.tmp" "$f"
  echo "Saved. Address: https://$site"
  [ "$new" = no ] || echo "App password (save it in your password manager): $app"
'
