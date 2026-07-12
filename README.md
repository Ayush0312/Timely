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

## Docker (production)

```bash
cp .env.example .env
# generate a session secret: openssl rand -hex 32  → paste into .env
docker compose up --build -d
```

The container runs as a non-root user with a health check, and the SQLite database lives on a named volume (`DB_PATH=/app/data/data.sqlite`) so data survives rebuilds and restarts.

Production notes:

- **`SESSION_SECRET`** — set it in `.env`; without it a random secret is generated per boot and all sessions reset on restart.
- **Reverse proxy / HTTPS** — run behind nginx/Caddy for TLS and set `TRUST_PROXY=1` so secure cookies work.
- **Default login** — change the seeded `admin` password immediately.
- Login is rate-limited (20 attempts / 10 min per IP), sessions are stored in SQLite (not in memory), and standard security headers (CSP, nosniff, frame-ancestors, referrer-policy) are set on every response.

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
