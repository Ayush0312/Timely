import { db } from './db.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS_S = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function today() { return ymd(new Date()); }

function startOfWeek(d) {
  const day = (d.getDay() + 6) % 7; // Monday = 0
  const s = new Date(d); s.setDate(d.getDate() - day); s.setHours(0, 0, 0, 0); return s;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/** "90" | "1h 30m" | "1.5h" | "45m" | "1:30" -> minutes (or null) */
export function parseDuration(input) {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase();
  if (s === '') return null;
  let m = s.match(/^(\d{1,2}):([0-5]?\d)$/);
  if (m) return (+m[1]) * 60 + (+m[2]);
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
  let total = 0, ok = false;
  m = s.match(/(\d+(?:\.\d+)?)\s*h/); if (m) { total += Math.round(parseFloat(m[1]) * 60); ok = true; }
  m = s.match(/(\d+)\s*m/); if (m) { total += +m[1]; ok = true; }
  return ok ? total : null;
}

export function formatDuration(minutes) {
  minutes = Math.round(minutes || 0);
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
export function hoursDecimal(minutes) { return (Math.round((minutes / 60) * 100) / 100).toFixed(2); }

/** ISO timestamp -> local "h:mm AM/PM" (the time the task was logged). */
export function entryTime(iso) {
  try { return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }); }
  catch { return ''; }
}

/* ---------------- current-period stats (dashboard cards, drill-down, org) ---------------- */
export function computeStats(userIds) {
  if (userIds.length === 0) userIds = [-1];
  const now = new Date();
  const ph = userIds.map(() => '?').join(',');
  const rows = db.prepare(
    `SELECT entry_date, minutes FROM entries WHERE user_id IN (${ph}) AND entry_date >= ?`
  ).all(...userIds, `${now.getFullYear()}-01-01`);

  const ws = startOfWeek(now), we = addDays(ws, 6);
  const wkStart = ymd(ws), wkEnd = ymd(we);
  const curMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const curYear = String(now.getFullYear());
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const todayStr = today();

  const week = Array(7).fill(0), month = Array(daysInMonth).fill(0), year = Array(12).fill(0);
  let todayMinutes = 0, weekMinutes = 0, monthMinutes = 0, yearMinutes = 0;
  for (const r of rows) {
    const d = r.entry_date;
    yearMinutes += r.minutes;
    if (d === todayStr) todayMinutes += r.minutes;
    if (d >= wkStart && d <= wkEnd) { week[(new Date(d + 'T00:00:00').getDay() + 6) % 7] += r.minutes; weekMinutes += r.minutes; }
    if (d.slice(0, 7) === curMonth) { month[parseInt(d.slice(8, 10), 10) - 1] += r.minutes; monthMinutes += r.minutes; }
    if (d.slice(0, 4) === curYear) year[parseInt(d.slice(5, 7), 10) - 1] += r.minutes;
  }
  const bars = (labels, values, fulls) => ({
    max: Math.max(1, ...values), total: values.reduce((a, b) => a + b, 0),
    bars: values.map((v, i) => ({ label: labels[i], full: fulls[i], value: v })),
  });
  const mo = d => MONTHS_S[d.getMonth()];
  const weekRange = ws.getMonth() === we.getMonth()
    ? `${mo(ws)} ${ws.getDate()} – ${we.getDate()}, ${we.getFullYear()}`
    : `${mo(ws)} ${ws.getDate()} – ${mo(we)} ${we.getDate()}, ${we.getFullYear()}`;
  const monthLabel = `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

  return {
    todayMinutes, weekMinutes, monthMinutes, yearMinutes,
    weekRange, monthLabel, yearLabel: curYear,
    weekChart: bars(DAYS_S, week, DAYS),
    monthChart: bars(Array.from({ length: daysInMonth }, (_, i) => i + 1), month,
      Array.from({ length: daysInMonth }, (_, i) => `${MONTHS[now.getMonth()]} ${i + 1}, ${curYear}`)),
    yearChart: bars(MONTHS_S, year, MONTHS.map(m => `${m} ${curYear}`)),
  };
}

/* ---------------- navigable chart for ANY week / month / year ---------------- */
export function chartFor(userIds, view, anchor) {
  if (userIds.length === 0) userIds = [-1];
  const ph = userIds.map(() => '?').join(',');
  const now = new Date(), todayStr = today();
  let from, to, labels, fulls, caption, prevAnchor, nextAnchor, values;

  if (view === 'year') {
    const y = /^\d{4}$/.test(anchor || '') ? +anchor : now.getFullYear();
    from = `${y}-01-01`; to = `${y}-12-31`;
    labels = MONTHS_S; fulls = MONTHS.map(m => `${m} ${y}`);
    values = Array(12).fill(0);
    for (const r of db.prepare(`SELECT substr(entry_date,6,2) AS k, SUM(minutes) AS m FROM entries WHERE user_id IN (${ph}) AND entry_date BETWEEN ? AND ? GROUP BY k`).all(...userIds, from, to)) {
      values[parseInt(r.k, 10) - 1] = r.m;
    }
    caption = String(y);
    prevAnchor = String(y - 1);
    nextAnchor = y + 1 <= now.getFullYear() ? String(y + 1) : null;
  } else if (view === 'month') {
    let y = now.getFullYear(), m = now.getMonth() + 1;
    const mm = /^(\d{4})-(\d{2})$/.exec(anchor || '');
    if (mm) { y = +mm[1]; m = +mm[2]; }
    const dim = new Date(y, m, 0).getDate();
    from = `${y}-${pad(m)}-01`; to = `${y}-${pad(m)}-${pad(dim)}`;
    labels = Array.from({ length: dim }, (_, i) => i + 1);
    fulls = Array.from({ length: dim }, (_, i) => `${MONTHS[m - 1]} ${i + 1}, ${y}`);
    values = Array(dim).fill(0);
    for (const r of db.prepare(`SELECT entry_date AS k, SUM(minutes) AS m FROM entries WHERE user_id IN (${ph}) AND entry_date BETWEEN ? AND ? GROUP BY k`).all(...userIds, from, to)) {
      values[parseInt(r.k.slice(8, 10), 10) - 1] = r.m;
    }
    caption = `${MONTHS[m - 1]} ${y}`;
    const pv = m === 1 ? [y - 1, 12] : [y, m - 1], nx = m === 12 ? [y + 1, 1] : [y, m + 1];
    prevAnchor = `${pv[0]}-${pad(pv[1])}`;
    nextAnchor = `${nx[0]}-${pad(nx[1])}` <= `${now.getFullYear()}-${pad(now.getMonth() + 1)}` ? `${nx[0]}-${pad(nx[1])}` : null;
  } else { // week
    const base = /^\d{4}-\d{2}-\d{2}$/.test(anchor || '') ? new Date(anchor + 'T00:00:00') : now;
    const ws = startOfWeek(isNaN(base) ? now : base), we = addDays(ws, 6);
    from = ymd(ws); to = ymd(we);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    labels = days.map((d, i) => `${DAYS_S[i]} ${d.getDate()}`);
    fulls = days.map((d, i) => `${DAYS[i]}, ${MONTHS_S[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`);
    values = Array(7).fill(0);
    for (const r of db.prepare(`SELECT entry_date AS k, SUM(minutes) AS m FROM entries WHERE user_id IN (${ph}) AND entry_date BETWEEN ? AND ? GROUP BY k`).all(...userIds, from, to)) {
      const idx = Math.round((new Date(r.k + 'T00:00:00') - ws) / 86400000);
      if (idx >= 0 && idx < 7) values[idx] = r.m;
    }
    const mo = d => MONTHS_S[d.getMonth()];
    caption = ws.getMonth() === we.getMonth()
      ? `${mo(ws)} ${ws.getDate()} – ${we.getDate()}, ${we.getFullYear()}`
      : `${mo(ws)} ${ws.getDate()} – ${mo(we)} ${we.getDate()}, ${we.getFullYear()}`;
    prevAnchor = ymd(addDays(ws, -7));
    nextAnchor = ymd(addDays(ws, 7)) <= todayStr ? ymd(addDays(ws, 7)) : null;
  }

  const total = values.reduce((a, b) => a + b, 0);
  const active = values.filter(v => v > 0).length;
  let bestIdx = -1;
  values.forEach((v, i) => { if (v > 0 && (bestIdx < 0 || v > values[bestIdx])) bestIdx = i; });

  return {
    view, from, to, caption, prevAnchor, nextAnchor,
    isCurrent: from <= todayStr && todayStr <= to,
    total, activeCount: active,
    avg: active ? Math.round(total / active) : 0,
    best: bestIdx >= 0 ? { label: fulls[bestIdx], value: values[bestIdx] } : null,
    unit: view === 'year' ? 'month' : 'day',
    chart: {
      max: Math.max(1, ...values), total,
      bars: values.map((v, i) => ({ label: labels[i], full: fulls[i], value: v })),
    },
  };
}

/** All calendar weeks (Mondays) that touch a given month — for the insights week list. */
export function monthWeeks(year, month) {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const mo = d => MONTHS_S[d.getMonth()];
  const out = [];
  let ws = startOfWeek(first);
  while (ws <= last) {
    const we = addDays(ws, 6);
    const label = ws.getMonth() === we.getMonth()
      ? `${mo(ws)} ${ws.getDate()} – ${we.getDate()}`
      : `${mo(ws)} ${ws.getDate()} – ${mo(we)} ${we.getDate()}`;
    out.push({ anchor: ymd(ws), from: ymd(ws), to: ymd(we), label });
    ws = addDays(ws, 7);
  }
  return out;
}

export function yearsWithData(userIds) {
  if (userIds.length === 0) userIds = [-1];
  const ph = userIds.map(() => '?').join(',');
  const set = new Set(db.prepare(`SELECT DISTINCT substr(entry_date,1,4) AS y FROM entries WHERE user_id IN (${ph})`).all(...userIds).map(r => r.y));
  set.add(String(new Date().getFullYear()));
  return [...set].sort().reverse();
}

/** Trailing 7 days (incl. today) for the landing sparkline. */
export function last7(userIds) {
  if (userIds.length === 0) userIds = [-1];
  const ph = userIds.map(() => '?').join(',');
  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  const map = new Map();
  for (const r of db.prepare(`SELECT entry_date AS k, SUM(minutes) AS m FROM entries WHERE user_id IN (${ph}) AND entry_date BETWEEN ? AND ? GROUP BY k`).all(...userIds, ymd(days[0]), ymd(days[6]))) map.set(r.k, r.m);
  const values = days.map(d => map.get(ymd(d)) || 0);
  return {
    max: Math.max(1, ...values),
    bars: days.map((d, i) => ({ label: DAYS_S[(d.getDay() + 6) % 7][0], full: `${DAYS[(d.getDay() + 6) % 7]}, ${MONTHS_S[d.getMonth()]} ${d.getDate()}`, value: values[i] })),
  };
}

/* ---------------- breakdowns ---------------- */
function groupRange(col, userIds, from, to) {
  if (userIds.length === 0) userIds = [-1];
  const ph = userIds.map(() => '?').join(',');
  return db.prepare(
    `SELECT ${col} AS label, SUM(minutes) AS minutes FROM entries
     WHERE user_id IN (${ph}) AND entry_date BETWEEN ? AND ? GROUP BY ${col} ORDER BY minutes DESC LIMIT 8`
  ).all(...userIds, from, to);
}
export const clientBreakdownRange = (u, f, t) => groupRange('client', u, f, t);
export const taskBreakdownRange = (u, f, t) => groupRange('task', u, f, t);

// this-week variants (drill-down / org pages)
export const clientBreakdown = u => { const ws = startOfWeek(new Date()); return groupRange('client', u, ymd(ws), today()); };
export const taskBreakdown = u => { const ws = startOfWeek(new Date()); return groupRange('task', u, ymd(ws), today()); };

export function knownClients(userId) {
  return db.prepare('SELECT DISTINCT client FROM entries WHERE user_id = ? ORDER BY client').all(userId).map(r => r.client);
}

/* ---------------- entry lists ---------------- */
export function periodPredicate(period, dateFrom, dateTo) {
  const now = new Date();
  if (period === 'day') return { sql: 'entry_date = ?', args: [today()] };
  if (period === 'week') return { sql: 'entry_date >= ?', args: [ymd(startOfWeek(now))] };
  if (period === 'year') return { sql: 'entry_date LIKE ?', args: [`${now.getFullYear()}%`] };
  if (period === 'all') return { sql: '1=1', args: [] };
  if (period === 'custom') {
    const rx = /^\d{4}-\d{2}-\d{2}$/;
    const hasFrom = dateFrom && rx.test(dateFrom);
    const hasTo = dateTo && rx.test(dateTo);
    if (hasFrom && hasTo) return { sql: 'entry_date BETWEEN ? AND ?', args: [dateFrom, dateTo] };
    if (hasFrom) return { sql: 'entry_date >= ?', args: [dateFrom] };
    if (hasTo) return { sql: 'entry_date <= ?', args: [dateTo] };
    return { sql: '1=1', args: [] };
  }
  return { sql: 'entry_date LIKE ?', args: [`${now.getFullYear()}-${pad(now.getMonth() + 1)}%`] };
}
export function userEntries(userId, period, limit = 300) {
  const p = periodPredicate(period);
  return db.prepare(`SELECT * FROM entries WHERE user_id = ? AND ${p.sql} ORDER BY entry_date DESC, created_at DESC LIMIT ?`)
    .all(userId, ...p.args, limit);
}
export function entriesRange(userId, from, to, limit = 100) {
  return db.prepare('SELECT * FROM entries WHERE user_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date DESC, created_at DESC LIMIT ?')
    .all(userId, from, to, limit);
}

/* ---------------- detailed timesheet workbook (one sheet per month/week) ---------------- */
const MAX_GRID_DAYS = 750;  // clamp the overall range (guards runaway "all"/multi-year exports)
const MAX_SHEETS = 60;      // clamp the number of month/week sheets

function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }

/** Resolve a period (+ optional custom dates) into a concrete { start, end } YYYY-MM-DD range. */
export function gridDateRange(period, dateFrom, dateTo) {
  const now = new Date();
  const y = now.getFullYear(), mo = now.getMonth();
  const rx = /^\d{4}-\d{2}-\d{2}$/;
  let start, end;
  if (period === 'day') { start = end = today(); }
  else if (period === 'week') { const s = startOfWeek(now); start = ymd(s); end = ymd(addDays(s, 6)); }
  else if (period === 'year') { start = `${y}-01-01`; end = `${y}-12-31`; }
  else if (period === 'all') {
    const r = db.prepare('SELECT MIN(entry_date) AS a, MAX(entry_date) AS b FROM entries').get();
    start = (r && r.a) || today(); end = (r && r.b) || today();
  } else if (period === 'custom') {
    const hasFrom = dateFrom && rx.test(dateFrom);
    const hasTo = dateTo && rx.test(dateTo);
    if (hasFrom && hasTo) { start = dateFrom; end = dateTo; }
    else if (hasFrom) { start = end = dateFrom; }
    else if (hasTo) { start = end = dateTo; }
    else { start = `${y}-${pad(mo + 1)}-01`; end = ymd(new Date(y, mo + 1, 0)); }
  } else { // month + default
    start = `${y}-${pad(mo + 1)}-01`; end = ymd(new Date(y, mo + 1, 0));
  }
  if (end < start) { const t = start; start = end; end = t; }
  const tday = today();
  if (end > tday) end = tday; // never include dates that haven't happened yet
  let capped = false;
  const startD = parseYmd(start);
  const spanDays = Math.round((parseYmd(end) - startD) / 86400000) + 1;
  if (spanDays > MAX_GRID_DAYS) { end = ymd(addDays(startD, MAX_GRID_DAYS - 1)); capped = true; }
  return { start, end, capped };
}

/** Split a range into month or week buckets, each with the range's dates that fall inside it. */
export function bucketize(start, end, group) {
  const startD = parseYmd(start), endD = parseYmd(end);
  const buckets = [];
  let capped = false;
  const push = (label, s, e) => {
    const dates = [];
    for (let d = new Date(s); d <= e; d = addDays(d, 1)) dates.push(ymd(d));
    if (!dates.length) return true;
    if (buckets.length >= MAX_SHEETS) { capped = true; return false; }
    buckets.push({ label, start: ymd(s), end: ymd(e), dates });
    return true;
  };
  if (group === 'week') {
    for (let cur = startOfWeek(startD); cur <= endD; cur = addDays(cur, 7)) {
      const wStart = cur < startD ? startD : cur;
      const wEndFull = addDays(cur, 6);
      const wEnd = wEndFull > endD ? endD : wEndFull;
      if (!push(`Wk ${ymd(cur)}`, wStart, wEnd)) break;
    }
  } else { // month
    for (let cur = new Date(startD.getFullYear(), startD.getMonth(), 1); cur <= endD;
         cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1)) {
      const mEndFull = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
      const mStart = cur < startD ? startD : cur;
      const mEnd = mEndFull > endD ? endD : mEndFull;
      if (!push(`${MONTHS_S[cur.getMonth()]} ${cur.getFullYear()}`, mStart, mEnd)) break;
    }
  }
  return { buckets, capped };
}

/**
 * Build the detailed timesheet workbook data, grouped employee -> date -> tasks and split
 * into month/week sheets. Two queries total regardless of sheet count.
 * EVERY in-scope employee appears (even with no entries), and EVERY date in the range
 * appears per employee in order; a date with no task carries an empty `tasks` array (the
 * renderer shows a "No entry" placeholder). super_admin always excluded; managers excluded
 * unless includeManagers is true.
 * Returns { range, capped, buckets: [{ label, dates, totalMinutes,
 *   employees: [{ uid, employee, email, totalMinutes,
 *     days: [{ date, totalMinutes, tasks: [{ client, task, minutes }] }] }] }] }
 */
export function detailData(period, userIds, includeManagers, dateFrom, dateTo, group) {
  const range = gridDateRange(period, dateFrom, dateTo);
  const { buckets, capped: bucketCapped } = bucketize(range.start, range.end, group);

  const roles = includeManagers ? ['employee', 'lead', 'manager'] : ['employee', 'lead'];
  let rWhere = `u.role != 'super_admin' AND u.role IN (${roles.map(() => '?').join(',')})`;
  const rArgs = [...roles];
  let ids = userIds;
  if (ids) {
    if (ids.length === 0) ids = [-1];
    rWhere += ` AND u.id IN (${ids.map(() => '?').join(',')})`;
    rArgs.push(...ids);
  }
  // Full roster — includes people with zero entries so they still appear in the sheet.
  const roster = db.prepare(
    `SELECT u.id AS uid, u.name AS employee, u.username AS email
     FROM users u WHERE ${rWhere} ORDER BY u.name ASC, u.id ASC`
  ).all(...rArgs);
  const rosterIds = roster.map(r => r.uid);

  // entries in range -> map "uid|date" -> [ {client, task, minutes} ] (chronological within a day)
  const byKey = new Map();
  if (rosterIds.length) {
    const rows = db.prepare(
      `SELECT e.user_id AS uid, e.entry_date AS date, e.client, e.task, e.minutes
       FROM entries e
       WHERE e.entry_date BETWEEN ? AND ? AND e.user_id IN (${rosterIds.map(() => '?').join(',')})
       ORDER BY e.created_at ASC`
    ).all(range.start, range.end, ...rosterIds);
    for (const r of rows) {
      const k = `${r.uid}|${r.date}`;
      let arr = byKey.get(k); if (!arr) { arr = []; byKey.set(k, arr); }
      arr.push({ client: r.client, task: r.task, minutes: r.minutes });
    }
  }

  const outBuckets = buckets.map(b => {
    let bucketTotal = 0;
    const employees = roster.map(u => {
      let empTotal = 0;
      const days = b.dates.map(date => {
        const tasks = byKey.get(`${u.uid}|${date}`) || [];
        const dayTotal = tasks.reduce((a, x) => a + x.minutes, 0);
        empTotal += dayTotal;
        return { date, dow: parseYmd(date).getDay(), totalMinutes: dayTotal, tasks }; // dow: 0=Sun..6=Sat
      });
      bucketTotal += empTotal;
      return { uid: u.uid, employee: u.employee, email: u.email, totalMinutes: empTotal, days };
    });
    return { label: b.label, dates: b.dates, totalMinutes: bucketTotal, employees };
  });

  return { range, capped: range.capped || bucketCapped, buckets: outBuckets };
}
