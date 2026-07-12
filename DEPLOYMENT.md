# Deployment Guide

How to run Timely on a production server with Docker, nginx and HTTPS.

## What you need

- A Linux server (Ubuntu/Debian shown here) with ports **80** and **443** open
- **Docker** with the compose plugin ([install docs](https://docs.docker.com/engine/install/))
- A **domain name** pointing at the server's IP (an `A` record, e.g. `time.example.com`) — required for a real TLS certificate

> **Deploying on an internal company server (not public)?** Steps 1, 2, 4 and 5 are identical — only DNS and the certificate differ. See [Internal (intranet) deployment](#internal-intranet-deployment) below and skip step 3's Let's Encrypt flow.

## 1. Get the code

```bash
git clone https://github.com/Ayush0312/Timely.git
cd Timely
```

## 2. Configure secrets

```bash
cp .env.example .env
openssl rand -hex 32        # copy the output
nano .env                   # paste it: SESSION_SECRET=<output>
```

Without `SESSION_SECRET`, a random secret is generated on every restart and all users get logged out each time the container restarts.

## 3. TLS certificate

**Option A — real certificate (Let's Encrypt, recommended):**

```bash
sudo apt install -y certbot
sudo certbot certonly --standalone -d time.example.com   # port 80 must be free
sudo cp /etc/letsencrypt/live/time.example.com/fullchain.pem nginx/certs/
sudo cp /etc/letsencrypt/live/time.example.com/privkey.pem  nginx/certs/
```

Then set your domain in `nginx/nginx.conf` (both `server` blocks):

```nginx
server_name time.example.com;
```

Certificates expire after ~90 days. Renew with:

```bash
sudo certbot renew --pre-hook "docker compose -f /path/to/Timely/docker-compose.yml stop nginx" \
                   --post-hook "cp /etc/letsencrypt/live/time.example.com/*.pem /path/to/Timely/nginx/certs/ && docker compose -f /path/to/Timely/docker-compose.yml start nginx"
```

(Certbot installs a systemd timer that runs `renew` automatically twice a day — the hooks above make it work with the containerised nginx.)

**Option B — self-signed (testing only, browsers will warn):**

```bash
./nginx/gen-selfsigned.sh
```

## 4. Start

```bash
docker compose up --build -d
docker compose ps        # both services should be Up, app becomes (healthy)
```

Open `https://time.example.com`. HTTP on port 80 redirects to HTTPS automatically. The app itself is not exposed to the internet — only nginx is.

## 5. First login — do this immediately

1. Sign in with the seeded account: **admin / admin123**
2. Click your name in the bottom-left sidebar → **Change password**
3. In **Manage**, create your real teams, designations and users

## Internal (intranet) deployment

Running Timely on a company-internal server that is **not reachable from the internet** uses the exact same compose stack. What changes:

### 1. Network

- Any internal Linux VM with Docker. Ports 80/443 only need to be reachable from the office LAN / VPN.
- Lock it down explicitly (adjust the subnet to yours):

```bash
sudo ufw allow OpenSSH
sudo ufw allow from 10.0.0.0/8 to any port 443 proto tcp
sudo ufw allow from 10.0.0.0/8 to any port 80 proto tcp
sudo ufw enable
```

### 2. Internal DNS

Ask IT to add an internal DNS record, e.g. `timely.corp.local → 10.20.30.40`, and set it as `server_name` in `nginx/nginx.conf`. Without internal DNS, employees can simply use `https://<server-ip>`.

### 3. Certificate (pick one, best first)

- **Company CA** — if IT runs an internal certificate authority (standard in Active Directory shops), request a cert for `timely.corp.local` and place the files in `nginx/certs/` as `fullchain.pem` and `privkey.pem`. Company machines already trust the root → no browser warnings. This is the right choice for a real internal rollout.
- **mkcert** — creates a small local CA you can distribute: `mkcert timely.corp.local 10.20.30.40`, rename the two output files into `nginx/certs/`, and install `mkcert -install`'s root CA on employee machines.
- **Self-signed (quickest)** — include your internal hostname/IP so the cert matches the URL:

  ```bash
  ./nginx/gen-selfsigned.sh timely.corp.local 10.20.30.40
  ```

  Browsers show a warning until users accept it once (or IT distributes the cert to trust stores).
- **Let's Encrypt without exposure** — only if you own a real domain (e.g. `timely.internal.company.com`): the DNS-01 challenge (`certbot certonly --preferred-challenges dns ...`) issues publicly-trusted certs without the server ever being reachable from the internet.

### 4. Everything else is identical

`.env` secret, `docker compose up --build -d`, changing the admin password, updates, backups and monitoring all work exactly as described in the rest of this guide. There is no telemetry and no outbound traffic — the app is fully self-contained, so it runs fine on a network with no internet access at all (build the image somewhere with access, or `docker save`/`docker load` it across).

## Day-2 operations

### Updating to a new version

```bash
git pull
docker compose up --build -d     # data survives — it lives on a named volume
```

### Logs

```bash
docker compose logs -f timetracker   # app
docker compose logs -f nginx         # access / TLS
```

In-app: every login, change and export is in **Logs** (super admin), downloadable as CSV.

### Backups

The database is a single SQLite file on the `timetracker-data` volume. Take a consistent online backup (safe while the app is running, WAL-aware):

```bash
docker compose exec timetracker node -e \
  "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/app/data/data.sqlite').exec(\"VACUUM INTO '/app/data/backup.sqlite'\")"
docker compose cp timetracker:/app/data/backup.sqlite ./backup-$(date +%F).sqlite
docker compose exec timetracker rm /app/data/backup.sqlite
```

Put those three lines in a cron job and ship the file somewhere off the server.

**Restore:** stop the stack, replace the file, start again:

```bash
docker compose down
docker run --rm -v timely_timetracker-data:/data -v "$PWD":/host alpine \
  sh -c "cp /host/backup-YYYY-MM-DD.sqlite /data/data.sqlite && rm -f /data/data.sqlite-wal /data/data.sqlite-shm"
docker compose up -d
```

(The volume is named `<project-folder>_timetracker-data` — check with `docker volume ls`.)

### Health

- `https://your-domain/health` returns `{"status":"ok"}` — point uptime monitoring at it.
- Docker restarts the app automatically on failure (`restart: unless-stopped` + container healthcheck), including after a server reboot as long as the Docker service is enabled: `sudo systemctl enable docker`.

### Firewall (recommended)

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## Environment reference

| Variable | Where | Purpose |
|---|---|---|
| `SESSION_SECRET` | `.env` | Signs session cookies. Required in production. |
| `DB_PATH` | compose file | SQLite location — points at the mounted volume. Don't change unless you know why. |
| `TRUST_PROXY` | compose file | Set (`1`) because nginx terminates TLS in front of the app. |
| `PORT` | app env | App's internal port, default 3000. nginx proxies to it. |

## Security posture (already built in)

- TLS 1.2/1.3 only, HSTS, HTTP→HTTPS redirect, hidden server tokens
- Login rate-limited at nginx (30 req/min/IP) **and** in the app (20 attempts/10 min/IP)
- Sessions in SQLite, IDs rotated at login, `Secure`/`HttpOnly`/`SameSite=Lax` cookies
- CSP + nosniff + frame-ancestors + referrer-policy headers on every response
- App container runs as a non-root user with `no-new-privileges`
- Passwords hashed with scrypt; 8-character minimum enforced

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Browser warns about the certificate | You're on the self-signed cert — complete step 3 option A. |
| Everyone logged out after restart | `SESSION_SECRET` not set in `.env`. |
| `nginx` container restarting | Missing/unreadable certs in `nginx/certs/` — generate or copy them, then `docker compose restart nginx`. |
| Data gone after rebuild | You removed the volume (`docker compose down -v`). Restore from backup; never use `-v` in production. |
| 429 on login | Rate limiter engaged — wait 10 minutes. |
