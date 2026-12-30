# Deployment

VMark runs as one Node.js process that serves the API and the console. It needs
Node.js 24 (recommended), or Node.js 22.13+ where `node:sqlite` is available
without a flag, and a writable directory for the SQLite database.

## Configuration

Environment variables are read from the process, not from a `.env` file. With
Docker Compose use `env_file`, with systemd use `EnvironmentFile`, or start the
server with `node --env-file=.env packages/server/dist/main.js`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | unset | Set to `production` in production. Enables secret checks and HSTS. |
| `VW_PORT` | `4000` | HTTP port. |
| `VW_JWT_SECRET` | dev fallback | Access token signing secret, at least 32 characters. |
| `VW_KEY_ENCRYPTION_SECRET` | dev fallback | Seals verification keys at rest, at least 32 characters. |
| `VW_DB_PATH` | `./data/vmark.db` | SQLite database file. |
| `VW_ACTIVATION_TTL` | `900` | Seat lease seconds without a heartbeat. |
| `VW_STATUS_LIST_TTL` | `604800` | Lifetime of a signed revocation status list. |
| `VW_PASSWORD_RESET_TTL` | `3600` | Lifetime of an admin issued password reset link. |
| `VW_AUDIT_RETENTION_DAYS` | `180` | Days of audit history kept. `0` keeps entries forever. |
| `VW_REQUIRE_SECRETS` | `true` in production | Refuse to start without strong secrets. |
| `VW_TRUST_PROXY` | `false` | Trust `X-Forwarded-For` from a reverse proxy. |
| `VW_CORS_ORIGINS` | empty | Comma separated browser origins. Empty keeps the API same-origin only. |
| `VW_BACKUP_DIR` | `./data/backups` | Backup output directory for `npm run backup`. |
| `VW_BACKUP_KEEP_DAYS` | `14` | Backups older than this are removed. |

Generate secrets with `openssl rand -base64 48` or:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

In production the server exits when either secret is missing or shorter than 32
characters.

## Docker Compose

```bash
cp .env.example .env
# edit .env and set VW_JWT_SECRET, VW_KEY_ENCRYPTION_SECRET and your domain
docker compose up -d --build
```

The database lives in the `vmark-data` volume. Put a TLS terminating proxy in
front of it; do not expose port 4000 directly to the internet.

## Bare metal

```bash
npm ci
npm run build
npm run build -w @vmark/web
node --env-file=.env packages/server/dist/main.js
```

## Reverse proxy

Terminate TLS at nginx (or another proxy), keep the app on loopback, and set
`VW_TRUST_PROXY=true` so client addresses and rate limits use the real IP.

```nginx
server {
  listen 443 ssl;
  server_name vmark.example.com;

  ssl_certificate     /etc/letsencrypt/live/vmark.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/vmark.example.com/privkey.pem;

  client_max_body_size 25m;

  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

The server already sends `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and, when
`NODE_ENV=production`, `Strict-Transport-Security`.

## Backups

`npm run backup` uses `VACUUM INTO`, so it produces a consistent snapshot even
while the server is running. Backups older than `VW_BACKUP_KEEP_DAYS` are
removed automatically.

```bash
# Docker
docker compose exec vmark node scripts/backup-db.mjs /data/backups

# Bare metal
VW_DB_PATH=/srv/vmark/data/vmark.db npm run backup -- /srv/vmark/backups
```

Schedule the command with cron or a systemd timer and copy snapshots off the
host.

### Restore

1. Stop the server.
2. Delete `vmark.db`, `vmark.db-wal` and `vmark.db-shm`.
3. Copy the chosen snapshot to `VW_DB_PATH`.
4. Start the server again.

## Password resets

VMark does not send email. A workspace owner (or an admin for regular members)
generates a one time reset link from Settings, shares it out of band, and the
link expires after `VW_PASSWORD_RESET_TTL`. Using the link rotates the password
and signs out every existing session for that account.

## Audit retention and signing keys

Audit entries older than `VW_AUDIT_RETENTION_DAYS` are deleted when the server
starts and once a day afterwards. Owners and admins can also purge from the
Audit log screen; every purge writes its own `audit.purged` entry.

Licence signing keys are rotated from the Licenses screen. Rotation retires the
active key and starts signing with a new one. All public keys, retired ones
included, are published at `GET /api/v1/licenses/public-keys`, so ship the whole
key set with your verifier before rotating. Licences signed with a retired key
keep verifying.

## Health and upgrades

- Health check: `curl -fsS http://127.0.0.1:4000/api/v1/health`
- The Docker image declares a `HEALTHCHECK` against the same endpoint.
- Start-up migrations add missing columns and tables automatically, so an
  upgrade is `docker compose up -d --build` (or rebuild and restart).
- Run `npm test` and `npm run test:e2e` before rolling out.

## Security checklist

- [ ] `NODE_ENV=production`
- [ ] Both secrets set to 32+ random characters
- [ ] TLS terminated in front of the app
- [ ] `VW_TRUST_PROXY=true` only when a trusted proxy is present
- [ ] `VW_CORS_ORIGINS` left empty unless a separate console origin is served
- [ ] Backups scheduled and a restore has been tested
- [ ] Port 4000 bound to loopback, not the public interface
