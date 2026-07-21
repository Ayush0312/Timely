import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
// DB_PATH lets deployments point the database at a mounted volume (see docker-compose.yml)
const dbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dir, '..', 'data.sqlite');
export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL');   // better read/write concurrency, safe on crash
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('employee','lead','manager','super_admin'))
  );

  CREATE TABLE IF NOT EXISTS team_members (
    user_id INTEGER NOT NULL REFERENCES users(id),
    team_id INTEGER NOT NULL REFERENCES teams(id),
    PRIMARY KEY (user_id, team_id)
  );

  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client TEXT NOT NULL,
    task TEXT NOT NULL,
    entry_date TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT,
    action TEXT NOT NULL,
    detail TEXT
  );

  CREATE TABLE IF NOT EXISTS designations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    effective_role TEXT NOT NULL DEFAULT 'employee' CHECK(effective_role IN ('employee','lead','manager'))
  );

  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    user_id INTEGER,
    name TEXT,
    category TEXT NOT NULL,
    message TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, entry_date);
  CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
  CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);
`);

// migration: employee type on users
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'designation_id')) {
  db.exec('ALTER TABLE users ADD COLUMN designation_id INTEGER REFERENCES designations(id)');
}
// migration: effective_role column on designations
if (!db.prepare('PRAGMA table_info(designations)').all().some(c => c.name === 'effective_role')) {
  db.exec("ALTER TABLE designations ADD COLUMN effective_role TEXT NOT NULL DEFAULT 'employee' CHECK(effective_role IN ('employee','lead','manager'))");
}
// migration: "assigned by" on entries (who assigned the task)
if (!db.prepare('PRAGMA table_info(entries)').all().some(c => c.name === 'assigned_by')) {
  db.exec('ALTER TABLE entries ADD COLUMN assigned_by TEXT');
}
// migration: client IP on audit log (records where each action came from)
if (!db.prepare('PRAGMA table_info(audit_log)').all().some(c => c.name === 'ip')) {
  db.exec('ALTER TABLE audit_log ADD COLUMN ip TEXT');
}

// Canonical mapping: designation name → effective access tier
const DESIGNATION_ROLE_MAP = {
  'Intern':             'employee',
  'Analyst':            'employee',
  'Consultant':         'lead',
  'Senior Consultant':  'lead',
  'Principal':          'manager',
  'Manager':            'manager',
};
export { DESIGNATION_ROLE_MAP };

// starter employee types (admin can add/rename/delete under Manage)
if (db.prepare('SELECT COUNT(*) AS c FROM designations').get().c === 0) {
  const ins = db.prepare('INSERT INTO designations (name, effective_role) VALUES (?, ?)');
  for (const [name, role] of Object.entries(DESIGNATION_ROLE_MAP)) ins.run(name, role);
}
// backfill effective_role for existing designations that still have the default
{
  const upd = db.prepare('UPDATE designations SET effective_role = ? WHERE name = ? AND effective_role != ?');
  for (const [name, role] of Object.entries(DESIGNATION_ROLE_MAP)) upd.run(role, name, role);
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}
export function verifyPassword(password, hash, salt) {
  const check = scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  return check.length === stored.length && timingSafeEqual(check, stored);
}

/* ---- team membership ---- */
export function teamsOfUser(userId) {
  return db.prepare('SELECT t.* FROM teams t JOIN team_members m ON m.team_id = t.id WHERE m.user_id = ? ORDER BY t.name').all(userId);
}
export function teamIdsOfUser(userId) {
  return db.prepare('SELECT team_id FROM team_members WHERE user_id = ?').all(userId).map(r => r.team_id);
}
export function memberIdsOfTeam(teamId) {
  return db.prepare('SELECT user_id FROM team_members WHERE team_id = ?').all(teamId).map(r => r.user_id);
}
export function setUserTeams(userId, teamIds) {
  db.prepare('DELETE FROM team_members WHERE user_id = ?').run(userId);
  const ins = db.prepare('INSERT OR IGNORE INTO team_members (user_id, team_id) VALUES (?, ?)');
  for (const t of teamIds) ins.run(userId, t);
}

/* ---- settings / branding ---- */
export function getSetting(key, def) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : def;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}
export function getBrand() {
  return { name: getSetting('app_name', 'Timely'), logo: getSetting('logo_data', null) };
}

/* ---- role permissions: which nav features each role can see (super admin configurable) ---- */
export const FEATURE_ROLES = ['employee', 'lead', 'manager', 'super_admin'];
const FEATURE_RANK = { employee: 0, lead: 1, manager: 2, super_admin: 3 };
export const FEATURES = [
  { key: 'insights', label: 'Insights', min: 0 },
  { key: 'team', label: 'Team', min: 1 },
  { key: 'export', label: 'Export', min: 1 },
  { key: 'organization', label: 'Organization', min: 2 },
  { key: 'users', label: 'Users directory', min: 2 },
  { key: 'admin', label: 'Manage', min: 2 },
  { key: 'logs', label: 'Logs', min: 3 },
  { key: 'feedback', label: 'Feedback', min: 0 },
];
function eligibleKeys(role) { return FEATURES.filter(f => FEATURE_RANK[role] >= f.min).map(f => f.key); }
// map of role -> Set(enabled feature keys). Defaults reproduce the original fixed-rank behavior.
// super_admin always keeps 'admin' so they can never lock themselves out of this settings screen.
export function getRoleFeatures() {
  let stored = {};
  try { stored = JSON.parse(getSetting('role_features', '') || '{}'); } catch { stored = {}; }
  const map = {};
  for (const role of FEATURE_ROLES) {
    const eligible = eligibleKeys(role);
    const list = Array.isArray(stored[role]) ? stored[role].filter(k => eligible.includes(k)) : eligible;
    map[role] = new Set(role === 'super_admin' ? [...list, 'admin'] : list);
  }
  return map;
}
export function setRoleFeatures(next) {
  const map = {};
  for (const role of FEATURE_ROLES) {
    const eligible = new Set(eligibleKeys(role));
    const list = (next[role] || []).filter(k => eligible.has(k));
    map[role] = role === 'super_admin' ? [...new Set([...list, 'admin'])] : list;
  }
  setSetting('role_features', JSON.stringify(map));
}

/* ---- audit log ---- */
export function logAudit(actor, action, detail = '', ip = null) {
  db.prepare('INSERT INTO audit_log (at, actor, action, detail, ip) VALUES (?,?,?,?,?)').run(new Date().toISOString(), actor, action, detail, ip || null);
}
export function recentAudit(limit = 40) {
  return db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit);
}
export function auditActions() {
  return db.prepare('SELECT DISTINCT action FROM audit_log ORDER BY action').all().map(r => r.action);
}
export function searchAudit({ action, q, limit = 200, offset = 0 } = {}) {
  let sql = 'SELECT * FROM audit_log WHERE 1=1'; const args = [];
  if (action) { sql += ' AND action = ?'; args.push(action); }
  if (q) { sql += ' AND (actor LIKE ? OR detail LIKE ? OR ip LIKE ?)'; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  sql += ' ORDER BY id DESC LIMIT ? OFFSET ?'; args.push(limit, offset);
  return db.prepare(sql).all(...args);
}
export function countAudit({ action, q } = {}) {
  let sql = 'SELECT COUNT(*) AS c FROM audit_log WHERE 1=1'; const args = [];
  if (action) { sql += ' AND action = ?'; args.push(action); }
  if (q) { sql += ' AND (actor LIKE ? OR detail LIKE ? OR ip LIKE ?)'; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  return db.prepare(sql).get(...args).c;
}

/* ---- super-admin: entry management ---- */
export function deleteEntryById(entryId) {
  return db.prepare('DELETE FROM entries WHERE id = ?').run(entryId);
}
export function deleteUserEntries(userId) {
  return db.prepare('DELETE FROM entries WHERE user_id = ?').run(userId);
}
export function getEntryById(entryId) {
  return db.prepare('SELECT * FROM entries WHERE id = ?').get(entryId) || null;
}

/* ---- past-date entry setting ---- */
export function getPastDaysSetting() {
  const v = parseInt(getSetting('allow_past_days', '0'), 10);
  return isNaN(v) ? 0 : Math.max(0, Math.min(15, v));
}
export function setPastDaysSetting(n) {
  const v = Math.max(0, Math.min(15, parseInt(n, 10) || 0));
  setSetting('allow_past_days', String(v));
  return v;
}

/* ---- "assigned by" setting: who assigned the task ----
   mode: 'off' | 'optional' | 'required'. Targeting is by DESIGNATION (Intern, Analyst, …),
   not the coarse access tier, so specific designations can be singled out. */
function allDesignationIds() { return db.prepare('SELECT id FROM designations').all().map(r => r.id); }
export function getAssignedByConfig() {
  const raw = getSetting('assigned_by_mode', 'off');
  const mode = ['off', 'optional', 'required'].includes(raw) ? raw : 'off';
  const allIds = allDesignationIds();
  const parse = key => {
    let v; try { v = JSON.parse(getSetting(key, '') || 'null'); } catch { v = null; }
    if (!Array.isArray(v)) return allIds.slice();                 // default (unset): all designations = everyone
    return v.map(Number).filter(id => allIds.includes(id));
  };
  const designations = parse('assigned_by_designations');             // whose users SEE / fill the field
  const sourceDesignations = parse('assigned_by_source_designations'); // which designations the assigner names come from
  return {
    mode,
    designations, designationSet: new Set(designations),
    sourceDesignations, sourceSet: new Set(sourceDesignations),
  };
}
export function setAssignedByConfig(mode, designations, sourceDesignations) {
  const m = ['off', 'optional', 'required'].includes(mode) ? mode : 'off';
  const allIds = new Set(allDesignationIds());
  const clean = v => [...new Set((Array.isArray(v) ? v : [v]).map(Number).filter(id => allIds.has(id)))];
  const ds = clean(designations);
  const src = clean(sourceDesignations);
  setSetting('assigned_by_mode', m);
  setSetting('assigned_by_designations', JSON.stringify(ds));
  setSetting('assigned_by_source_designations', JSON.stringify(src));
  return { mode: m, designations: ds, sourceDesignations: src };
}
/** Does the "assigned by" field apply to this user right now? (by their designation) */
export function assignedByApplies(user, cfg = getAssignedByConfig()) {
  return cfg.mode !== 'off' && user.designation_id != null && cfg.designationSet.has(user.designation_id);
}

/* ---- feedback (improvements & issues, for the developer) ---- */
export function addFeedback(userId, name, category, message) {
  db.prepare('INSERT INTO feedback (at, user_id, name, category, message) VALUES (?,?,?,?,?)')
    .run(new Date().toISOString(), userId, name, category, message);
}
export function allFeedback(limit = 200) {
  return db.prepare('SELECT * FROM feedback ORDER BY id DESC LIMIT ?').all(limit);
}
export function feedbackCount() {
  return db.prepare('SELECT COUNT(*) AS c FROM feedback').get().c;
}

/* ---- employee types (designations) ---- */
export function designations() {
  return db.prepare('SELECT d.*, (SELECT COUNT(*) FROM users u WHERE u.designation_id = d.id) AS people FROM designations d ORDER BY d.name').all();
}
export function getDesignation(id) {
  return db.prepare('SELECT * FROM designations WHERE id = ?').get(id) || null;
}
/** Returns the effective role string for a designation ID. Falls back to 'employee'. */
export function getDesignationRole(designationId) {
  if (!designationId) return 'employee';
  const d = db.prepare('SELECT effective_role FROM designations WHERE id = ?').get(designationId);
  return d ? d.effective_role : 'employee';
}
/** Sets a user's role based on their designation. Skips super_admin users. */
export function syncRoleFromDesignation(userId, designationId) {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(userId);
  if (!user || user.role === 'super_admin') return; // never downgrade a super_admin
  const newRole = getDesignationRole(designationId);
  db.prepare('UPDATE users SET role = ?, designation_id = ? WHERE id = ?').run(newRole, designationId, userId);
}

// Boot-time sync: ensure every non-super_admin user's role matches their designation.
// This covers the case where the effective_role mapping was added/changed.
{
  const users = db.prepare("SELECT id, designation_id, role FROM users WHERE role != 'super_admin' AND designation_id IS NOT NULL").all();
  const upd = db.prepare('UPDATE users SET role = ? WHERE id = ? AND role != ?');
  for (const u of users) {
    const correctRole = getDesignationRole(u.designation_id);
    if (u.role !== correctRole) upd.run(correctRole, u.id, correctRole);
  }
}

/* ---- first-run seed ---- */
if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c === 0) {
  const { hash, salt } = hashPassword('admin123');
  db.prepare('INSERT INTO users (name, username, password_hash, password_salt, role) VALUES (?,?,?,?,?)')
    .run('Super Admin', 'admin', hash, salt, 'super_admin');
  console.log('Seeded first login -> username: admin / password: admin123 (Super Admin — change this!)');
}
