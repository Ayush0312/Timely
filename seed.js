// Demo org with multi-team membership + ~4 months of duration-only entries.
// Run:  node seed.js         (wipes users/teams/entries/memberships first)
import { db, hashPassword, setUserTeams, getDesignationRole } from './src/db.js';

const p = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
const pick = a => a[Math.floor(Math.random() * a.length)];
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

db.exec('DELETE FROM entries; DELETE FROM team_members; DELETE FROM users; DELETE FROM teams;');

const mkTeam = name => Number(db.prepare('INSERT INTO teams (name) VALUES (?)').run(name).lastInsertRowid);

// Build a designation name → id lookup
const desigRows = db.prepare('SELECT id, name FROM designations').all();
const D = {};
for (const r of desigRows) D[r.name] = r.id;

const mkUser = (name, un, pass, designationName) => {
  const { hash, salt } = hashPassword(pass);
  const designationId = designationName ? D[designationName] : null;
  const role = designationId ? getDesignationRole(designationId) : 'employee';
  return Number(db.prepare('INSERT INTO users (name, username, password_hash, password_salt, role, designation_id) VALUES (?,?,?,?,?,?)')
    .run(name, un, hash, salt, role, designationId).lastInsertRowid);
};
const mkSuperAdmin = (name, un, pass) => {
  const { hash, salt } = hashPassword(pass);
  return Number(db.prepare('INSERT INTO users (name, username, password_hash, password_salt, role) VALUES (?,?,?,?,?)')
    .run(name, un, hash, salt, 'super_admin').lastInsertRowid);
};

const T = { Engineering: mkTeam('Engineering'), Design: mkTeam('Design'), Marketing: mkTeam('Marketing') };

const workers = [];
mkSuperAdmin('Super Admin', 'admin', 'admin123');
const mgr = mkUser('Nadia Manager', 'manager', 'manager123', 'Manager'); workers.push(mgr);

// [name, username, designation, [teams]] — note alice & sam are in TWO teams
// Designation drives role automatically:
//   Intern/Analyst → employee, Consultant/Senior Consultant → lead, Principal/Manager → manager
const roster = [
  ['Ekta Rao',     'ekta',  'Senior Consultant', ['Engineering']],
  ['Alice Chen',   'alice', 'Analyst',           ['Engineering', 'Design']],
  ['Arjun Patel',  'arjun', 'Intern',            ['Engineering']],
  ['Sam Ford',     'sam',   'Analyst',           ['Engineering', 'Marketing']],
  ['Dan Cole',     'dan',   'Consultant',        ['Design']],
  ['Dee Kim',      'dee',   'Intern',            ['Design']],
  ['Leo Vance',    'leo',   'Analyst',           ['Design']],
  ['Mia Fox',      'mia',   'Consultant',        ['Marketing']],
  ['Mona Diaz',    'mona',  'Intern',            ['Marketing']],
  ['Raj Iyer',     'raj',   'Principal',         ['Marketing']],
];
for (const [name, un, desig, teams] of roster) {
  const uid = mkUser(name, un, 'pass123', desig);
  setUserTeams(uid, teams.map(t => T[t]));
  workers.push(uid);
}

const clients = ['Acme Corp', 'Globex', 'Initech', 'Umbrella', 'Wayne Ent.', 'Stark Industries', 'Hooli', 'Soylent'];
const tasks = ['Design review', 'Bug fixes', 'Client call', 'Documentation', 'Sprint planning', 'Code review',
  'QA testing', 'Wireframes', 'Email campaign', 'Research', 'Standup', 'Deployment', 'User interviews', 'Data analysis'];

const ins = db.prepare('INSERT INTO entries (user_id, client, task, entry_date, minutes, created_at) VALUES (?,?,?,?,?,?)');
const now = new Date();
let count = 0;
db.exec('BEGIN');
for (const uid of workers) {
  for (let off = 0; off <= 540; off++) { // ~18 months of history so previous-year navigation has data
    const d = new Date(now); d.setDate(now.getDate() - off);
    const dow = d.getDay();
    if ((dow === 0 || dow === 6) && Math.random() > 0.15) continue;
    if (Math.random() > 0.9) continue;
    const dateStr = ymd(d);
    for (let e = 0, n = rint(2, 4); e < n; e++) { ins.run(uid, pick(clients), pick(tasks), dateStr, rint(30, 180), d.toISOString()); count++; }
  }
}
db.exec('COMMIT');
console.log(`Seeded ${workers.length + 1} users, 3 teams, ${count} entries.`);
console.log('Designation → Access mapping: Intern/Analyst → Employee, Consultant/Sr Consultant → Lead, Principal/Manager → Manager');
console.log('Logins: admin/admin123 (super) · manager/manager123 · everyone else/pass123');
