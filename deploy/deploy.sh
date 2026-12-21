#!/bin/bash
# Copies the last commit to the server, builds it there and restarts the app.
. "$(dirname "$0")/lib.sh"

[ -z "$(git status --porcelain)" ] || echo "Note: uncommitted changes are not deployed."
echo "Deploying $(git log -1 --format='%h %s') to $HOST"

git archive HEAD | remote '
  set -eu
  [ -f ~/vocab-coach.env ] || { echo "Run deploy/configure.sh first" >&2; exit 1; }
  rm -rf ~/app.new && mkdir ~/app.new && tar -x -C ~/app.new
  rm -rf ~/app.old
  [ ! -d ~/app ] || mv ~/app ~/app.old
  mv ~/app.new ~/app
  cd ~/app/deploy
  docker compose --env-file ~/vocab-coach.env up -d --build --remove-orphans
  docker image prune -f >/dev/null
'

SITE=$(remote 'sed -n "s/^SITE_ADDRESS=//p" ~/vocab-coach.env')
echo "Waiting for https://$SITE"
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://$SITE/api/health" 2>/dev/null; then
    echo
    echo "Live: https://$SITE"
    exit 0
  fi
  sleep 3
done
echo "Not healthy yet. Logs:" >&2
remote 'cd ~/app/deploy && docker compose --env-file ~/vocab-coach.env logs --tail 40' >&2
exit 1
