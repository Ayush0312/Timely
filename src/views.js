import { formatDuration, entryTime } from './stats.js';
import { ROLE_LABEL } from './auth.js';
import { getBrand, getRoleFeatures, getDesignation } from './db.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICON = {
  clock: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  back: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-6 3 4 5-8"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  chevr: '<path d="M9 18l6-6-6-6"/>',
  chevl: '<path d="M15 18l-6-6 6-6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  idcard: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2.2"/><path d="M5.5 16a3.5 3.5 0 0 1 7 0"/><path d="M15 9h4M15 13h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
};
function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
}
// favicon: custom logo when uploaded, otherwise the bolt mark
const FAVICON_DEFAULT = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%236366f1'/%3E%3Cpath d='M13 4 5 14h6l-1 6 8-10h-6l1-6z' fill='white'/%3E%3C/svg%3E";
function faviconTag(brand) { return `<link rel="icon" href="${brand.logo || FAVICON_DEFAULT}">`; }
function initials(name) { return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(); }
function teamTags(teams) { return (teams && teams.length) ? teams.map(t => `<span class="tag">${esc(t.name)}</span>`).join(' ') : '<span class="muted">—</span>'; }

/* ================= shell ================= */
export function shell({ user, active, title, subtitle, body, brand }) {
  brand = brand || getBrand();
  const rank = { employee: 0, lead: 1, manager: 2, super_admin: 3 };
  const nav = [
    { key: 'dashboard', href: '/dashboard', label: 'My Time', icon: 'clock', min: 0 },
    { key: 'insights', href: '/insights', label: 'Insights', icon: 'chart', min: 0 },
    { key: 'team', href: '/team', label: 'Team', icon: 'users', min: 1 },
    { key: 'organization', href: '/organization', label: 'Organization', icon: 'grid', min: 2 },
    { key: 'users', href: '/users', label: 'Users', icon: 'idcard', min: 2 },
    { key: 'export', href: '/export', label: 'Export', icon: 'download', min: 1 },
    { key: 'admin', href: '/admin', label: 'Manage', icon: 'settings', min: 2 },
    { key: 'logs', href: '/logs', label: 'Logs', icon: 'history', min: 3 },
    { key: 'feedback', href: '/feedback', label: 'Feedback', icon: 'mail', min: 0 },
  ];
  const feats = getRoleFeatures()[user.role] || new Set();
  const items = nav.filter(n => rank[user.role] >= n.min && (n.key === 'dashboard' || feats.has(n.key))).map(n =>
    `<a class="nav-item ${active === n.key ? 'active' : ''}" href="${n.href}">${icon(n.icon)}<span>${n.label}</span></a>`).join('');
  const brandMark = brand.logo ? `<img class="brand-logo" src="${brand.logo}" alt="">` : icon('bolt', 'brand-ic');
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script>(function(){try{var t=localStorage.getItem('theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<title>${esc(title || 'Home')} · ${esc(brand.name)}</title>${faviconTag(brand)}<link rel="stylesheet" href="/style.css"></head><body>
<div class="app">
  <aside class="sidebar">
    <div class="brand">${brandMark}<span>${esc(brand.name)}</span></div>
    <nav class="nav">${items}</nav>
    <div class="side-foot">
      <a class="side-foot-user" href="/account" title="Account settings">
        <div class="avatar">${esc(initials(user.name))}</div>
        <div class="who"><div class="who-name">${esc(user.name)}</div>
          <div class="who-role">${esc(user.role === 'super_admin' ? 'Super Admin'
            : (user.designation_id && getDesignation(user.designation_id)?.name) || ROLE_LABEL[user.role])}</div></div>
      </a>
      <div class="side-foot-actions">
        <button class="icon-btn theme-toggle" title="Toggle theme" aria-label="Toggle theme"><span class="ic-stack">${icon('sun', 'ic-sun')}${icon('moon', 'ic-moon')}</span><span class="btn-label">Theme</span></button>
        <form method="post" action="/logout"><button class="icon-btn" title="Log out" aria-label="Log out">${icon('logout')}<span class="btn-label">Log out</span></button></form>
      </div>
    </div>
  </aside>
  <main class="main">
    ${title ? `<header class="topbar"><div><h1>${esc(title)}</h1>${subtitle ? `<p class="sub">${esc(subtitle)}</p>` : ''}</div></header>` : '<div class="topbar-spacer"></div>'}
    <div class="content">${body}</div>
  </main>
</div>
<script>
  // chart panel toggle (dashboard-style 3-panel cards)
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-seg]'); if (!t) return;
    const g = t.closest('.chart-card');
    g.querySelectorAll('[data-seg]').forEach(b => b.classList.toggle('on', b === t));
    g.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('show', p.dataset.panel === t.dataset.seg));
  });
  // interactive chart tooltip
  const tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip);
  let hot = null;
  document.addEventListener('mousemove', e => {
    const hit = e.target.closest('.bar-hit');
    if (hit) {
      if (hit !== hot) {
        hot = hit;
        tip.innerHTML = '<span class="ct-label">' + hit.dataset.label + '</span><span class="ct-val">' + hit.dataset.human + '</span>';
        tip.classList.add('show');
        const svg = hit.closest('.chart-svg'); if (svg) svg.classList.add('hovering');
        const sib = hit.nextElementSibling; if (sib && sib.classList.contains('bar')) sib.classList.add('hot');
      }
      tip.style.left = e.clientX + 'px'; tip.style.top = (e.clientY - 14) + 'px';
    } else if (hot) {
      hot = null; tip.classList.remove('show');
      document.querySelectorAll('.chart-svg.hovering').forEach(s => s.classList.remove('hovering'));
      document.querySelectorAll('.bar.hot').forEach(b => b.classList.remove('hot'));
    }
  });
  // interactive duration picker (log-work card): steppers + quick-set chips, no typing needed
  const df = document.querySelector('[data-dur-form]');
  if (df) {
    const dp = df.querySelector('[data-dur-picker]');
    const hEl = dp.querySelector('[data-h]'), mEl = dp.querySelector('[data-m]');
    const hid = dp.querySelector('input[name=duration]'), out = df.querySelector('[data-dur]');
    let h = 1, m = 0;
    const pop = el => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
    const paint = (animH, animM) => {
      hEl.textContent = h; mEl.textContent = String(m).padStart(2, '0');
      const label = (h ? h + 'h' : '') + (h && m ? ' ' : '') + (m ? m + 'm' : '');
      hid.value = label; out.textContent = label ? '= ' + label : '';
      out.classList.toggle('bad', !label);
      if (animH) pop(hEl); if (animM) pop(mEl);
    };
    dp.addEventListener('click', e => {
      const bh = e.target.closest('[data-dh]'), bm = e.target.closest('[data-dm]');
      if (bh) h = Math.min(23, Math.max(0, h + +bh.dataset.dh));
      if (bm) {
        m += +bm.dataset.dm;
        if (m > 45) { if (h < 23) { h++; } m = 0; }
        else if (m < 0) { if (h > 0) { h--; m = 45; } else m = 0; }
      }
      if (bh || bm) paint(!!bh || m === 0, true);
    });
    df.querySelectorAll('[data-min]').forEach(b => b.addEventListener('click', () => {
      const v = +b.dataset.min; h = Math.floor(v / 60); m = v % 60; paint(true, true);
      df.querySelectorAll('[data-min]').forEach(x => x.classList.toggle('on', x === b));
    }));
    // premium add moment: frosted-blur overlay + drawing check, then submit
    const form = df.querySelector('form');
    form.addEventListener('submit', e => {
      if (h * 60 + m <= 0) { e.preventDefault(); dp.classList.remove('shake'); void dp.offsetWidth; dp.classList.add('shake'); return; }
      if (form.dataset.busy || !form.checkValidity() || reduced) return;
      e.preventDefault(); form.dataset.busy = '1';
      const ov = document.createElement('div'); ov.className = 'add-overlay';
      ov.innerHTML = '<div class="add-card"><svg viewBox="0 0 52 52" class="add-check">' +
        '<circle cx="26" cy="26" r="24"/><path d="M15 27.5l7.5 7.5L37 19"/></svg>' +
        '<div class="add-title">Logging your work</div><div class="add-sub"></div></div>';
      ov.querySelector('.add-sub').textContent =
        form.client.value.trim() + ' · ' + form.task.value.trim() + ' · ' + hid.value;
      document.body.appendChild(ov);
      setTimeout(() => form.submit(), 950);
    });
    paint();
  }
  // success toast after the add (auto-dismisses; URL cleaned so refresh won't re-show)
  const toast = document.querySelector('[data-toast]');
  if (toast) {
    if (location.search) history.replaceState(null, '', location.pathname);
    setTimeout(() => { toast.classList.add('out'); setTimeout(() => toast.remove(), 380); }, 2300);
  }
  // click ripple on buttons & chips (premium micro-interaction)
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('.btn-primary, .chip, .dur-btn, .icon-btn, .seg button, .seg a');
    if (!b) return;
    const rect = b.getBoundingClientRect(), d = Math.max(rect.width, rect.height) * 1.6;
    const r = document.createElement('span'); r.className = 'ripple';
    r.style.width = r.style.height = d + 'px';
    r.style.left = (e.clientX - rect.left - d / 2) + 'px';
    r.style.top = (e.clientY - rect.top - d / 2) + 'px';
    b.appendChild(r); setTimeout(() => r.remove(), 650);
  });
  // animated count-up for durations ([data-countup] -> "Xh Ym") and integers ([data-countint])
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmtDur = m => { const h = Math.floor(m / 60), mm = m % 60; return h ? (mm ? h + 'h ' + mm + 'm' : h + 'h') : mm + 'm'; };
  const animateNum = (el, target, fmt) => {
    if (reduced || target === 0) { el.textContent = fmt(target); return; }
    const t0 = performance.now(), dur = 850;
    const tick = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(target * e)); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  document.querySelectorAll('[data-countup]').forEach(el => animateNum(el, +el.dataset.countup, fmtDur));
  document.querySelectorAll('[data-countint]').forEach(el => animateNum(el, +el.dataset.countint, n => String(n)));
  // theme toggle (persisted)
  const tt = document.querySelector('.theme-toggle');
  if (tt) tt.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme')
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
  });
  // time-aware greeting + live clock (uses the viewer's local time)
  const gEl = document.querySelector('[data-greet]');
  if (gEl) {
    const name = gEl.dataset.greet;
    const clock = document.querySelector('[data-clock]');
    const IST = 'Asia/Kolkata';
    const paint = () => {
      const d = new Date();
      const h = parseInt(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: IST }).format(d), 10) % 24;
      const part = h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night';
      gEl.textContent = part + ', ' + name;
      if (clock) clock.textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: IST })
        + ' · ' + d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: IST }) + ' IST';
    };
    paint(); setInterval(paint, 15000);
  }
  // logo upload -> data URL preview
  const lf = document.querySelector('[data-logo-form]');
  if (lf) {
    const inp = lf.querySelector('[data-logo-input]'), hid = lf.querySelector('[data-logo-data]'), prev = lf.querySelector('.logo-preview');
    inp.addEventListener('change', () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 400 * 1024) { alert('Image too large — please use one under ~300 KB.'); inp.value = ''; return; }
      const r = new FileReader();
      r.onload = () => { hid.value = r.result; prev.innerHTML = '<img src="' + r.result + '" alt="">'; };
      r.readAsDataURL(f);
    });
  }
  // Render every stored timestamp in India time (IST), regardless of the viewer's browser timezone.
  document.querySelectorAll('.local-time').forEach(el => {
    const dt = el.getAttribute('datetime');
    if (dt) {
      const d = new Date(dt);
      if (!isNaN(d.getTime())) el.textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    }
  });
  document.querySelectorAll('.local-datetime').forEach(el => {
    const dt = el.getAttribute('datetime');
    if (dt) {
      const d = new Date(dt);
      if (!isNaN(d.getTime())) el.textContent = d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    }
  });
</script></body></html>`;
}

export function loginPage({ error }) {
  const brand = getBrand();
  const mark = brand.logo ? `<img class="brand-logo" src="${brand.logo}" alt="">` : icon('bolt', 'brand-ic');
  const feat = (ico, t, s) => `<li class="lf"><span class="lf-ic">${icon(ico)}</span><span><b>${esc(t)}</b><span>${esc(s)}</span></span></li>`;
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script>(function(){try{var t=localStorage.getItem('theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<title>Sign in · ${esc(brand.name)}</title>${faviconTag(brand)}<link rel="stylesheet" href="/style.css"></head><body class="login-body">
<div class="login-orbs"><span></span><span></span><span></span></div>
<div class="login-shell">
  <section class="login-brandside">
    <div class="brand">${mark}<span>${esc(brand.name)}</span></div>
    <h1 class="login-head">Track your <span class="grad">time</span>.</h1>
    <p class="login-lede">Log your work. See where the time goes.</p>
    <ul class="login-feats">
      ${feat('bolt', 'Quick', 'Add an entry in seconds.')}
      ${feat('chart', 'Clear', 'Insights by week, month and year.')}
      ${feat('users', 'Together', 'Built for teams of any size.')}
    </ul>
  </section>
  <section class="login-panel">
    <div class="login-card">
      <div class="brand center login-card-brand">${mark}<span>${esc(brand.name)}</span></div>
      <h2 class="login-title">Welcome back</h2>
      <p class="login-tag">Sign in to your workspace</p>
      ${error ? `<div class="flash error">${esc(error)}</div>` : ''}
      <form method="post" action="/login" class="login-form">
        <label>Username</label>
        <div class="in-wrap">${icon('idcard', 'in-ic')}<input type="text" name="username" required autofocus autocomplete="username" placeholder="you"></div>
        <label>Password</label>
        <div class="in-wrap">${icon('bolt', 'in-ic')}<input type="password" name="password" required autocomplete="current-password" placeholder="••••••••"></div>
        <button type="submit" class="btn-primary full login-btn">Sign in ${icon('chevr')}</button>
      </form>
    </div>
    <p class="login-foot">© ${esc(brand.name)} · Developed by Ayush Singh</p>
  </section>
</div></body></html>`;
}

/* minimal “correct password” flash — instant check + name, then straight to the dashboard */
export function loginSuccessPage({ name }) {
  const brand = getBrand();
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="1;url=/dashboard">
<script>(function(){try{var t=localStorage.getItem('theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<title>Welcome · ${esc(brand.name)}</title>${faviconTag(brand)}<link rel="stylesheet" href="/style.css"></head><body class="login-body">
<div class="success-mini"><span class="success-mini-ic">${icon('check')}</span><span class="success-mini-txt">Welcome, ${esc(name.split(' ')[0])}</span></div>
<script>setTimeout(function(){ location.replace('/dashboard'); }, 450);</script>
</body></html>`;
}

/* ================= professional chart ================= */
function tickLabel(m) {
  if (m === 0) return '0';
  if (m < 60) return `${m}m`;
  return m % 60 === 0 ? `${m / 60}h` : `${(m / 60).toFixed(1)}h`;
}
function compactVal(m) {
  if (m <= 0) return '';
  if (m < 60) return `${m}m`;
  const h = m / 60;
  return h >= 10 ? `${Math.round(h)}h` : `${Math.round(h * 10) / 10}h`;
}

export function proChart(chart, gid, { everyN = 1, values = false } = {}) {
  const W = 900, H = 250, padL = 48, padR = 14, padT = 20, padB = 32;
  const innerW = W - padL - padR, innerH = H - padT - padB, base = padT + innerH;
  const steps = [15, 30, 60, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1200, 1800, 2400, 3000, 3600, 4800, 6000];
  const step = steps.find(s => s * 4 >= chart.max) || Math.ceil(chart.max / 240) * 60;
  const yMax = step * 4;
  const n = chart.bars.length, slot = innerW / n, barW = Math.min(36, slot * 0.6);

  let grid = '';
  for (let g = 0; g <= 4; g++) {
    const y = base - (innerH / 4) * g;
    grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="grid"/>`;
    grid += `<text x="${padL - 9}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="ytick">${tickLabel(step * g)}</text>`;
  }

  let bars = '';
  chart.bars.forEach((b, i) => {
    const bh = Math.max((b.value / yMax) * innerH, b.value ? 3 : 0);
    const cx = padL + i * slot + slot / 2, x = cx - barW / 2, y = base - bh;
    bars += `<rect class="bar-hit" x="${(cx - slot / 2).toFixed(1)}" y="${padT}" width="${slot.toFixed(1)}" height="${innerH}" fill="transparent" data-label="${esc(String(b.full))}" data-human="${formatDuration(b.value)}"/>`;
    bars += `<rect class="bar" style="--d:${i * 16}ms" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${b.value ? `url(#barg-${gid})` : 'var(--track)'}"/>`;
    if (values && b.value > 0) bars += `<text class="bar-val" x="${cx.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle">${compactVal(b.value)}</text>`;
    if (i % everyN === 0 || i === n - 1) bars += `<text x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle" class="axis">${esc(String(b.label))}</text>`;
  });

  // average line across non-zero periods
  const nz = chart.bars.filter(b => b.value > 0);
  let avg = '';
  if (nz.length >= 2) {
    const a = nz.reduce((s, b) => s + b.value, 0) / nz.length;
    const y = base - (a / yMax) * innerH;
    avg = `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="avg-line"/>
           <text x="${W - padR}" y="${(y - 6).toFixed(1)}" text-anchor="end" class="avg-lab">avg ${compactVal(Math.round(a))}</text>`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="none">
    <defs><linearGradient id="barg-${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs>
    ${grid}${bars}${avg}</svg>`;
}

/* ================= shared cards ================= */
// items: { label, min } duration count-up | { label, count } integer count-up | { label, text } static
function statCards(items) {
  const icons = ['clock', 'calendar', 'chart', 'bolt'];
  return `<div class="cards">${items.map((it, i) => {
    let val;
    if (it.min != null) val = `<div class="stat-value" data-countup="${it.min}">${formatDuration(it.min)}</div>`;
    else if (it.count != null) val = `<div class="stat-value" data-countint="${it.count}">${it.count}</div>`;
    else val = `<div class="stat-value">${esc(it.text)}</div>`;
    return `<div class="stat"><div class="stat-ic v${i % 4}">${icon(icons[i % 4])}</div>
      <div><div class="stat-label">${esc(it.label)}</div>${val}</div></div>`;
  }).join('')}</div>`;
}

function chartPanel(key, show, caption, total, svg) {
  return `<div data-panel="${key}" class="chart-panel ${show ? 'show' : ''}">
    <div class="chart-cap"><span class="chart-cap-label">${esc(caption)}</span><span class="chart-cap-total">${formatDuration(total)}</span></div>
    ${svg}</div>`;
}
function chartCard(stats) {
  const dim = stats.monthChart.bars.length;
  return `<div class="card chart-card">
    <div class="card-head"><h3>Hours logged</h3>
      <div class="seg"><button data-seg="week" class="on">Week</button><button data-seg="month">Month</button></div></div>
    ${chartPanel('week', true, stats.weekRange, stats.weekMinutes, proChart(stats.weekChart, 'w', { values: true }))}
    ${chartPanel('month', false, stats.monthLabel, stats.monthMinutes, proChart(stats.monthChart, 'm', { everyN: dim > 20 ? 3 : 1 }))}
  </div>`;
}

function breakdownCard(rows, heading, icoName) {
  const max = Math.max(1, ...rows.map(b => b.minutes));
  return `<div class="card"><div class="card-head"><h3>${icon(icoName)} ${esc(heading)}</h3></div>
    ${rows.length === 0 ? `<p class="muted">No time logged in this period.</p>` : `
    <div class="cbreak">${rows.map(b => `<div class="cbreak-row">
      <div class="cbreak-head"><span class="cbreak-name" title="${esc(b.label)}">${esc(b.label)}</span><span class="cbreak-val">${formatDuration(b.minutes)}</span></div>
      <div class="cbreak-track"><div class="cbreak-fill" style="width:${Math.round(b.minutes / max * 100)}%"></div></div></div>`).join('')}</div>`}</div>`;
}

function entriesTable(entries, { showDate = false, showActions = false, highlightFirst = false, adminDelete = false, adminUserId = null, period = 'month', showAssignedBy = null } = {}) {
  if (entries.length === 0) return `<p class="muted">No entries in this period.</p>`;
  // show the "Assigned by" column when any entry carries an assigner (or when explicitly forced)
  const asg = showAssignedBy != null ? showAssignedBy : entries.some(e => e.assigned_by);
  return `<table><thead><tr>
    ${showDate ? '<th>Date</th>' : ''}<th>Client</th><th>Task</th>${asg ? '<th>Assigned by</th>' : ''}<th>Logged at</th><th class="right">Duration</th>${showActions || adminDelete ? '<th></th>' : ''}</tr></thead>
    <tbody>${entries.map((e, i) => `<tr${highlightFirst && i === 0 ? ' class="row-new"' : ''}>
      ${showDate ? `<td class="muted mono">${esc(e.entry_date)}</td>` : ''}
      <td><span class="tag">${esc(e.client)}</span></td><td>${esc(e.task)}</td>
      ${asg ? `<td>${e.assigned_by ? esc(e.assigned_by) : '<span class="muted">—</span>'}</td>` : ''}
      <td class="muted mono"><time class="local-time" datetime="${esc(e.created_at)}">${esc(entryTime(e.created_at))}</time></td>
      <td class="right mono">${formatDuration(e.minutes)}</td>
      ${showActions ? `<td class="right"><form method="post" action="/entries/${e.id}/delete"><button class="link-btn">Remove</button></form></td>` : ''}
      ${adminDelete ? `<td class="right"><form method="post" action="/admin/users/${adminUserId}/entries/${e.id}/delete?period=${period}" onsubmit="return confirm('Delete this entry?')"><button class="link-btn danger-link">Delete</button></form></td>` : ''}
    </tr>`).join('')}</tbody></table>`;
}

function logWorkCard(clients, { allowPastDays = 0, todayStr = '', assignedBy = { applies: false } } = {}) {
  // Compute min date for the date picker
  let minDate = todayStr;
  if (allowPastDays > 0 && todayStr) {
    const d = new Date(todayStr + 'T00:00:00');
    d.setDate(d.getDate() - allowPastDays);
    minDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const dateField = allowPastDays > 0
    ? `<div class="fld"><label>Date</label><input type="date" name="entry_date" value="${esc(todayStr)}" min="${esc(minDate)}" max="${esc(todayStr)}" required></div>`
    : `<input type="hidden" name="entry_date" value="${esc(todayStr)}">`;
  const asgField = assignedBy.applies
    ? `<div class="fld"><label>Assigned by${assignedBy.required ? '' : ' <span class="muted" style="font-weight:400">(optional)</span>'}</label>
        <input type="text" name="assigned_by" list="assignerlist" placeholder="Who assigned this?" ${assignedBy.required ? 'required' : ''} maxlength="120">
        <datalist id="assignerlist">${(assignedBy.suggestions || []).map(s => `<option value="${esc(s)}">`).join('')}</datalist></div>`
    : '';
  return `<div class="card entry-card" data-dur-form>
    <div class="card-head"><h3>${icon('briefcase')} Log work</h3>${allowPastDays > 0 ? `<span class="pill">Past ${allowPastDays} days allowed</span>` : ''}</div>
    <form method="post" action="/entries" class="entry-form">
      <div class="fld"><label>Client</label><input type="text" name="client" list="clientlist" placeholder="e.g. Acme Corp" required>
        <datalist id="clientlist">${clients.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="fld grow"><label>Task</label><input type="text" name="task" placeholder="What did you work on?" required></div>
      ${asgField}
      ${dateField}
      <div class="fld"><label>Duration</label>
        <div class="dur-picker" data-dur-picker>
          <div class="dur-unit">
            <button type="button" class="dur-btn" data-dh="-1" aria-label="One hour less">−</button>
            <div class="dur-val"><b data-h>1</b><span>h</span></div>
            <button type="button" class="dur-btn" data-dh="1" aria-label="One hour more">+</button>
          </div>
          <div class="dur-unit">
            <button type="button" class="dur-btn" data-dm="-15" aria-label="Fifteen minutes less">−</button>
            <div class="dur-val"><b data-m>00</b><span>m</span></div>
            <button type="button" class="dur-btn" data-dm="15" aria-label="Fifteen minutes more">+</button>
          </div>
          <input type="hidden" name="duration" value="1h">
        </div></div>
      <button type="submit" class="btn-primary">Add</button>
    </form>
    <div class="entry-foot">
      <div class="presets"><span class="presets-label">Quick set:</span>
        <button type="button" class="chip" data-min="30">30m</button>
        <button type="button" class="chip" data-min="60">1h</button>
        <button type="button" class="chip" data-min="90">1h 30m</button>
        <button type="button" class="chip" data-min="120">2h</button>
        <button type="button" class="chip" data-min="240">4h</button>
        <button type="button" class="chip" data-min="480">8h</button></div>
      <span class="dur-badge" data-dur>= 1h</span>
    </div>
  </div>`;
}

/* ================= landing (premium hero) ================= */
function sparkSvg(spark) {
  const W = 210, H = 70, gap = 7, bw = (W - gap * 6) / 7;
  let out = '';
  spark.bars.forEach((b, i) => {
    const bh = Math.max((b.value / spark.max) * 52, b.value ? 3 : 2);
    const x = i * (bw + gap), y = 56 - bh;
    out += `<rect class="spark-bar" style="--d:${200 + i * 45}ms" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${b.value ? 'url(#sparkg)' : 'rgba(128,134,158,.25)'}"><title>${esc(b.full)}: ${formatDuration(b.value)}</title></rect>`;
    out += `<text x="${(x + bw / 2).toFixed(1)}" y="68" text-anchor="middle" class="spark-lab">${esc(b.label)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="spark">
    <defs><linearGradient id="sparkg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a5b4fc"/><stop offset="1" stop-color="#818cf8"/></linearGradient></defs>${out}</svg>`;
}

export function dashboardBody({ firstName, greet, dateStr, stats, spark, todayEntries, clients, added, allowPastDays, todayStr, assignedBy }) {
  return `
  ${added ? `<div class="toast" data-toast>${icon('check')}<span>Task added</span></div>` : ''}
  <section class="hero">
    <div class="hero-main">
      <div class="hero-hi" data-greet="${esc(firstName)}">${esc(greet)}</div>
      <div class="hero-date" data-clock>${esc(dateStr)}</div>
      <div class="hero-big"><span class="hero-num" data-countup="${stats.todayMinutes}">${formatDuration(stats.todayMinutes)}</span><span class="hero-big-label">logged today</span></div>
      <div class="hero-chips">
        <span class="chip-stat"><b>${formatDuration(stats.weekMinutes)}</b>this week</span>
        <span class="chip-stat"><b>${formatDuration(stats.monthMinutes)}</b>this month</span>
      </div>
    </div>
    <div class="hero-side">
      <div class="hero-side-cap">Last 7 days</div>
      ${sparkSvg(spark)}
      <a class="hero-link" href="/insights">Open insights ${icon('chevr')}</a>
    </div>
  </section>

  ${logWorkCard(clients, { allowPastDays: allowPastDays || 0, todayStr: todayStr || '', assignedBy: assignedBy || { applies: false } })}

  <div class="card"><div class="card-head"><h3>Today's tasks</h3><span class="pill">${formatDuration(stats.todayMinutes)}</span></div>
    ${entriesTable(todayEntries, { showActions: true, highlightFirst: added })}</div>

  <a class="explore" href="/insights">
    <span class="explore-ic">${icon('chart')}</span>
    <span class="explore-txt"><b>Insights</b><span>Interactive charts, history by year · month · week, and client & task breakdowns</span></span>
    <span class="explore-go">${icon('chevr')}</span>
  </a>`;
}

/* ================= period controls (shared: insights + organization) ================= */
function periodControls({ basePath, baseParams, view, years, repY, repM, weekOptions, selectedWeek, curYear, curMonth, monthsShort, isCurrent }) {
  const u = (over) => {
    const p = new URLSearchParams();
    const merged = { ...baseParams, ...over };
    for (const k of ['view', 'anchor', 'user']) if (merged[k]) p.set(k, merged[k]);
    const qs = p.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const pad2 = n => String(n).padStart(2, '0');
  const tabAnchor = (v) => {
    if (v === 'year') return String(repY);
    if (v === 'month') return `${repY}-${pad2(repM)}`;
    return `${repY}-${pad2(repM)}-01`;
  };
  // proper single-select lists: Year (always), Month (month/week), Week (week)
  const yearField = `<label class="nav-lab">Year</label>
    <select class="sel" onchange="location.href=this.value">${years.map(yr => {
      const y = +yr;
      const anchor = view === 'year' ? yr : view === 'month' ? `${yr}-${pad2(repM)}` : `${yr}-${pad2(repM)}-01`;
      return `<option value="${u({ anchor })}" ${y === repY ? 'selected' : ''}>${yr}</option>`;
    }).join('')}</select>`;
  const monthField = (view === 'month' || view === 'week') ? `<label class="nav-lab">Month</label>
    <select class="sel" onchange="location.href=this.value">${monthsShort.map((m, i) => {
      const mm = pad2(i + 1);
      const future = repY === curYear && (i + 1) > curMonth;
      const anchor = view === 'month' ? `${repY}-${mm}` : `${repY}-${mm}-01`;
      return `<option value="${u({ anchor })}" ${(i + 1) === repM ? 'selected' : ''} ${future ? 'disabled' : ''}>${m}</option>`;
    }).join('')}</select>` : '';
  const weekField = (view === 'week') ? `<label class="nav-lab">Week</label>
    <select class="sel" onchange="location.href=this.value">${weekOptions.map(w =>
      `<option value="${u({ anchor: w.anchor })}" ${w.anchor === selectedWeek ? 'selected' : ''}>${esc(w.label)}</option>`).join('')}</select>` : '';
  return `
  <div class="card ins-controls">
    <div class="seg">
      <a href="${u({ view: 'week', anchor: tabAnchor('week') })}" class="${view === 'week' ? 'on' : ''}">Week</a>
      <a href="${u({ view: 'month', anchor: tabAnchor('month') })}" class="${view === 'month' ? 'on' : ''}">Month</a>
      <a href="${u({ view: 'year', anchor: tabAnchor('year') })}" class="${view === 'year' ? 'on' : ''}">Year</a>
    </div>
    <div class="ins-nav">
      <div class="nav-field">${yearField}</div>
      ${monthField ? `<div class="nav-field">${monthField}</div>` : ''}
      ${weekField ? `<div class="nav-field">${weekField}</div>` : ''}
      ${isCurrent ? '' : `<a class="link-view" href="${u({ anchor: null })}">Jump to now</a>`}
    </div>
  </div>`;
}

/* ================= insights (navigable history) ================= */
export function insightsBody({ data, view, years, repY, repM, weekOptions, selectedWeek, curYear, curMonth, monthsShort, clientRows, taskRows, entries, baseParams }) {
  const unitLabel = data.unit === 'month' ? 'Active months' : 'Active days';
  const avgLabel = data.unit === 'month' ? 'Avg per month' : 'Avg per day';

  return `
  ${periodControls({ basePath: '/insights', baseParams, view, years, repY, repM, weekOptions, selectedWeek, curYear, curMonth, monthsShort, isCurrent: data.isCurrent })}

  ${statCards([
    { label: 'Total', min: data.total },
    { label: unitLabel, count: data.activeCount },
    { label: avgLabel, min: data.avg },
    data.best ? { label: 'Busiest', min: data.best.value } : { label: 'Busiest', text: '—' },
  ])}

  <div class="card chart-card">
    <div class="card-head"><h3>Hours logged</h3><span class="pill">${esc(data.caption)}</span></div>
    <div class="chart-cap"><span class="chart-cap-label">${data.best ? 'Busiest: ' + esc(data.best.label) : ''}</span><span class="chart-cap-total">${formatDuration(data.total)}</span></div>
    ${proChart(data.chart, 'nav', { everyN: data.chart.bars.length > 20 ? 3 : 1, values: data.chart.bars.length <= 12 })}
  </div>

  <div class="grid-2">
    ${breakdownCard(clientRows, 'Time by client', 'briefcase')}
    ${breakdownCard(taskRows, 'Time by task', 'list')}
  </div>

  ${entries ? `<div class="card"><div class="card-head"><h3>Entries</h3><span class="pill">${esc(data.caption)}</span></div>
    ${entriesTable(entries, { showDate: data.view !== 'day' })}</div>` : ''}`;
}

/* ================= drill-down ================= */
export function userDetailBody({ target, teams, stats, clientRows, taskRows, entries, period, backHref, canDeleteEntries, deleted }) {
  const periods = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All']];
  const desigLabel = target.designation_name || ROLE_LABEL[target.role];
  return `
  <a class="back" href="${backHref}">${icon('back')} Back</a>
  ${deleted ? `<div class="flash success sent-flash">${icon('check')} ${deleted === 'all' ? 'All entries deleted.' : 'Entry deleted.'}</div>` : ''}
  <div class="card detail-head">
    <div class="avatar lg">${esc(initials(target.name))}</div>
    <div><div class="detail-name">${esc(target.name)}</div>
      <div class="muted">${esc(desigLabel)} · ${ROLE_LABEL[target.role]} access · @${esc(target.username)}</div>
      <div class="detail-teams">${teamTags(teams)}</div></div>
    <a class="btn-primary detail-cta" href="/insights?user=${target.id}">${icon('chart')} Full history</a>
  </div>
  ${statCards([
    { label: 'Today', min: stats.todayMinutes },
    { label: 'This week', min: stats.weekMinutes },
    { label: 'This month', min: stats.monthMinutes },
  ])}
  ${chartCard(stats)}
  <div class="grid-2">${breakdownCard(clientRows, 'Time by client (this week)', 'briefcase')}${breakdownCard(taskRows, 'Time by task (this week)', 'list')}</div>
  <div class="card"><div class="card-head"><h3>Entries</h3>
    <div class="seg">${periods.map(([p, l]) => `<a class="${period === p ? 'on' : ''}" href="?period=${p}">${l}</a>`).join('')}</div></div>
    ${canDeleteEntries && entries.length > 0 ? `<div class="card-actions" style="margin-bottom:12px"><form method="post" action="/admin/users/${target.id}/entries/delete-all" onsubmit="return confirm('Delete ALL ${entries.length} entries for ${esc(target.name)}? This cannot be undone.')"><button class="link-btn danger-link">Delete all entries (${entries.length})</button></form></div>` : ''}
    ${entriesTable(entries, { showDate: period !== 'day', adminDelete: canDeleteEntries, adminUserId: canDeleteEntries ? target.id : null, period })}</div>`;
}

/* ================= team ================= */
export function teamBody({ team, members, teams, canSwitch, stats, clientRows, taskRows }) {
  const switcher = canSwitch ? `<div class="card ins-controls"><form method="get" class="entry-form" style="width:100%">
    <div class="fld grow"><label>Team</label>
      <select name="team" class="sel" onchange="this.form.submit()">${teams.map(t => `<option value="${t.id}" ${team && team.id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
    </form></div>` : '';
  if (!team) return `${switcher}<div class="card"><p class="muted">No team assigned. Ask an admin to add you to a team.</p></div>`;
  const active = members.filter(m => m.today > 0).length;
  const comparison = [...members].sort((a, b) => b.week - a.week).map(m => ({ label: m.name, minutes: m.week }));
  return `
  ${switcher}
  ${statCards([
    { label: 'Today', min: stats.todayMinutes },
    { label: 'This week', min: stats.weekMinutes },
    { label: 'This month', min: stats.monthMinutes },
    { label: 'Active today', count: active },
  ])}
  ${chartCard(stats)}
  <div class="grid-2">
    ${breakdownCard(comparison, 'Members — hours this week', 'users')}
    ${breakdownCard(clientRows, 'Time by client (this week)', 'briefcase')}
  </div>
  ${breakdownCard(taskRows, 'Time by task (this week)', 'list')}
  <div class="card"><div class="card-head"><h3>${esc(team.name)} — members</h3><span class="pill">${members.length} ${members.length === 1 ? 'member' : 'members'}</span></div>
    <div class="table-scroll"><table><thead><tr><th>Member</th><th>Role</th><th class="right">Today</th><th class="right">Week</th><th class="right">Month</th><th></th></tr></thead>
    <tbody>${members.map(m => `<tr>
      <td><a class="member" href="/user/${m.id}"><span class="avatar sm">${esc(initials(m.name))}</span>${esc(m.name)}</a></td>
      <td><span class="tag">${ROLE_LABEL[m.role]}</span></td>
      <td class="right mono">${formatDuration(m.today)}</td><td class="right mono">${formatDuration(m.week)}</td><td class="right mono">${formatDuration(m.month)}</td>
      <td class="right"><a class="link-view" href="/user/${m.id}">View</a></td></tr>`).join('')}</tbody></table></div></div>`;
}

/* ================= users directory (manager+) ================= */
export function usersBody({ rows, teams, roles, filters }) {
  const opt = (val, label, cur) => `<option value="${esc(String(val))}" ${String(cur) === String(val) ? 'selected' : ''}>${esc(label)}</option>`;
  return `
  <div class="card ins-controls">
    <form method="get" class="entry-form" style="width:100%">
      <div class="fld grow"><label>Search</label><input type="text" name="q" value="${esc(filters.q || '')}" placeholder="Name or username…"></div>
      <div class="fld"><label>Team</label><select name="team" class="sel" onchange="this.form.submit()"><option value="">All teams</option>${teams.map(t => opt(t.id, t.name, filters.team)).join('')}</select></div>
      <div class="fld"><label>Role</label><select name="role" class="sel" onchange="this.form.submit()"><option value="">All roles</option>${roles.map(r => opt(r, ROLE_LABEL[r], filters.role)).join('')}</select></div>
      <button type="submit" class="btn-primary">${icon('search')} Search</button>
      ${(filters.q || filters.team || filters.role) ? `<a class="link-view" style="align-self:center" href="/users">Clear</a>` : ''}
    </form>
  </div>
  <div class="card"><div class="card-head"><h3>${icon('idcard')} People</h3><span class="pill">${rows.length}</span></div>
    ${rows.length === 0 ? `<p class="muted">No users match these filters.</p>` : `
    <div class="table-scroll"><table><thead><tr><th>Name</th><th>Role</th><th>Teams</th><th class="right">Today</th><th class="right">Week</th><th class="right">Month</th><th></th></tr></thead>
    <tbody>${rows.map(u => `<tr>
      <td><a class="member" href="/user/${u.id}"><span class="avatar sm">${esc(initials(u.name))}</span><span><div>${esc(u.name)}</div><div class="muted" style="font-size:12px">@${esc(u.username)}</div></span></a></td>
      <td><span class="tag">${ROLE_LABEL[u.role]}</span></td>
      <td>${teamTags(u.teams)}</td>
      <td class="right mono">${formatDuration(u.today)}</td><td class="right mono">${formatDuration(u.week)}</td><td class="right mono">${formatDuration(u.month)}</td>
      <td class="right"><a class="link-view" href="/user/${u.id}">View</a></td></tr>`).join('')}</tbody></table></div>`}
  </div>`;
}

/* ================= organization ================= */
export function organizationBody({ data, view, years, repY, repM, weekOptions, selectedWeek, curYear, curMonth, monthsShort, clientRows, taskRows, teamRows }) {
  const unitLabel = data.unit === 'month' ? 'Active months' : 'Active days';
  const avgLabel = data.unit === 'month' ? 'Avg per month' : 'Avg per day';
  return `
  ${periodControls({ basePath: '/organization', baseParams: { view }, view, years, repY, repM, weekOptions, selectedWeek, curYear, curMonth, monthsShort, isCurrent: data.isCurrent })}
  ${statCards([
    { label: 'Total', min: data.total },
    { label: unitLabel, count: data.activeCount },
    { label: avgLabel, min: data.avg },
    { label: 'Teams', count: teamRows.length },
  ])}
  <div class="card chart-card">
    <div class="card-head"><h3>Hours logged — organization</h3><span class="pill">${esc(data.caption)}</span></div>
    <div class="chart-cap"><span class="chart-cap-label">${data.best ? 'Busiest: ' + esc(data.best.label) : ''}</span><span class="chart-cap-total">${formatDuration(data.total)}</span></div>
    ${proChart(data.chart, 'org', { everyN: data.chart.bars.length > 20 ? 3 : 1, values: data.chart.bars.length <= 12 })}
  </div>
  <div class="grid-2">${breakdownCard(clientRows, 'Time by client', 'briefcase')}${breakdownCard(taskRows, 'Time by task', 'list')}</div>
  <div class="card"><div class="card-head"><h3>Teams</h3><a class="link-view" href="/export">${icon('download')} Export</a></div>
    <table><thead><tr><th>Team</th><th class="right">People</th><th class="right">Today</th><th class="right">Week</th><th class="right">Month</th><th></th></tr></thead>
    <tbody>${teamRows.map(t => `<tr>
      <td><div class="team-cell"><span>${esc(t.name)}</span>
        <span class="avatars">${(t.people || []).slice(0, 5).map(n => `<span class="avatar sm" title="${esc(n)}">${esc(initials(n))}</span>`).join('')}${(t.people || []).length > 5 ? `<span class="avatar sm more">+${t.people.length - 5}</span>` : ''}</span></div></td>
      <td class="right">${t.members}</td>
      <td class="right mono">${formatDuration(t.today)}</td><td class="right mono">${formatDuration(t.week)}</td><td class="right mono">${formatDuration(t.month)}</td>
      <td class="right"><a class="link-view" href="/team?team=${t.id}">Open</a></td></tr>`).join('')}</tbody></table></div>`;
}

/* ================= export ================= */
function exportXlsxPreview(detail) {
  if (!detail || !detail.buckets || detail.buckets.length === 0) {
    return `<div class="card"><div class="card-head"><h3>Preview</h3></div><p class="muted">No data for the current selection.</p></div>`;
  }
  const cls = (...p) => { const c = p.filter(Boolean).join(' '); return c ? ` class="${c}"` : ''; };
  const names = detail.buckets.map(b => b.label);
  const shown = names.slice(0, 12).map(esc).join(', ') + (names.length > 12 ? ', …' : '');
  const b = detail.buckets.find(x => x.employees.some(e => e.totalMinutes > 0)) || detail.buckets[0];
  const rowsOf = emp => emp.days.reduce((a, d) => a + Math.max(1, d.tasks.length), 0);
  const totalRows = b.employees.reduce((a, e) => a + rowsOf(e), 0);
  const CAP = 200;
  const shownEmps = []; let acc = 0;
  for (const emp of b.employees) { shownEmps.push(emp); acc += rowsOf(emp); if (acc >= CAP) break; } // whole employees only (keeps rowspans valid)

  const trs = [];
  for (const emp of shownEmps) {
    const er = rowsOf(emp);
    let firstEmp = true;
    for (const day of emp.days) {
      const wknd = (day.dow === 0 || day.dow === 6) ? 'sat' : '';
      const dateCell = `${esc(day.date)}${wknd ? ` <span class="sat-badge">${day.dow === 6 ? 'Sat' : 'Sun'}</span>` : ''}`;
      const list = day.tasks.length ? day.tasks : [null];
      let firstDay = true;
      for (const t of list) {
        trs.push('<tr>'
          + (firstEmp ? `<td rowspan="${er}"><b>${esc(emp.employee)}</b></td><td class="muted" rowspan="${er}">${esc(emp.email || '—')}</td>` : '')
          + (firstDay ? `<td${cls('mono', wknd)} rowspan="${Math.max(1, day.tasks.length)}">${dateCell}</td>` : '')
          + (t ? `<td${cls(wknd)}><span class="tag">${esc(t.client)}</span></td><td${cls(wknd)}>${esc(t.task)}</td><td${cls('right', 'mono', wknd)}>${formatDuration(t.minutes)}</td>`
               : `<td${cls('muted', wknd)}>—</td><td${cls('muted', wknd)}><i>No entry</i></td><td${cls('right', 'muted', wknd)}>—</td>`)
          + '</tr>');
        firstEmp = false; firstDay = false;
      }
    }
  }
  const note = acc < totalRows
    ? `<p class="muted" style="margin:12px 4px 0; font-size:12px">Showing the first ${shownEmps.length} of ${b.employees.length} employees (${acc} of ${totalRows} rows) in this tab — the download has everyone.</p>`
    : '';
  return `<div class="card"><div class="card-head"><h3>Preview</h3><span class="pill">${detail.buckets.length} ${detail.buckets.length === 1 ? 'sheet' : 'sheets'}</span></div>
    <p class="muted" style="margin-top:0">Tabs: <b>${shown}</b>.${detail.capped ? ' <b>Truncated</b> to the size limit — narrow the range.' : ''} Every employee and every date up to today appears; a day with no work shows <b>No entry</b>, and weekends (<span class="sat-badge">Sat</span>/<span class="sat-badge">Sun</span>) are highlighted. Showing <b>${esc(b.label)}</b>.</p>
    <div class="table-scroll"><table class="xp-table"><thead><tr><th>Employee</th><th>Email</th><th>Date</th><th>Client</th><th>Task</th><th class="right">Time taken</th></tr></thead>
    <tbody>${trs.join('')}<tr><td colspan="5"><b>Total — ${esc(b.label)}</b></td><td class="right mono"><b>${formatDuration(b.totalMinutes)}</b></td></tr></tbody></table></div>
    ${note}
  </div>`;
}

export function exportBody({ teams, employees, detail, period, dateFrom, dateTo, teamId, employeeId, isLead, group = 'month', includeManagers = false }) {
  const periods = [['day', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time'], ['custom', 'Custom range']];
  const sel = (a, b) => String(a) === String(b) ? 'selected' : '';
  const pLabel = (periods.find(p => p[0] === period) || ['', 'This month'])[1];
  const whoLabel = employeeId ? (employees.find(e => e.id === employeeId)?.name || 'employee')
    : (teamId ? (teams.find(t => t.id === teamId)?.name || 'team') : 'everyone in scope');
  const summary = `${pLabel} · ${group === 'week' ? 'weekly' : 'monthly'} sheets · ${whoLabel} · ${includeManagers ? 'incl.' : 'excl.'} managers`;
  return `
  <div class="card xp-card">
    <div class="card-head"><h3>${icon('download')} Export timesheet</h3><span class="pill">Excel .xlsx</span></div>
    <p class="muted" style="margin:0 0 20px">A workbook split into a sheet per month (or week). Every employee and every date up to today is listed in order — each day's <b>client, task and time taken</b> grouped under it, <b>No entry</b> where nothing was logged, and weekends highlighted.</p>
    <form method="get" action="/export.xlsx" id="xp-form" class="xp-form">
      <div class="xp-field">
        <span class="xp-lbl">${icon('calendar')} Period</span>
        <select name="period" class="sel">${periods.map(([p, l]) => `<option value="${p}" ${sel(period, p)}>${l}</option>`).join('')}</select>
        <span class="xp-hint">Dates that haven't happened yet are never included.</span>
      </div>
      <div class="xp-field" id="custom-dates"${period === 'custom' ? '' : ' style="display:none"'}>
        <span class="xp-lbl">${icon('calendar')} Custom range</span>
        <div class="xp-dates"><input type="date" name="date_from" ${dateFrom ? `value="${esc(dateFrom)}"` : ''}><span class="xp-dash">→</span><input type="date" name="date_to" ${dateTo ? `value="${esc(dateTo)}"` : ''}></div>
        <span class="xp-hint">Used only when Period is “Custom range”.</span>
      </div>
      <div class="xp-field">
        <span class="xp-lbl">${icon('list')} Sheet per</span>
        <div class="xp-seg">
          <input type="radio" name="group" id="grp-month" value="month" ${group !== 'week' ? 'checked' : ''}><label for="grp-month">Month</label>
          <input type="radio" name="group" id="grp-week" value="week" ${group === 'week' ? 'checked' : ''}><label for="grp-week">Week</label>
        </div>
        <span class="xp-hint">Each month or week becomes its own tab.</span>
      </div>
      <div class="xp-field">
        <span class="xp-lbl">${icon('users')} Team</span>
        <select name="team" class="sel"><option value="">${isLead ? 'All my teams' : 'All teams'}</option>${teams.map(t => `<option value="${t.id}" ${sel(teamId, t.id)}>${esc(t.name)}</option>`).join('')}</select>
      </div>
      <div class="xp-field">
        <span class="xp-lbl">${icon('idcard')} Employee</span>
        <select name="employee" class="sel"><option value="">Everyone in scope</option>${employees.map(e => `<option value="${e.id}" ${sel(employeeId, e.id)}>${esc(e.name)}</option>`).join('')}</select>
        <span class="xp-hint">Leave as “Everyone” for the whole team.</span>
      </div>
      <div class="xp-field">
        <span class="xp-lbl">${icon('briefcase')} Managers</span>
        <label class="xp-switch"><input type="checkbox" name="include_managers" value="1" ${includeManagers ? 'checked' : ''}><span class="xp-slider"></span><span>Include managers</span></label>
        <span class="xp-hint">Super admins are never included.</span>
      </div>
      <div class="xp-foot">
        <div class="xp-sum">${icon('check')}<span id="xp-summary">${esc(summary)}</span></div>
        <button type="submit" class="btn-primary btn-dl"><span class="dl-ic">${icon('download')}</span><span>Download Excel</span></button>
      </div>
    </form>
  </div>
  ${exportXlsxPreview(detail)}
  <script>
  (function(){
    var f=document.getElementById('xp-form'); if(!f) return;
    var cd=document.getElementById('custom-dates'), s=document.getElementById('xp-summary');
    var P={day:'Today',week:'This week',month:'This month',year:'This year',all:'All time',custom:'Custom range'};
    function u(){
      if(cd) cd.style.display = (f.period.value==='custom') ? '' : 'none';
      var grp=(f.group.value==='week')?'weekly':'monthly';
      var who=f.employee.value?f.employee.options[f.employee.selectedIndex].text:(f.team.value?f.team.options[f.team.selectedIndex].text:'everyone in scope');
      var mgr=f.include_managers.checked?'incl.':'excl.';
      if(s) s.textContent=(P[f.period.value]||'')+' · '+grp+' sheets · '+who+' · '+mgr+' managers';
    }
    f.addEventListener('change', u); u();
  })();
  </script>`;
}

/* ================= manage ================= */
function auditWhen(iso) {
  try { return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }); }
  catch { return iso; }
}
function brandingCard(brand) {
  return `<div class="card"><div class="card-head"><h3>${icon('image')} Branding</h3></div>
    <form method="post" action="/admin/branding" class="stack" data-logo-form>
      <div class="fld"><label>Application name</label><input type="text" name="app_name" value="${esc(brand.name)}" maxlength="40" required></div>
      <div class="fld"><label>Logo</label>
        <div class="logo-row">
          <div class="logo-preview">${brand.logo ? `<img src="${brand.logo}" alt="">` : icon('bolt', 'brand-ic')}</div>
          <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" data-logo-input>
          <input type="hidden" name="logo_data" data-logo-data value="">
        </div>
        <span class="muted" style="font-size:12px">PNG / SVG / JPG up to ~300 KB. Shown in the sidebar. Leave the file empty to keep the current logo.</span>
      </div>
      <div class="row-actions">
        <button type="submit" class="btn-primary">Save branding</button>
        <button type="submit" name="remove_logo" value="1" class="link-btn">Remove logo</button>
      </div>
    </form>
  </div>`;
}
function auditTable(audit) {
  return audit.length === 0 ? `<p class="muted">No activity recorded yet.</p>` : `
    <table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th><th>IP</th></tr></thead>
    <tbody>${audit.map(a => `<tr>
      <td class="muted mono"><time class="local-datetime" datetime="${esc(a.at)}">${esc(auditWhen(a.at))}</time></td>
      <td>${esc(a.actor || 'system')}</td>
      <td><span class="tag">${esc(a.action)}</span></td>
      <td class="muted">${esc(a.detail || '')}</td>
      <td class="muted mono">${a.ip ? esc(a.ip) : '—'}</td></tr>`).join('')}</tbody></table>`;
}

export function logsBody({ audit, actions, action, q, page, totalPages, total }) {
  const qs = new URLSearchParams(); if (action) qs.set('action', action); if (q) qs.set('q', q);
  const csvHref = '/logs.csv' + (qs.toString() ? `?${qs.toString()}` : '');
  const pageHref = n => { const p = new URLSearchParams(qs); p.set('page', n); return `/logs?${p.toString()}`; };
  const sliderBase = pageHref('__P__');
  const pager = totalPages > 1 ? `
    <div class="log-pager">
      <a class="pager-btn ${page <= 1 ? 'off' : ''}" href="${pageHref(page - 1)}" title="Previous page">${icon('chevl')}</a>
      <input type="range" class="log-slider" min="1" max="${totalPages}" value="${page}"
        oninput="this.nextElementSibling.textContent='Page '+this.value+' of ${totalPages}'"
        onchange="location.href='${sliderBase}'.replace('__P__', this.value)">
      <span class="log-slider-cap">Page ${page} of ${totalPages}</span>
      <a class="pager-btn ${page >= totalPages ? 'off' : ''}" href="${pageHref(page + 1)}" title="Next page">${icon('chevr')}</a>
    </div>` : '';
  return `
  <div class="card ins-controls">
    <form method="get" class="entry-form" style="width:100%">
      <div class="fld"><label>Action</label>
        <select name="action" onchange="this.form.submit()">
          <option value="">All actions</option>
          ${actions.map(a => `<option value="${esc(a)}" ${a === action ? 'selected' : ''}>${esc(a)}</option>`).join('')}
        </select></div>
      <div class="fld grow"><label>Search</label><input type="text" name="q" value="${esc(q || '')}" placeholder="Search by person or detail…"></div>
      <button type="submit" class="btn-primary">Filter</button>
      ${action || q ? `<a class="link-view" style="align-self:center" href="/logs">Clear</a>` : ''}
    </form>
  </div>
  <div class="card"><div class="card-head"><h3>${icon('history')} Activity log</h3>
    <div class="row-actions"><span class="pill">${total} events</span>
      <a class="btn-primary sm btn-dl" href="${csvHref}"><span class="dl-ic">${icon('download')}</span><span>Download CSV</span></a></div></div>
    ${pager}
    ${auditTable(audit)}
  </div>`;
}

/* ================= error pages (404 / 500) ================= */
export function errorPage(code, message) {
  const brand = getBrand();
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script>(function(){try{var t=localStorage.getItem('theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<title>${code} · ${esc(brand.name)}</title>${faviconTag(brand)}<link rel="stylesheet" href="/style.css"></head><body class="login-body">
<div class="login-orbs"><span></span><span></span><span></span></div>
<div class="err-wrap">
  <div class="err-code">${code}</div>
  <p class="err-msg">${esc(message)}</p>
  <a class="btn-primary" href="/dashboard">Back to dashboard</a>
</div></body></html>`;
}

/* ================= account (self-service password change) ================= */
export function accountBody({ user, changed, error }) {
  return `
  ${changed ? `<div class="flash success sent-flash">${icon('check')} Password updated.</div>` : ''}
  ${error ? `<div class="flash error">${esc(error)}</div>` : ''}
  <div class="card detail-head">
    <div class="avatar lg">${esc(initials(user.name))}</div>
    <div><div class="detail-name">${esc(user.name)}</div>
      <div class="muted">${ROLE_LABEL[user.role]} · @${esc(user.username)}</div></div>
  </div>
  <div class="card" style="max-width:480px">
    <div class="card-head"><h3>${icon('settings')} Change password</h3></div>
    <form method="post" action="/account/password" class="stack">
      <div class="fld"><label>Current password</label>
        <input type="password" name="current_password" required autocomplete="current-password"></div>
      <div class="fld"><label>New password</label>
        <input type="password" name="new_password" minlength="8" required autocomplete="new-password" placeholder="At least 8 characters"></div>
      <div class="fld"><label>Confirm new password</label>
        <input type="password" name="confirm_password" minlength="8" required autocomplete="new-password"></div>
      <button type="submit" class="btn-primary">Update password</button>
    </form>
  </div>`;
}

/* ================= feedback ================= */
export function feedbackBody({ sent, isSuper, feedback }) {
  const catTag = c => c === 'issue'
    ? '<span class="tag issue-tag">Issue</span>'
    : '<span class="tag alt">Improvement</span>';
  return `
  ${sent ? `<div class="flash success sent-flash">${icon('check')} Thanks — your feedback has been sent to the developer.</div>` : ''}
  <div class="card">
    <div class="card-head"><h3>${icon('mail')} Send feedback</h3></div>
    <p class="muted" style="margin-top:0">Spotted an issue or have an idea to make this better? It goes straight to the developer.</p>
    <form method="post" action="/feedback" class="stack">
      <div class="fld"><label>Category</label>
        <select name="category"><option value="improvement">Improvement</option><option value="issue">Issue / bug</option></select></div>
      <div class="fld"><label>Message</label>
        <textarea name="message" rows="5" maxlength="2000" required placeholder="What should be better, or what broke?"></textarea></div>
      <div class="row-actions">
        <button type="submit" class="btn-primary">${icon('mail')} Send feedback</button>
        <a class="link-view" href="mailto:ayush.s1@riskberg.com?subject=Time%20tracker%20feedback">or email ayush.s1@riskberg.com</a>
      </div>
    </form>
  </div>
  ${isSuper && feedback ? `<div class="card"><div class="card-head"><h3>Received feedback</h3><span class="pill">${feedback.length}</span></div>
    ${feedback.length === 0 ? '<p class="muted">Nothing yet.</p>' : `
    <div class="table-scroll"><table><thead><tr><th>When</th><th>Who</th><th>Category</th><th>Message</th></tr></thead>
    <tbody>${feedback.map(f => `<tr>
      <td class="muted mono"><time class="local-datetime" datetime="${esc(f.at)}">${esc(auditWhen(f.at))}</time></td><td>${esc(f.name || '—')}</td>
      <td>${catTag(f.category)}</td><td>${esc(f.message)}</td></tr>`).join('')}</tbody></table></div>`}
  </div>` : ''}
  <p class="muted dev-credit">Developed by <b>Ayush Singh</b> · ayush.s1@riskberg.com</p>`;
}

const FEATURE_RANK = { employee: 0, lead: 1, manager: 2, super_admin: 3 };
function permissionsCard({ roleFeatures, features, allRoles }) {
  return `<div class="card"><div class="card-head"><h3>${icon('settings')} Roles &amp; permissions</h3></div>
    <p class="muted" style="margin-top:0">Choose which sections each role can see. Manage stays on for Super Admin so this screen can't be locked out.</p>
    <form method="post" action="/admin/permissions">
      <div class="table-scroll"><table class="perm-table"><thead><tr><th>Feature</th>${allRoles.map(r => `<th class="center">${ROLE_LABEL[r]}</th>`).join('')}</tr></thead>
      <tbody>${features.map(f => `<tr><td>${esc(f.label)}</td>${allRoles.map(r => {
        const eligible = FEATURE_RANK[r] >= f.min;
        const forced = r === 'super_admin' && f.key === 'admin';
        if (!eligible) return `<td class="center"><span class="muted">—</span></td>`;
        const checked = roleFeatures[r] && roleFeatures[r].has(f.key);
        return `<td class="center"><input type="checkbox" name="perm" value="${r}:${f.key}" ${checked ? 'checked' : ''} ${forced ? 'checked disabled' : ''}></td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>
      <button type="submit" class="btn-primary" style="margin-top:14px">Save permissions</button>
    </form>
  </div>`;
}

export function adminBody({ users, teams, roles, brand, canBrand, stats, roleFeatures, features, allRoles, designations, isSuperAdmin, pastDays, assignedByCfg }) {
  const teamChecks = (checked = []) => teams.map(t =>
    `<label class="chk"><input type="checkbox" name="team_ids" value="${t.id}" ${checked.includes(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('');
  const ACCESS_LABEL = { employee: 'Minimum', lead: 'Lead', manager: 'Manager' };
  const desigOpts = designations.map(d =>
    `<option value="${d.id}">${esc(d.name)} — ${ACCESS_LABEL[d.effective_role] || d.effective_role} access</option>`).join('');
  return `
  ${statCards([
    { label: 'Users', count: stats.users },
    { label: 'Teams', count: stats.teams },
    { label: 'Feedback', count: stats.feedback },
    { label: 'Events logged', count: stats.events },
  ])}
  ${canBrand ? brandingCard(brand) : ''}
  ${canBrand ? permissionsCard({ roleFeatures, features, allRoles }) : ''}
  <div class="grid-2">
    <div class="card"><div class="card-head"><h3>Add user</h3></div>
      <form method="post" action="/admin/users" class="stack">
        <input type="text" name="name" placeholder="Full name" required>
        <input type="text" name="username" placeholder="Username" required autocomplete="off">
        <input type="text" name="password" placeholder="Password" required autocomplete="off">
        <div class="fld"><label>Designation</label><select name="designation_id" required>
          <option value="" disabled selected>Choose designation…</option>
          ${desigOpts}
        </select></div>
        ${isSuperAdmin ? `<div class="fld"><label class="chk"><input type="checkbox" name="make_super_admin" value="1"> Make Super Admin <span class="muted">(overrides designation)</span></label></div>` : ''}
        <div><label>Teams (a user can be in several)</label><div class="chk-grid">${teams.length ? teamChecks() : '<span class="muted">Create a team first.</span>'}</div></div>
        <button type="submit" class="btn-primary full">Create user</button>
      </form></div>
    <div class="card"><div class="card-head"><h3>Teams</h3></div>
      <form method="post" action="/admin/teams" class="entry-form" style="margin-bottom:14px">
        <div class="fld grow"><input type="text" name="name" placeholder="New team name" required></div>
        <button type="submit" class="btn-primary">Add</button></form>
      ${teams.length === 0 ? `<p class="muted">No teams yet.</p>` : `<table><tbody>${teams.map(t => `<tr>
        <td>${esc(t.name)}</td><td class="right"><form method="post" action="/admin/teams/${t.id}/delete" onsubmit="return confirm('Delete team?')"><button class="link-btn">Delete</button></form></td>
      </tr>`).join('')}</tbody></table>`}</div>
  </div>
  ${isSuperAdmin ? designationsCard(designations) : ''}
  ${isSuperAdmin ? pastDaysCard(pastDays) : ''}
  ${isSuperAdmin ? assignedByCard(assignedByCfg, designations) : ''}
  <div class="card"><div class="card-head"><h3>All users</h3><span class="pill">${users.length}</span></div>
    <table><thead><tr><th>Name</th><th>Username</th><th>Designation</th><th>Access</th><th>Teams</th><th></th></tr></thead>
    <tbody>${users.map(u => `<tr>
      <td><a class="member" href="/user/${u.id}"><span class="avatar sm">${esc(initials(u.name))}</span>${esc(u.name)}</a></td>
      <td class="muted">${esc(u.username)}</td>
      <td>${u.designation ? `<span class="tag">${esc(u.designation.name)}</span>` : '<span class="muted">—</span>'}
        <details class="teams-edit"><summary>Change</summary>
          <form method="post" action="/admin/users/${u.id}/designation">
            <select name="designation_id" required>
              ${designations.map(d => `<option value="${d.id}" ${u.designation_id === d.id ? 'selected' : ''}>${esc(d.name)} — ${ACCESS_LABEL[d.effective_role] || d.effective_role}</option>`).join('')}
            </select>
            <button type="submit" class="btn-primary sm" style="margin-top:6px">Save</button>
          </form></details></td>
      <td><span class="tag">${ROLE_LABEL[u.role]}</span></td>
      <td>${teamTags(u.teams)}
        <details class="teams-edit"><summary>Edit</summary>
          <form method="post" action="/admin/users/${u.id}/teams" class="chk-grid">
            ${teams.length ? teamChecks(u.teamIds) : '<span class="muted">No teams.</span>'}
            <button type="submit" class="btn-primary sm">Save teams</button>
          </form></details></td>
      <td class="right">
        <details class="teams-edit"><summary>Reset password</summary>
          <form method="post" action="/admin/users/${u.id}/password">
            <input type="password" name="new_password" placeholder="New password (min 8)" minlength="8" required autocomplete="new-password">
            <button type="submit" class="btn-primary sm" style="margin-top:6px">Set</button>
          </form></details>
        <form method="post" action="/admin/users/${u.id}/delete" onsubmit="return confirm('Delete user?')"><button class="link-btn">Delete</button></form></td>
    </tr>`).join('')}</tbody></table></div>`;
}

function assignedByCard(cfg, designations) {
  cfg = cfg || { mode: 'off', designations: [], designationSet: new Set(), sourceDesignations: [], sourceSet: new Set() };
  designations = designations || [];
  const has = id => (cfg.designationSet ? cfg.designationSet.has(id) : (cfg.designations || []).includes(id));
  const hasSrc = id => (cfg.sourceSet ? cfg.sourceSet.has(id) : (cfg.sourceDesignations || []).includes(id));
  const modeOpt = (v, l) => `<option value="${v}" ${cfg.mode === v ? 'selected' : ''}>${l}</option>`;
  const nameById = new Map(designations.map(d => [d.id, d.name]));
  const namesOf = ids => (ids || []).map(id => nameById.get(id)).filter(Boolean).join(', ');
  const summary = cfg.mode === 'off' ? 'Off'
    : `${cfg.mode === 'required' ? 'Mandatory' : 'Optional'} for ${namesOf(cfg.designations) || 'no one'} · assigners from ${namesOf(cfg.sourceDesignations) || 'no one'}`;
  const boxes = (name, checkedFn) => designations.length === 0
    ? `<p class="muted" style="margin:4px 0 0; font-size:12px">No designations defined yet.</p>`
    : `<div class="chk-grid">${designations.map(d => `<label class="chk"><input type="checkbox" name="${name}" value="${d.id}" ${checkedFn(d.id) ? 'checked' : ''}> ${esc(d.name)}</label>`).join('')}</div>`;
  return `<div class="card"><div class="card-head"><h3>${icon('users')} Task assignment</h3></div>
    <p class="muted" style="margin-top:0">Let users record <b>who assigned</b> each task on the Log work form. Choose whether it is off, optional or mandatory, which <b>designations</b> see the field, and which designations the <b>assigner names</b> are drawn from.</p>
    <form method="post" action="/admin/settings/assigned-by" class="stack">
      <div class="fld"><label>Mode</label>
        <select name="mode" class="sel">${modeOpt('off', 'Off — hide the field')}${modeOpt('optional', 'Optional — users may fill it')}${modeOpt('required', 'Mandatory — users must fill it')}</select></div>
      <div><label>Applies to designations</label>
        ${boxes('designations', has)}
        <p class="muted" style="margin:6px 0 0; font-size:12px">Which users see and fill in the field — e.g. tick only <b>Intern</b>.</p></div>
      <div><label>Assigners come from</label>
        ${boxes('source_designations', hasSrc)}
        <p class="muted" style="margin:6px 0 0; font-size:12px">The “Assigned by” suggestions list only people with these designations.</p></div>
      <button type="submit" class="btn-primary">Save</button>
    </form>
    <p class="muted" style="margin:10px 0 0; font-size:12px">Current: <b>${esc(summary)}</b>.</p>
  </div>`;
}

function pastDaysCard(pastDays) {
  return `<div class="card"><div class="card-head"><h3>${icon('calendar')} Past-date entries</h3></div>
    <p class="muted" style="margin-top:0">Allow users to log time for past dates. Set to <b>0</b> to restrict entries to today only, or up to <b>15</b> days back.</p>
    <form method="post" action="/admin/settings/past-days" class="entry-form">
      <div class="fld"><label>Days back allowed</label>
        <input type="number" name="allow_past_days" value="${pastDays}" min="0" max="15" step="1" required style="width:80px"></div>
      <button type="submit" class="btn-primary">Save</button>
    </form>
    <p class="muted" style="margin:10px 0 0; font-size:12px">Current: <b>${pastDays === 0 ? 'Today only' : pastDays + ' day' + (pastDays > 1 ? 's' : '') + ' back'}</b>. When enabled, the dashboard "Log work" form shows a date picker.</p>
  </div>`;
}

function designationsCard(designations) {
  const ACCESS_LABEL = { employee: 'Minimum', lead: 'Lead', manager: 'Manager' };
  return `<div class="card"><div class="card-head"><h3>${icon('idcard')} Designations</h3></div>
    <p class="muted" style="margin-top:0">Each designation maps to an access tier. When you assign a designation to a user, their permissions update automatically.</p>
    <form method="post" action="/admin/designations" class="entry-form" style="margin-bottom:14px">
      <div class="fld grow"><input type="text" name="name" placeholder="New designation name" required></div>
      <div class="fld"><label>Access tier</label><select name="effective_role">
        <option value="employee">Minimum — basic</option>
        <option value="lead">Lead — team view, export</option>
        <option value="manager">Manager — org, users, admin</option>
      </select></div>
      <button type="submit" class="btn-primary">Add</button>
    </form>
    ${designations.length === 0 ? '<p class="muted">No designations.</p>' : `
    <table><thead><tr><th>Designation</th><th>Access tier</th><th class="right">People</th><th></th></tr></thead>
    <tbody>${designations.map(d => `<tr>
      <td><b>${esc(d.name)}</b></td>
      <td><span class="tag">${esc(ACCESS_LABEL[d.effective_role] || d.effective_role)} access</span></td>
      <td class="right">${d.people}</td>
      <td class="right">${d.people > 0
        ? '<span class="muted" title="Reassign users first">In use</span>'
        : `<form method="post" action="/admin/designations/${d.id}/delete" onsubmit="return confirm('Delete designation?')"><button class="link-btn">Delete</button></form>`
      }</td>
    </tr>`).join('')}</tbody></table>`}
  </div>`;
}
