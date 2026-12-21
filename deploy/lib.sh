# Shared by configure.sh and deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f deploy/server.env ] || { echo "Missing deploy/server.env (HOST=<server ip>)" >&2; exit 1; }
. deploy/server.env
: "${HOST:?}"
KEY="${SSH_KEY:-$HOME/.ssh/vocab-coach}"

remote() {
  ssh -i "$KEY" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new "ubuntu@$HOST" "$@"
}
