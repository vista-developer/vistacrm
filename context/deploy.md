# Deploy runbook: Hostinger VPS

| | |
| --- | --- |
| VPS | `srv617319.hstgr.cloud`, 88.222.213.99, Ubuntu 24.04, KVM 4, Mumbai (India) |
| App | https://vgcgcrm.vistataxation.com → `vgcgcrm-client:3000` |
| API | https://vgcgcrm-api.vistataxation.com → `vgcgcrm-server:8000` |
| Folder on the VPS | `/opt/vgcgcrm` (a clone of this repo) |
| Compose project | `vgcgcrm` (containers `vgcgcrm-postgres`, `vgcgcrm-server`, `vgcgcrm-client`) |
| Volumes | `vgcgcrm_postgres_data` (database), `vgcgcrm_uploads_data` (`/app/private-uploads`) |
| Proxy | the existing Nginx Proxy Manager (ports 80/81/443), reaching containers over the external `proxy` network. No host port is published. |

Other projects on this VPS (bizcentre, nginx-proxy-manager, the stopped vistahr and traefik3) are not touched by any command here. Always run compose from `/opt/vgcgcrm`.

Hostinger's Docker API cannot build images (`build:` is refused), so builds run on the VPS over SSH, the same way bizcentre is built.

## First deploy

```bash
ssh root@88.222.213.99
docker network inspect proxy >/dev/null   # must exist (NPM's shared network)
git clone -b feature/crm-phases-1-4 <repo-url> /opt/vgcgcrm
cd /opt/vgcgcrm
cp deploy/env.production.example .env && chmod 600 .env
nano .env                                  # fill in real values; generate secrets with openssl
docker compose build
docker compose up -d                       # the server runs `prisma migrate deploy` before it starts
docker compose ps                          # server should become "healthy"
docker compose logs -f server              # look for env errors ("Invalid environment: ...")
```

Empty database: seed once (company, built-in roles, admin, settings; no dev data in production). Fill the `SEED_*` values in `.env` first, recreate the server so it sees them, then:

```bash
docker compose up -d server
docker compose exec server npx prisma db seed
# then blank the SEED_* lines in .env and: docker compose up -d server
```

In Nginx Proxy Manager, on both proxy hosts: SSL tab → request a Let's Encrypt certificate, Force SSL, HTTP/2. On the API host, also turn on **Websockets Support**: it is required for live notifications (Socket.IO at `wss://<api-host>/socket.io/`). Socket.IO pings every 25 seconds, inside Nginx Proxy Manager's default 60 second read timeout, so no custom Nginx config is needed. The app host needs no websockets.

### Browser push keys (VAPID)

Push is optional: with the three `VAPID_*` variables empty, push is off and everything else, including live notices, still works. To turn it on, generate the keys once on the VPS:

```bash
docker compose run --rm --no-deps server npx web-push generate-vapid-keys
```

Paste the public key, the private key and a subject (`mailto:you@example.com` or an `https://` URL) into `.env` as `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (all three or none), then `docker compose up -d server`. No client rebuild is needed: the browser reads the public key from the API. Changing the keys later turns push off on every device until it is turned on again (silently where the browser permission is still granted). Keep the private key out of git and chat.

## Update

```bash
cd /opt/vgcgcrm
git pull
docker compose build
docker compose up -d        # migrations apply on start
docker image prune -f       # optional: drop dangling old images
```

A change to the API host means rebuilding the client (`NEXT_PUBLIC_API_BASE_URL` is baked in at build time).

## Logs and status

```bash
docker compose ps
docker compose logs --tail=200 server
docker compose logs --tail=200 client
docker compose logs -f server | grep -i "pdf\|error"
```

Hostinger panel → VPS → Docker Manager also shows the `vgcgcrm` project and its logs.

## Backup

Database (custom format) plus uploads, into `/root/backups/vgcgcrm`:

```bash
mkdir -p /root/backups/vgcgcrm && cd /root/backups/vgcgcrm
STAMP=$(date +%F_%H%M)
docker exec vgcgcrm-postgres pg_dump -U vistacrm -d vistacrm -Fc -f /tmp/vistacrm.dump
docker cp vgcgcrm-postgres:/tmp/vistacrm.dump ./vistacrm_$STAMP.dump
docker exec vgcgcrm-postgres rm /tmp/vistacrm.dump
docker run --rm -v vgcgcrm_uploads_data:/data:ro -v "$PWD":/out alpine \
  tar -czf /out/uploads_$STAMP.tar.gz -C /data .
find /root/backups/vgcgcrm -type f -mtime +14 -delete    # keep 14 days
```

Put those lines in `/root/backups/vgcgcrm-backup.sh` and schedule nightly with `crontab -e`:
`30 2 * * * /bin/bash /root/backups/vgcgcrm-backup.sh >> /root/backups/vgcgcrm.log 2>&1`.
Copy backups off the VPS now and then (`scp` to a laptop), and keep the filled `.env` somewhere safe: without `LINK_SECRET` and `INTEGRATIONS_ENCRYPTION_KEY` the restored data loses its sent links and Facebook tokens.

## Restore

```bash
cd /opt/vgcgcrm
docker compose stop server
docker cp ./vistacrm_<stamp>.dump vgcgcrm-postgres:/tmp/restore.dump
docker exec vgcgcrm-postgres pg_restore -U vistacrm -d vistacrm --clean --if-exists --no-owner /tmp/restore.dump
docker exec vgcgcrm-postgres rm /tmp/restore.dump
docker run --rm -v vgcgcrm_uploads_data:/data -v "$PWD":/in alpine \
  sh -c "tar -xzf /in/uploads_<stamp>.tar.gz -C /data && chown -R 1000:1000 /data"
docker compose start server     # migrate deploy applies anything newer than the dump
```

## Copying the laptop database (one-off)

On the laptop (Postgres 18, database `vistacrm`):

```bash
pg_dump -h localhost -U <local-user> -d vistacrm -Fc --no-owner -f vistacrm.dump
tar -czf uploads.tar.gz -C server/private-uploads .
scp vistacrm.dump uploads.tar.gz root@88.222.213.99:/root/backups/vgcgcrm/
```

Then follow **Restore** (with `RUN_MIGRATIONS=true` the server applies any migration the laptop lacked). Users keep their laptop passwords. Running the seed afterwards is safe: it skips the existing company and admin, only adds missing built-in rows, and never adds dev data in production (`NODE_ENV=production`). It still needs the `SEED_*` values in `.env`.

Note: the laptop data includes dev sample records, real-looking contact emails and live reminder rules. With SMTP set, the reminder timers will send emails to those contacts. For a test copy, use a test SMTP inbox (e.g. Mailtrap) or check the contacts' addresses first.

## Clean install later (wipes all data)

This deletes the database and every uploaded file. Take a backup first.

```bash
cd /opt/vgcgcrm
docker compose down                      # stops and removes the containers, keeps volumes
docker volume rm vgcgcrm_postgres_data vgcgcrm_uploads_data
docker compose up -d                     # empty database, migrations apply on start
docker compose exec server npx prisma db seed
```

## Never on production

`prisma migrate reset`, `prisma db push`, `prisma migrate dev`, `docker compose down -v` (deletes the volumes), `docker volume rm vgcgcrm_*`.
