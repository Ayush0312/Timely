import { db, teamIdsOfUser, getRoleFeatures } from './db.js';

export const ROLE_RANK = { employee: 0, lead: 1, manager: 2, super_admin: 3 };
export const ROLE_LABEL = { employee: 'Minimum', lead: 'Lead', manager: 'Manager', super_admin: 'Super Admin' };

export function currentUser(req) {
  if (!req.session.userId) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId) || null;
}
export function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.redirect('/login');
  req.user = user;
  next();
}
export function requireRole(minRole) {
  return (req, res, next) => {
    if (ROLE_RANK[req.user.role] < ROLE_RANK[minRole]) return res.status(403).send('Forbidden.');
    next();
  };
}

// super admin can toggle which nav features each role sees — see db.js#getRoleFeatures
export function requireFeature(key) {
  return (req, res, next) => {
    const feats = getRoleFeatures()[req.user.role];
    if (!feats || !feats.has(key)) return res.status(403).send('Forbidden.');
    next();
  };
}

// employee = self, lead = everyone sharing any of the lead's teams, manager/super_admin = all.
// Super Admin accounts are hidden from everyone except a Super Admin viewer.
export function visibleUserIds(user) {
  const hideAdmin = user.role !== 'super_admin';
  if (ROLE_RANK[user.role] >= ROLE_RANK.manager) {
    return db.prepare(`SELECT id FROM users ${hideAdmin ? "WHERE role != 'super_admin'" : ''}`).all().map(r => r.id);
  }
  if (user.role === 'lead') {
    const teamIds = teamIdsOfUser(user.id);
    const ids = new Set([user.id]);
    if (teamIds.length) {
      const ph = teamIds.map(() => '?').join(',');
      for (const r of db.prepare(`SELECT DISTINCT tm.user_id FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id IN (${ph}) AND u.role != 'super_admin'`).all(...teamIds)) ids.add(r.user_id);
    }
    return [...ids];
  }
  return [user.id];
}

export function assignableRoles(user) {
  if (user.role === 'super_admin') return ['employee', 'lead', 'manager', 'super_admin'];
  if (user.role === 'manager') return ['employee', 'lead'];
  return [];
}
