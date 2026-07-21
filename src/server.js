import './boot-tz.js'; // must be first: pins the process timezone to IST before anything else loads
import express from 'express';
import session from 'express-session';
import ExcelJS from 'exceljs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { db, hashPassword, verifyPassword, teamsOfUser, memberIdsOfTeam, setUserTeams, getBrand, getSetting, setSetting, logAudit, searchAudit, countAudit, auditActions, addFeedback, allFeedback, feedbackCount, getRoleFeatures, setRoleFeatures, FEATURES, FEATURE_ROLES, designations, getDesignationRole, syncRoleFromDesignation, getDesignation, deleteEntryById, deleteUserEntries, getEntryById, getPastDaysSetting, setPastDaysSetting, getAssignedByConfig, setAssignedByConfig, assignedByApplies } from './db.js';
import { requireAuth, requireRole, requireFeature, visibleUserIds, assignableRoles, ROLE_LABEL } from './auth.js';
import {
  computeStats, chartFor, yearsWithData, last7, monthWeeks,
  clientBreakdown, taskBreakdown, clientBreakdownRange, taskBreakdownRange,
  knownClients, today, userEntries, entriesRange, parseDuration,
  formatDuration, detailData,
} from './stats.js';
import {
  shell, loginPage, loginSuccessPage, dashboardBody, insightsBody, userDetailBody,
  teamBody, organizationBody, exportBody, adminBody, logsBody, usersBody, feedbackBody, accountBody, errorPage,
} from './views.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
// set TRUST_PROXY=1 when running behind a TLS-terminating reverse proxy (nginx, Caddy, ...)
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  next();
});

app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.static(path.join(dir, '..', 'public')));

// SQLite-backed session store: survives restarts, no MemoryStore leak
class SqliteSessionStore extends session.Store {
  constructor() {
    super();
    db.exec('CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, expire INTEGER NOT NULL, sess TEXT NOT NULL)');
    setInterval(() => { try { db.prepare('DELETE FROM sessions WHERE expire < ?').run(Date.now()); } catch { /* best effort */ } },
      15 * 60 * 1000).unref();
  }
  get(sid, cb) {
    try {
      const row = db.prepare('SELECT sess, expire FROM sessions WHERE sid = ?').get(sid);
      if (!row || row.expire < Date.now()) return cb(null, null);
      cb(null, JSON.parse(row.sess));
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try {
      const expire = Date.now() + (sess.cookie?.maxAge ?? 7 * 24 * 60 * 60 * 1000);
      db.prepare('INSERT INTO sessions (sid, expire, sess) VALUES (?,?,?) ON CONFLICT(sid) DO UPDATE SET expire = excluded.expire, sess = excluded.sess')
        .run(sid, expire, JSON.stringify(sess));
      cb?.(null);
    } catch (e) { cb?.(e); }
  }
  destroy(sid, cb) {
    try { db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid); cb?.(null); } catch (e) { cb?.(e); }
  }
  touch(sid, sess, cb) { this.set(sid, sess, cb); }
}

// Prefer the env var; otherwise reuse a secret persisted in the DB so sessions SURVIVE restarts
// (a fresh random secret every boot would log everyone out on each restart/redeploy).
const sessionSecret = process.env.SESSION_SECRET || (() => {
  let s = getSetting('session_secret', '');
  if (!s) { s = randomBytes(32).toString('hex'); setSetting('session_secret', s); }
  console.warn('SESSION_SECRET not set — using a persisted secret from the database. Set SESSION_SECRET in .env for production.');
  return s;
})();
app.use(session({
  name: 'timely.sid',
  secret: sessionSecret,
  store: new SqliteSessionStore(),
  resave: false, saveUninitialized: false,
  rolling: true, // slide the 7-day window on each response so active users aren't logged out mid-use
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, httpOnly: true, sameSite: 'lax', secure: 'auto' },
}));

// brute-force protection: max 20 login attempts per IP per 10 minutes
const loginAttempts = new Map();
function loginLimiter(req, res, next) {
  const now = Date.now();
  let rec = loginAttempts.get(req.ip);
  if (!rec || rec.reset < now) { rec = { count: 0, reset: now + 10 * 60 * 1000 }; loginAttempts.set(req.ip, rec); }
  if (rec.count >= 20) return res.status(429).send(loginPage({ error: 'Too many attempts — try again in a few minutes.' }));
  rec.count++;
  next();
}
setInterval(() => { const now = Date.now(); for (const [k, v] of loginAttempts) if (v.reset < now) loginAttempts.delete(k); },
  10 * 60 * 1000).unref();

const MONTHS_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function greeting(name) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return { hello: `${part}, ${name.split(' ')[0]}`, date: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) };
}
const teamsById = () => db.prepare('SELECT * FROM teams ORDER BY name').all();

/* year / month / week single-select context for navigable charts (insights + organization) */
function navContext(view, data) {
  const now = new Date();
  let repY = +data.from.slice(0, 4), repM = +data.from.slice(5, 7), weekOptions = [], selectedWeek = null;
  if (view === 'week') {
    const thu = new Date(data.from + 'T00:00:00'); thu.setDate(thu.getDate() + 3); // ISO representative day
    repY = thu.getFullYear(); repM = thu.getMonth() + 1;
    weekOptions = monthWeeks(repY, repM);
    selectedWeek = data.from;
  } else if (view === 'year') {
    repM = repY === now.getFullYear() ? now.getMonth() + 1 : 1;
  }
  return { repY, repM, weekOptions, selectedWeek, curYear: now.getFullYear(), curMonth: now.getMonth() + 1, monthsShort: MONTHS_S };
}

app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));

/* ---- auth ---- */
// Best-effort client IP for the audit log (honours X-Forwarded-For when trust proxy is set).
const clientIp = req => ((req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '')) || null;

app.get('/login', (req, res) => req.session.userId ? res.redirect('/dashboard') : res.send(loginPage({})));
app.post('/login', loginLimiter, (req, res) => {
  const ip = clientIp(req);
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(req.body.username);
  if (!u || !verifyPassword(req.body.password, u.password_hash, u.password_salt)) {
    // record the failed attempt (with the username tried) so admins can spot brute-force / typos
    logAudit(String(req.body.username || 'unknown').slice(0, 60), 'login.failed', 'invalid username or password', ip);
    return res.status(401).send(loginPage({ error: 'Invalid username or password.' }));
  }
  req.session.regenerate(err => { // new session id on login — prevents session fixation
    if (err) return res.status(500).send('Session error.');
    req.session.userId = u.id;
    logAudit(u.name, 'login', `${ROLE_LABEL[u.role]}`, ip);
    res.send(loginSuccessPage({ name: u.name })); // brief welcome, then auto-continue to the dashboard
  });
});
app.post('/logout', (req, res) => {
  const uid = req.session.userId;
  const u = uid ? db.prepare('SELECT name FROM users WHERE id = ?').get(uid) : null;
  const ip = clientIp(req);
  if (u) logAudit(u.name, 'logout', '', ip);
  req.session.destroy(() => res.redirect('/login'));
});
app.get('/', (req, res) => res.redirect('/dashboard'));
app.use(requireAuth);

/* ---- landing: premium minimal dashboard ---- */
// Names offered in the "Assigned by" field — limited to the configured assigner designation(s).
const assignerSuggestions = designationIds => {
  const ids = [...new Set((designationIds || []).map(Number).filter(Number.isInteger))];
  if (!ids.length) return [];
  return db.prepare(`SELECT DISTINCT name FROM users WHERE role != 'super_admin' AND designation_id IN (${ids.map(() => '?').join(',')}) ORDER BY name`)
    .all(...ids).map(r => r.name);
};

app.get('/dashboard', (req, res) => {
  const g = greeting(req.user.name);
  const allowPastDays = getPastDaysSetting();
  const asgCfg = getAssignedByConfig();
  const asgApplies = assignedByApplies(req.user, asgCfg);
  res.send(shell({
    user: req.user, active: 'dashboard', title: '',
    body: dashboardBody({
      firstName: req.user.name.split(' ')[0], greet: g.hello, dateStr: g.date,
      stats: computeStats([req.user.id]),
      spark: last7([req.user.id]),
      clients: knownClients(req.user.id),
      todayEntries: db.prepare('SELECT * FROM entries WHERE user_id = ? AND entry_date = ? ORDER BY created_at DESC').all(req.user.id, today()),
      added: req.query.added === '1',
      allowPastDays,
      todayStr: today(),
      assignedBy: { applies: asgApplies, required: asgApplies && asgCfg.mode === 'required', suggestions: asgApplies ? assignerSuggestions(asgCfg.sourceDesignations) : [] },
    }),
  }));
});

app.post('/entries', (req, res) => {
  const client = (req.body.client || '').trim();
  const task = (req.body.task || '').trim();
  const minutes = parseDuration(req.body.duration);
  // Determine the valid date range based on the past-days setting
  const allowPastDays = getPastDaysSetting();
  const todayStr = today();
  let entryDate = todayStr;
  if (req.body.entry_date && /^\d{4}-\d{2}-\d{2}$/.test(req.body.entry_date)) {
    const minDate = new Date();
    minDate.setDate(minDate.getDate() - allowPastDays);
    const minStr = `${minDate.getFullYear()}-${String(minDate.getMonth() + 1).padStart(2, '0')}-${String(minDate.getDate()).padStart(2, '0')}`;
    if (req.body.entry_date >= minStr && req.body.entry_date <= todayStr) {
      entryDate = req.body.entry_date;
    }
  }
  // "assigned by": store when the feature applies to this user; enforce when mandatory
  const asgCfg = getAssignedByConfig();
  const asgApplies = assignedByApplies(req.user, asgCfg);
  const assignedBy = asgApplies ? (req.body.assigned_by || '').trim().slice(0, 120) : '';
  if (asgApplies && asgCfg.mode === 'required' && !assignedBy) return res.redirect('/dashboard'); // mandatory but missing
  if (client && task && minutes && minutes > 0) {
    db.prepare('INSERT INTO entries (user_id, client, task, entry_date, minutes, created_at, assigned_by) VALUES (?,?,?,?,?,?,?)')
      .run(req.user.id, client, task, entryDate, minutes, new Date().toISOString(), assignedBy || null);
    logAudit(req.user.name, 'entry.create', `${client} · ${task} · ${entryDate} · ${formatDuration(minutes)}${assignedBy ? ' · by ' + assignedBy : ''}`, clientIp(req));
    return res.redirect('/dashboard?added=1');
  }
  res.redirect('/dashboard');
});
app.post('/entries/:id/delete', (req, res) => {
  const e = db.prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  db.prepare('DELETE FROM entries WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (e) logAudit(req.user.name, 'entry.delete_own', `${e.client} · ${e.task} · ${e.entry_date}`, clientIp(req));
  res.redirect('/dashboard');
});

/* ---- insights: navigable history (self, or any visible user via ?user=) ---- */
app.get('/insights', requireFeature('insights'), (req, res) => {
  let target = req.user;
  if (req.query.user) {
    const id = parseInt(req.query.user, 10);
    if (!visibleUserIds(req.user).includes(id)) return res.status(403).send('Forbidden.');
    target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return res.status(404).send('Not found.');
  }
  const view = ['week', 'month', 'year'].includes(req.query.view) ? req.query.view : 'week';
  const data = chartFor([target.id], view, req.query.anchor);
  const self = target.id === req.user.id;
  res.send(shell({
    user: req.user, active: self ? 'insights' : '',
    title: self ? 'Insights' : target.name,
    subtitle: self ? 'Your history — browse any year, month or week' : `History · @${target.username}`,
    body: insightsBody({
      data, view, ...navContext(view, data),
      years: yearsWithData([target.id]),
      clientRows: clientBreakdownRange([target.id], data.from, data.to),
      taskRows: taskBreakdownRange([target.id], data.from, data.to),
      entries: view === 'week' ? entriesRange(target.id, data.from, data.to, 100) : null,
      baseParams: { view, user: self ? null : target.id },
    }),
  }));
});

/* ---- drill-down ---- */
app.get('/user/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!visibleUserIds(req.user).includes(id)) return res.status(403).send('Forbidden.');
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).send('Not found.');
  // enrich with designation name for the detail view
  const desig = target.designation_id ? getDesignation(target.designation_id) : null;
  if (desig) target.designation_name = desig.name;
  const period = ['day', 'week', 'month', 'year', 'all'].includes(req.query.period) ? req.query.period : 'month';
  // keep only the path of the referer — never echo a full (possibly off-site) URL back into the page
  let backHref = '/team';
  try {
    const ref = new URL(req.headers.referer || '', 'http://internal');
    if (/^\/(team|organization|admin|users)/.test(ref.pathname)) backHref = ref.pathname + ref.search;
  } catch { /* keep default */ }
  const canDeleteEntries = req.user.role === 'super_admin' && id !== req.user.id;
  res.send(shell({
    user: req.user, active: '', title: target.name, subtitle: 'Employee detail',
    body: userDetailBody({
      target, teams: teamsOfUser(id), period, backHref, canDeleteEntries,
      stats: computeStats([id]), clientRows: clientBreakdown([id]), taskRows: taskBreakdown([id]), entries: userEntries(id, period),
      deleted: ['1', 'all'].includes(req.query.deleted) ? req.query.deleted : null,
    }),
  }));
});

/* ---- lead+: team ---- */
app.get('/team', requireRole('lead'), requireFeature('team'), (req, res) => {
  const teams = (req.user.role === 'lead') ? teamsOfUser(req.user.id) : teamsById();
  const canSwitch = teams.length > 1;
  const sel = req.query.team ? parseInt(req.query.team, 10) : teams[0]?.id;
  const team = teams.find(t => t.id === sel) || null;
  const memberIds = team ? memberIdsOfTeam(team.id) : [];
  const members = memberIds.map(uid => db.prepare('SELECT * FROM users WHERE id = ?').get(uid))
    .filter(m => m && m.role !== 'super_admin').sort((a, b) => a.name.localeCompare(b.name))
    .map(m => { const s = computeStats([m.id]); return { ...m, today: s.todayMinutes, week: s.weekMinutes, month: s.monthMinutes }; });
  res.send(shell({ user: req.user, active: 'team', title: 'Team', subtitle: canSwitch ? 'Your teams' : (team ? team.name : ''),
    body: teamBody({
      team, members, teams, canSwitch,
      stats: computeStats(memberIds),
      clientRows: clientBreakdown(memberIds),
      taskRows: taskBreakdown(memberIds),
    }) }));
});

/* ---- manager+: organization (navigable year / month / week, like insights) ---- */
app.get('/organization', requireRole('manager'), requireFeature('organization'), (req, res) => {
  const allIds = visibleUserIds(req.user);
  const view = ['week', 'month', 'year'].includes(req.query.view) ? req.query.view : 'week';
  const data = chartFor(allIds, view, req.query.anchor);
  const teamRows = teamsById().map(t => {
    const ids = memberIdsOfTeam(t.id); const s = computeStats(ids);
    const ppl = ids.map(uid => db.prepare('SELECT name, role FROM users WHERE id = ?').get(uid)).filter(p => p && p.role !== 'super_admin');
    return { id: t.id, name: t.name, members: ppl.length, people: ppl.map(p => p.name), today: s.todayMinutes, week: s.weekMinutes, month: s.monthMinutes };
  });
  res.send(shell({ user: req.user, active: 'organization', title: 'Organization', subtitle: 'Company-wide — browse any year, month or week',
    body: organizationBody({
      data, view, ...navContext(view, data),
      years: yearsWithData(allIds),
      clientRows: clientBreakdownRange(allIds, data.from, data.to),
      taskRows: taskBreakdownRange(allIds, data.from, data.to),
      teamRows,
    }) }));
});

/* ---- lead+: export. Leads are scoped to their team members; managers/super get everyone.
   Filters compose: employee (single) > team ∩ base-scope. ---- */
function exportScope(user, { team, employee } = {}) {
  const isLead = user.role === 'lead';
  const teams = isLead ? teamsOfUser(user.id) : teamsById();
  const base = new Set(isLead ? visibleUserIds(user) : db.prepare("SELECT id FROM users WHERE role != 'super_admin'").all().map(r => r.id));
  const teamId = team ? parseInt(team, 10) : null;
  const employeeId = employee ? parseInt(employee, 10) : null;
  // selectable employee list (scoped)
  const employees = [...base].map(id => db.prepare('SELECT id, name FROM users WHERE id = ?').get(id))
    .filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));

  let ids;
  if (employeeId && base.has(employeeId)) {
    ids = [employeeId];
    return { teams, employees, teamId: null, employeeId, ids, isLead };
  }
  let set = new Set(base);
  const allowedTeam = isLead ? new Set(teams.map(t => t.id)) : null;
  const okTeam = teamId && (!allowedTeam || allowedTeam.has(teamId)) ? teamId : null;
  if (okTeam) { const tm = new Set(memberIdsOfTeam(okTeam)); set = new Set([...set].filter(id => tm.has(id))); }
  // managers with no filter at all -> null means "all" (detailData still excludes super_admin)
  ids = (!isLead && !okTeam) ? null : [...set];
  return { teams, employees, teamId: okTeam, employeeId: null, ids, isLead };
}

const includeManagersFlag = q => q === '1' || q === 'on' || q === 'true';

app.get('/export', requireRole('lead'), requireFeature('export'), (req, res) => {
  const period = ['day', 'week', 'month', 'year', 'all', 'custom'].includes(req.query.period) ? req.query.period : 'month';
  const group = req.query.group === 'week' ? 'week' : 'month';
  const includeManagers = includeManagersFlag(req.query.include_managers);
  const sc = exportScope(req.user, req.query);
  const dateFrom = req.query.date_from;
  const dateTo = req.query.date_to;
  const detail = detailData(period, sc.ids, includeManagers, dateFrom, dateTo, group);
  res.send(shell({ user: req.user, active: 'export', title: 'Export',
    subtitle: sc.isLead ? 'Your team — detailed Excel timesheet' : 'Detailed Excel timesheet, by employee & team',
    body: exportBody({ ...sc, detail, period, dateFrom, dateTo, group, includeManagers }) }));
});

// Detailed timesheet workbook: one sheet per month/week, one row per logged entry
// (Employee, Email, Date, Client, Task, Time taken); Saturdays highlighted.
app.get('/export.xlsx', requireRole('lead'), requireFeature('export'), async (req, res) => {
  const period = ['day', 'week', 'month', 'year', 'all', 'custom'].includes(req.query.period) ? req.query.period : 'month';
  const group = req.query.group === 'week' ? 'week' : 'month';
  const includeManagers = includeManagersFlag(req.query.include_managers);
  const sc = exportScope(req.user, req.query);
  const dateFrom = req.query.date_from;
  const dateTo = req.query.date_to;
  const scopeDetail = sc.employeeId ? `employee ${sc.employeeId}` : (sc.teamId ? `team ${sc.teamId}` : 'all');
  logAudit(req.user.name, 'export', `detail(${group}) · ${period} · ${scopeDetail}`, clientIp(req));

  const detail = detailData(period, sc.ids, includeManagers, dateFrom, dateTo, group);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Timely';
  for (const b of detail.buckets) {
    const ws = wb.addWorksheet(b.label, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: 'Employee', width: 22 },
      { header: 'Email', width: 26 },
      { header: 'Date', width: 13 },
      { header: 'Client', width: 20 },
      { header: 'Task', width: 34 },
      { header: 'Time taken', width: 12 },
    ];
    ws.getRow(1).font = { bold: true };
    const WEEKEND_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3D6' } }; // warm tint for weekends (Sat/Sun)
    let r = 2; // row 1 is the header
    for (const emp of b.employees) {
      const empStart = r;
      for (const day of emp.days) {
        const dayStart = r;
        if (day.tasks.length === 0) {
          const nr = ws.addRow(['', '', '', '—', 'No entry', '—']); r++;
          nr.getCell(5).font = { italic: true, color: { argb: 'FF999999' } };
        } else {
          for (const t of day.tasks) { ws.addRow(['', '', '', t.client, t.task, formatDuration(t.minutes)]); r++; }
        }
        if (r - dayStart > 1) ws.mergeCells(dayStart, 3, r - 1, 3); // merge the Date cell down its tasks
        const weekend = day.dow === 0 || day.dow === 6;
        const dcell = ws.getCell(dayStart, 3);
        dcell.value = weekend ? `${day.date} (${day.dow === 6 ? 'Sat' : 'Sun'})` : day.date;
        dcell.alignment = { vertical: 'top' };
        if (weekend) { // highlight the whole weekend block (Date + Client + Task + Time columns)
          for (let rr = dayStart; rr < r; rr++) for (let cc = 3; cc <= 6; cc++) ws.getCell(rr, cc).fill = WEEKEND_FILL;
        }
      }
      if (r - empStart > 1) { ws.mergeCells(empStart, 1, r - 1, 1); ws.mergeCells(empStart, 2, r - 1, 2); }
      const ec = ws.getCell(empStart, 1); ec.value = emp.employee; ec.alignment = { vertical: 'top' }; ec.font = { bold: true };
      const em = ws.getCell(empStart, 2); em.value = emp.email; em.alignment = { vertical: 'top' };
    }
    const tr = ws.addRow(['Total', '', '', '', '', formatDuration(b.totalMinutes)]);
    tr.font = { bold: true };
  }
  if (wb.worksheets.length === 0) wb.addWorksheet('Timesheet'); // keep the workbook valid if nothing matched

  let scope = 'all';
  if (sc.employeeId) scope = (db.prepare('SELECT name FROM users WHERE id = ?').get(sc.employeeId)?.name || 'employee').replace(/\s+/g, '-');
  else if (sc.teamId) scope = (teamsById().find(t => t.id === sc.teamId)?.name || 'team').replace(/\s+/g, '-');
  let periodLabel = period;
  if (period === 'custom') periodLabel = [dateFrom, dateTo].filter(Boolean).join('-to-') || 'custom';

  const buf = await wb.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="timesheet-detail-${scope}-${periodLabel}-${today()}.xlsx"`);
  res.send(Buffer.from(buf));
});

/* ---- manager+: users directory (browse / search / filter) ---- */
app.get('/users', requireRole('manager'), requireFeature('users'), (req, res) => {
  const filters = {
    q: (req.query.q || '').trim(),
    team: req.query.team ? parseInt(req.query.team, 10) : null,
    role: ['employee', 'lead', 'manager'].includes(req.query.role) ? req.query.role : null,
  };
  // Super Admin accounts are hidden from every directory / list.
  let list = db.prepare("SELECT * FROM users WHERE role != 'super_admin' ORDER BY name").all();
  if (filters.role) list = list.filter(u => u.role === filters.role);
  if (filters.q) { const q = filters.q.toLowerCase(); list = list.filter(u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)); }
  if (filters.team) { const tm = new Set(memberIdsOfTeam(filters.team)); list = list.filter(u => tm.has(u.id)); }
  const rows = list.map(u => {
    const s = computeStats([u.id]);
    return { ...u, teams: teamsOfUser(u.id), today: s.todayMinutes, week: s.weekMinutes, month: s.monthMinutes };
  });
  res.send(shell({ user: req.user, active: 'users', title: 'Users', subtitle: 'Everyone — search or filter by team and role',
    body: usersBody({ rows, teams: teamsById(), roles: ['employee', 'lead', 'manager'], filters }) }));
});

/* ---- manager+: manage ---- */
function usersWithTeams() {
  return db.prepare("SELECT * FROM users WHERE role != 'super_admin' ORDER BY name").all()
    .map(u => {
      const teams = teamsOfUser(u.id);
      const desig = u.designation_id ? getDesignation(u.designation_id) : null;
      return { ...u, teams, teamIds: teams.map(t => t.id), designation: desig };
    });
}

app.get('/admin', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const users = usersWithTeams(), teams = teamsById();
  const desigs = designations();
  res.send(shell({ user: req.user, active: 'admin', title: 'Manage', subtitle: 'Users, teams, designations & branding',
    body: adminBody({
      users, teams, roles: assignableRoles(req.user),
      brand: getBrand(), canBrand: req.user.role === 'super_admin',
      roleFeatures: getRoleFeatures(), features: FEATURES, allRoles: FEATURE_ROLES,
      designations: desigs, isSuperAdmin: req.user.role === 'super_admin',
      pastDays: getPastDaysSetting(),
      assignedByCfg: getAssignedByConfig(),
      stats: {
        users: users.length, teams: teams.length, feedback: feedbackCount(),
        events: db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c,
      },
    }) }));
});

/* ---- super-admin: role permission matrix (which nav features each role can see) ---- */
app.post('/admin/permissions', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const picked = [].concat(req.body.perm || []);
  const next = { employee: [], lead: [], manager: [], super_admin: [] };
  for (const entry of picked) {
    const [role, key] = String(entry).split(':');
    if (next[role]) next[role].push(key);
  }
  setRoleFeatures(next);
  logAudit(req.user.name, 'permissions.update', 'role feature matrix updated', clientIp(req));
  res.redirect('/admin');
});

/* ---- account: self-service password change ---- */
app.get('/account', (req, res) => {
  res.send(shell({ user: req.user, active: '', title: 'Account', subtitle: `@${req.user.username}`,
    body: accountBody({ user: req.user, changed: req.query.changed === '1', error: req.query.error || null }) }));
});
app.post('/account/password', (req, res) => {
  const { current_password, new_password, confirm_password } = req.body;
  if (!verifyPassword(current_password || '', req.user.password_hash, req.user.password_salt))
    return res.redirect('/account?error=' + encodeURIComponent('Current password is incorrect.'));
  if (!new_password || String(new_password).length < 8)
    return res.redirect('/account?error=' + encodeURIComponent('New password must be at least 8 characters.'));
  if (new_password !== confirm_password)
    return res.redirect('/account?error=' + encodeURIComponent('New passwords do not match.'));
  const { hash, salt } = hashPassword(new_password);
  db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, req.user.id);
  logAudit(req.user.name, 'password.change', 'changed own password', clientIp(req));
  res.redirect('/account?changed=1');
});

/* ---- admin: reset another user's password (scoped like delete) ---- */
app.post('/admin/users/:id/password', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const target = db.prepare('SELECT name, role FROM users WHERE id = ?').get(id);
  if (!target) return res.redirect('/admin');
  if (req.user.role === 'manager' && !['employee', 'lead'].includes(target.role)) return res.status(403).send('Forbidden.');
  const pw = req.body.new_password || '';
  if (String(pw).length < 8) return res.status(400).send('Password must be at least 8 characters.');
  const { hash, salt } = hashPassword(pw);
  db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, id);
  logAudit(req.user.name, 'password.reset', target.name, clientIp(req));
  res.redirect('/admin');
});

/* ---- feedback: everyone can send; super-admin also sees what came in ---- */
app.get('/feedback', requireFeature('feedback'), (req, res) => {
  const isSuper = req.user.role === 'super_admin';
  res.send(shell({ user: req.user, active: 'feedback', title: 'Feedback', subtitle: 'Ideas and issues go straight to the developer',
    body: feedbackBody({ sent: req.query.sent === '1', isSuper, feedback: isSuper ? allFeedback() : null }) }));
});
app.post('/feedback', requireFeature('feedback'), (req, res) => {
  const category = ['improvement', 'issue'].includes(req.body.category) ? req.body.category : 'improvement';
  const message = (req.body.message || '').trim().slice(0, 2000);
  if (message) {
    addFeedback(req.user.id, req.user.name, category, message);
    logAudit(req.user.name, 'feedback', category, clientIp(req));
  }
  res.redirect('/feedback?sent=1');
});

/* ---- super-admin: activity logs page (paginated with a page slider) ---- */
const LOG_PAGE_SIZE = 20;
app.get('/logs', requireRole('super_admin'), requireFeature('logs'), (req, res) => {
  const action = (req.query.action || '').trim() || null;
  const q = (req.query.q || '').trim() || null;
  const total = countAudit({ action, q });
  const totalPages = Math.max(1, Math.ceil(total / LOG_PAGE_SIZE));
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), totalPages);
  const audit = searchAudit({ action, q, limit: LOG_PAGE_SIZE, offset: (page - 1) * LOG_PAGE_SIZE });
  res.send(shell({ user: req.user, active: 'logs', title: 'Logs', subtitle: 'Every login, change and export — most recent first',
    body: logsBody({ audit, actions: auditActions(), action, q, page, totalPages, total }) }));
});

app.get('/logs.csv', requireRole('super_admin'), requireFeature('logs'), (req, res) => {
  const action = (req.query.action || '').trim() || null;
  const q = (req.query.q || '').trim() || null;
  const rows = searchAudit({ action, q, limit: 5000 });
  const quo = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['When', 'Who', 'Action', 'Detail', 'IP'].join(',')];
  for (const r of rows) lines.push([quo(r.at), quo(r.actor || ''), quo(r.action), quo(r.detail || ''), quo(r.ip || '')].join(','));
  logAudit(req.user.name, 'logs.export', [action, q].filter(Boolean).join(' · ') || 'all', clientIp(req));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="activity-log-${today()}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
});

// super-admin: branding (app name + logo, stored as data URL in settings)
app.post('/admin/branding', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const name = (req.body.app_name || '').trim().slice(0, 40);
  if (name) setSetting('app_name', name);
  if (req.body.remove_logo) { setSetting('logo_data', ''); logAudit(req.user.name, 'branding', 'logo removed', clientIp(req)); }
  else if (req.body.logo_data && /^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(req.body.logo_data) && req.body.logo_data.length < 600000) {
    setSetting('logo_data', req.body.logo_data); logAudit(req.user.name, 'branding', 'logo updated', clientIp(req));
  } else { logAudit(req.user.name, 'branding', `name → ${name}`, clientIp(req)); }
  res.redirect('/admin');
});

app.post('/admin/users', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const { name, username, password } = req.body;
  const designationId = parseInt(req.body.designation_id, 10) || null;
  // Super admin can create another super admin via the checkbox
  const makeSuperAdmin = req.body.make_super_admin === '1' && req.user.role === 'super_admin';
  const role = makeSuperAdmin ? 'super_admin' : getDesignationRole(designationId);
  // permissions flow downward: a manager may only create employee/lead-tier users
  if (!assignableRoles(req.user).includes(role)) return res.status(403).send('Cannot assign that access level.');
  if (!name || !username || !password) return res.redirect('/admin');
  if (String(password).length < 8) return res.status(400).send('Password must be at least 8 characters.');
  if (!designationId && !makeSuperAdmin) return res.redirect('/admin'); // designation required for non-super-admin
  const { hash, salt } = hashPassword(password);
  try {
    const uid = Number(db.prepare('INSERT INTO users (name, username, password_hash, password_salt, role, designation_id) VALUES (?,?,?,?,?,?)')
      .run(name.trim(), username.trim(), hash, salt, role, makeSuperAdmin ? null : designationId).lastInsertRowid);
    setUserTeams(uid, [].concat(req.body.team_ids || []).map(Number).filter(Boolean));
    const desigName = designationId ? (getDesignation(designationId)?.name || '') : '';
    logAudit(req.user.name, 'user.create', `${name.trim()} (${desigName || ROLE_LABEL[role]} → ${ROLE_LABEL[role]} access)`, clientIp(req));
  } catch { /* duplicate username */ }
  res.redirect('/admin');
});

app.post('/admin/users/:id/teams', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const target = db.prepare('SELECT role FROM users WHERE id = ?').get(id);
  if (!target) return res.redirect('/admin');
  // managers may only manage employee/lead-tier users (same rule as delete)
  if (req.user.role === 'manager' && !['employee', 'lead'].includes(target.role)) return res.status(403).send('Forbidden.');
  setUserTeams(id, [].concat(req.body.team_ids || []).map(Number).filter(Boolean));
  res.redirect('/admin');
});

app.post('/admin/users/:id/delete', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id) return res.redirect('/admin');
  const target = db.prepare('SELECT role, name FROM users WHERE id = ?').get(id);
  if (target && req.user.role === 'manager' && !['employee', 'lead'].includes(target.role)) return res.status(403).send('Forbidden.');
  db.prepare('DELETE FROM entries WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM team_members WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAudit(req.user.name, 'user.delete', target ? `${target.name || ''}`.trim() || `#${id}` : `#${id}`, clientIp(req));
  res.redirect('/admin');
});

app.post('/admin/teams', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const name = (req.body.name || '').trim();
  try { db.prepare('INSERT INTO teams (name) VALUES (?)').run(name); logAudit(req.user.name, 'team.create', name, clientIp(req)); } catch { /* dup */ }
  res.redirect('/admin');
});
app.post('/admin/teams/:id/delete', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const t = db.prepare('SELECT name FROM teams WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM team_members WHERE team_id = ?').run(req.params.id);
  db.prepare('DELETE FROM teams WHERE id = ?').run(req.params.id);
  logAudit(req.user.name, 'team.delete', t ? t.name : `#${req.params.id}`, clientIp(req));
  res.redirect('/admin');
});

/* ---- designation change (auto-syncs role) ---- */
app.post('/admin/users/:id/designation', requireRole('manager'), requireFeature('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const designationId = parseInt(req.body.designation_id, 10) || null;
  const target = db.prepare('SELECT name, role FROM users WHERE id = ?').get(id);
  if (!target) return res.redirect('/admin');
  if (target.role === 'super_admin') return res.redirect('/admin'); // can't change super_admin designation
  if (!designationId) return res.redirect('/admin');
  // permissions flow downward: a manager can neither touch manager-tier users
  // nor promote anyone to manager tier via a designation change
  if (req.user.role === 'manager' &&
      (!['employee', 'lead'].includes(target.role) || !assignableRoles(req.user).includes(getDesignationRole(designationId))))
    return res.status(403).send('Forbidden.');
  syncRoleFromDesignation(id, designationId);
  const desig = getDesignation(designationId);
  logAudit(req.user.name, 'user.designation', `${target.name} → ${desig ? desig.name : '?'} (${ROLE_LABEL[getDesignationRole(designationId)]} access)`, clientIp(req));
  res.redirect('/admin');
});

/* ---- designation management (super_admin only) ---- */
app.post('/admin/designations', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const name = (req.body.name || '').trim();
  const effectiveRole = ['employee', 'lead', 'manager'].includes(req.body.effective_role) ? req.body.effective_role : 'employee';
  if (!name) return res.redirect('/admin');
  try {
    db.prepare('INSERT INTO designations (name, effective_role) VALUES (?, ?)').run(name, effectiveRole);
    logAudit(req.user.name, 'designation.create', `${name} → ${ROLE_LABEL[effectiveRole]} access`, clientIp(req));
  } catch { /* duplicate name */ }
  res.redirect('/admin');
});
/* ---- super-admin: delete any user's entries ---- */
app.post('/admin/users/:id/entries/:entryId/delete', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const userId = parseInt(req.params.id, 10);
  const entryId = parseInt(req.params.entryId, 10);
  const entry = getEntryById(entryId);
  if (entry && entry.user_id === userId) {
    const target = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    deleteEntryById(entryId);
    logAudit(req.user.name, 'entry.delete', `${target ? target.name : '#' + userId} · ${entry.client} · ${entry.task} · ${entry.entry_date}`, clientIp(req));
  }
  res.redirect(`/user/${userId}?period=${req.query.period || 'month'}&deleted=1`);
});

app.post('/admin/users/:id/entries/delete-all', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const userId = parseInt(req.params.id, 10);
  const target = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
  if (target) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM entries WHERE user_id = ?').get(userId).c;
    deleteUserEntries(userId);
    logAudit(req.user.name, 'entries.delete_all', `${target.name} · ${count} entries removed`, clientIp(req));
  }
  res.redirect(`/user/${userId}?deleted=all`);
});

/* ---- super-admin: past-date entry setting ---- */
app.post('/admin/settings/past-days', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const days = setPastDaysSetting(req.body.allow_past_days);
  logAudit(req.user.name, 'settings.past_days', `set to ${days} days`, clientIp(req));
  res.redirect('/admin');
});

/* ---- super-admin: "assigned by" setting (mode + which access levels) ---- */
app.post('/admin/settings/assigned-by', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const mode = req.body.mode;
  const designationIds = [].concat(req.body.designations || []).map(Number);
  const sourceIds = [].concat(req.body.source_designations || []).map(Number);
  const saved = setAssignedByConfig(mode, designationIds, sourceIds);
  const nameOf = new Map(designations().map(d => [d.id, d.name]));
  const names = ids => ids.map(id => nameOf.get(id)).filter(Boolean).join(', ') || 'none';
  logAudit(req.user.name, 'settings.assigned_by',
    `${saved.mode}${saved.mode !== 'off' ? ` · sees: ${names(saved.designations)} · assigners: ${names(saved.sourceDesignations)}` : ''}`, clientIp(req));
  res.redirect('/admin');
});

app.post('/admin/designations/:id/delete', requireRole('super_admin'), requireFeature('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const d = db.prepare('SELECT name FROM designations WHERE id = ?').get(id);
  // Don't delete if users are still assigned to it
  const count = db.prepare('SELECT COUNT(*) AS c FROM users WHERE designation_id = ?').get(id).c;
  if (count > 0) return res.redirect('/admin'); // silently refuse — users must be reassigned first
  db.prepare('DELETE FROM designations WHERE id = ?').run(id);
  logAudit(req.user.name, 'designation.delete', d ? d.name : `#${id}`, clientIp(req));
  res.redirect('/admin');
});

/* ---- branded 404 + safe error handler (no stack traces to clients) ---- */
app.use((req, res) => res.status(404).send(errorPage(404, "This page doesn't exist — it may have been moved or removed.")));
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).send(errorPage(500, 'Something went wrong on our side. Please try again.'));
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => console.log(`Timely running at http://localhost:${PORT}`));
// graceful shutdown (docker stop / ctrl-c): finish in-flight requests, then exit
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref(); // hard stop if connections hang
});
