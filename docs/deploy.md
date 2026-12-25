# Deploy (AWS Lightsail)

One small server in Montreal (`ca-central-1`, $7/month plus snapshots) runs three containers: the app
(API + web), Postgres, and Caddy for HTTPS. Only Caddy is reachable from the internet.

```sh
deploy/create-server.sh   # once: creates the server, fixed IP, firewall and daily snapshots
deploy/configure.sh       # asks for the web address and Claude API key, creates the passwords
deploy/deploy.sh          # copies the last commit to the server, builds it and restarts the app
```

Run `deploy/deploy.sh` again for every update. New migrations are applied when the app starts.

- **Address:** without a domain, use the default `<ip>.sslip.io`. For your own domain, point an A record at
  the server's IP and run `configure.sh` and `deploy.sh` again.
- **API key:** create a separate key for the server and set a monthly spend limit in the Claude Console.
- **Limit:** `EXPLAIN_DAILY_LIMIT` in `~/vocab-coach.env` on the server (default 50 in any 24 hours).
- **App password:** also in that file. Changing it and redeploying logs every device out.

```sh
# connect to the server
. deploy/server.env && ssh -i ~/.ssh/vocab-coach ubuntu@$HOST
# then, on the server
cd ~/app/deploy
docker compose --env-file ~/vocab-coach.env logs --tail 100 app
docker compose --env-file ~/vocab-coach.env exec -T db pg_dump -U vocab vocab_coach > ~/backup.sql
```
