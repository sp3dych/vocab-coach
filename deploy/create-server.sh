#!/bin/bash
# Creates the server on AWS Lightsail in Montreal. Run once. THIS COSTS MONEY: $7/month plus snapshots.
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=vocab-coach
# Lightsail names must be unique across all resource types, not just within one
KEY_NAME="$NAME-key"
IP_NAME="$NAME-ip"
KEY="$HOME/.ssh/$NAME"
ls_() { aws lightsail "$@" --region ca-central-1; }

if ls_ get-instance --instance-name "$NAME" >/dev/null 2>&1; then
  echo "Server $NAME already exists" >&2
  exit 1
fi

# A key just for this server. Lightsail accepts RSA keys only.
[ -f "$KEY" ] || ssh-keygen -q -t rsa -b 4096 -N '' -C "$NAME" -f "$KEY"
ls_ get-key-pair --key-pair-name "$KEY_NAME" >/dev/null 2>&1 ||
  ls_ import-key-pair --key-pair-name "$KEY_NAME" --public-key-base64 "$(cat "$KEY.pub")" >/dev/null

ls_ create-instances --instance-names "$NAME" --availability-zone ca-central-1a \
  --blueprint-id ubuntu_24_04 --bundle-id micro_3_0 --key-pair-name "$KEY_NAME" \
  --user-data "$(cat deploy/server-init.sh)" \
  --add-ons 'addOnType=AutoSnapshot,autoSnapshotAddOnRequest={snapshotTimeOfDay=08:00}' \
  --tags key=project,value="$NAME" >/dev/null

echo "Waiting for the server to start"
until [ "$(ls_ get-instance-state --instance-name "$NAME" --query state.name --output text)" = running ]; do
  sleep 5
done

# A fixed address: free while it is attached to a server
ls_ get-static-ip --static-ip-name "$IP_NAME" >/dev/null 2>&1 ||
  ls_ allocate-static-ip --static-ip-name "$IP_NAME" >/dev/null
ls_ attach-static-ip --static-ip-name "$IP_NAME" --instance-name "$NAME" >/dev/null

# SSH (key only), HTTP (redirects to HTTPS) and HTTPS. Everything else is closed.
ls_ put-instance-public-ports --instance-name "$NAME" --port-infos \
  fromPort=22,toPort=22,protocol=tcp fromPort=80,toPort=80,protocol=tcp \
  fromPort=443,toPort=443,protocol=tcp >/dev/null

HOST=$(ls_ get-static-ip --static-ip-name "$IP_NAME" --query staticIp.ipAddress --output text)
echo "HOST=$HOST" > deploy/server.env
. deploy/lib.sh

echo "Waiting for the setup to finish on $HOST (a few minutes)"
for _ in $(seq 1 90); do
  if remote 'test -f /var/lib/vocab-coach-ready' 2>/dev/null; then
    echo "Ready. Next: deploy/configure.sh, then deploy/deploy.sh"
    exit 0
  fi
  sleep 10
done
echo "Setup did not finish. On the server, see /var/log/cloud-init-output.log" >&2
exit 1
