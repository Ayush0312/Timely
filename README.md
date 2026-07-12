# Timely

A simple, premium time-tracking app for employees and teams. Log a client, a task and how long it took — get clean insights, team reporting and CSV exports in return.

Built with Node.js + Express, using Node's built-in `node:sqlite` — no database server, no ORM, no build step.

## Features

- **Simple logging** — client, task, duration (e.g. `1h 30m`, `90`, `1.5h`). No start/stop timers.
- **Premium dashboard** — animated landing page with a time-aware greeting, live clock, and a 7-day sparkline.
- **Insights** — browse your history by year, month or week with an interactive chart (hover tooltips, average line, client/task breakdowns).
- **Roles** — Employee → Team Lead → Manager → Super Admin, with permissions flowing downward. One employee can belong to multiple teams.
- **Team & Organization dashboards** — the same navigable charts, scoped to a team or the whole company.
- **Users directory** — searchable, filterable staff directory for managers and above.
- **CSV export** — total duration per task, grouped by employee. Leads export their team (or one employee); managers/super admins export everyone.
- **Roles & permissions matrix** — a super admin can toggle which sections each role can see, without touching code.
- **Branding** — custom app name and logo, shown across the app.
- **Activity log** — every login, change and export, searchable and paginated, downloadable as CSV.
- **Feedback** — anyone can send an improvement or issue report from inside the app.
- **Dark / light theme**, with a toggle that remembers your choice.

## Getting started

```bash
npm install
npm start
```

The app runs at **http://localhost:3000**.

On first run it seeds one login:

```
username: admin
password: admin123   (Super Admin — change this immediately)
```

### Demo data

`seed.js` wipes the database and fills it with sample users, teams and months of entries — useful for trying out the dashboards and charts:

```bash
node seed.js
```

⚠️ This **replaces** any existing data. Don't run it against a database you care about.

## Docker (production, with HTTPS)

The compose stack runs the app behind an **nginx TLS reverse proxy** — the app itself is not exposed to the host; only nginx listens on ports 80/443.

```bash
cp .env.example .env
# generate a session secret: openssl rand -hex 32  → paste into .env
./nginx/gen-selfsigned.sh        # test certificate; replace with real certs for production
docker compose up --build -d
```

Then open **https://localhost** (HTTP on port 80 redirects to HTTPS).

For production, replace `nginx/certs/fullchain.pem` and `nginx/certs/privkey.pem` with real certificates (e.g. Let's Encrypt) and set your domain as `server_name` in `nginx/nginx.conf`.

What the stack gives you:

- **TLS 1.2/1.3 only**, modern ciphers, HSTS, HTTP→HTTPS redirect, hidden server version.
- **nginx rate limit** on `/login` (30 req/min per IP) in front of the app's own limiter (20 attempts / 10 min per IP).
- App container runs as a **non-root user** with a health check and `no-new-privileges`; the SQLite database lives on a named volume (`DB_PATH=/app/data/data.sqlite`) so data survives rebuilds.
- `TRUST_PROXY=1` is set so session cookies carry the `Secure` flag behind TLS.
- **`SESSION_SECRET`** — set it in `.env`; without it a random secret is generated per boot and all sessions reset on restart.
- Sessions are stored in SQLite (not in memory), session IDs rotate on login, and security headers (CSP, nosniff, frame-ancestors, referrer-policy) are set on every response.
- **Default login** — change the seeded `admin` password immediately (sidebar → your name → *Change password*). Admins can reset any user's password from **Manage**.

## Project structure

```
src/
  server.js   routes
  auth.js     roles, permissions, session/visibility rules
  db.js       schema, migrations, queries
  stats.js    duration parsing, chart data, breakdowns, exports
  views.js    server-rendered HTML (no client framework)
public/
  style.css   theming (light/dark), layout, animations
seed.js       optional demo-data generator
```

## Tech stack

- Node.js (Express 5, express-session)
- `node:sqlite` (no native dependencies)
- Server-rendered HTML with vanilla JS — no client build step

## License

Apache-2.0 — see [LICENSE](LICENSE).

---

Developed by **Ayush Singh**
