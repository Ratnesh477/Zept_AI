'use strict';
/* ===== UI infrastructure: helpers, icons, routing, overlays, shared components, charts ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtD = t => { const d = new Date(t); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); };
const fmtS = t => { const d = new Date(t); return d.getDate() + ' ' + MON[d.getMonth()]; };
const fmtT = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const fmtDT = t => fmtS(t) + ', ' + fmtT(t);
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; const d = Math.round(h / 24); return d + (d === 1 ? ' day ago' : ' days ago'); };
const initials = n => n.replace(/^Dr\.\s*/, '').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : (b || a + 's'));
const sizeStr = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const list = col => Object.values(DB[col]);
const hl = (text, q) => { const t = esc(text); if (!q) return t; const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'); return t.replace(re, '<mark>$1</mark>'); };

const IC = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>', share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>', check: '<path d="M5 12l5 5L20 7"/>', checks: '<path d="M2 13l4 4L14 8"/><path d="M10 15l2 2L22 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', alert: '<path d="M12 3L2 21h20z"/><path d="M12 10v5M12 18h.01"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  userCheck: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 11l2 2 4-4"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 5 5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  heart: '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/>', therm: '<path d="M14 14V5a2 2 0 0 0-4 0v9a4 4 0 1 0 4 0z"/>',
  drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>',
  chevR: '<path d="M9 6l6 6-6 6"/>', chevD: '<path d="M6 9l6 6 6-6"/>', chevL: '<path d="M15 6l-6 6 6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  stetho: '<path d="M6 3v6a4 4 0 0 0 8 0V3"/><path d="M10 13v2a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="11" r="2"/>', clip: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>', flag: '<path d="M5 21V4M5 4h13l-2 4 2 4H5"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>', inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  down: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>', arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>', arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>', filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3 3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3 3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/>', wave: '<path d="M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>', admin: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 8l9 6 9-6"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>', logout: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M16 8l4 4-4 4M20 12H9"/>', rx: '<path d="M6 4h6a4 4 0 0 1 0 8H6zM6 4v16M10 12l8 8M18 12l-8 8"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', plusC: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', print: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/>',
  heartPulse: '<path d="M19.5 12.6L12 20l-7.5-7.4A5 5 0 0 1 12 6.2a5 5 0 0 1 7.5 6.4z"/><path d="M3.5 12h4l1.5-3 3 6 1.5-3h4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>', pill: '<path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l10-10a4.95 4.95 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10l5-3v10l-5-3"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 10h2a2 2 0 0 1 2 2v9M2 21h20M8 7h4M8 11h4M8 15h4"/>', trend: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  mapPin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', scale: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M8 9a5 5 0 0 1 8 0l-4 3z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
};
const icon = (n, c = '') => n === 'spinner' ? '<span class="spin" aria-hidden="true"></span>' : `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ''}</svg>`;
const badge = (kind, label, ic) => `<span class="badge b-${kind}">${ic ? icon(ic, 'sm') : ''}${esc(label)}</span>`;
const statusBadge = s => { const m = STATUS[s] || STATUS.shared; return badge(m.kind, m.label, m.icon); };
const hashStr = str => { let h = 7; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function portrait(name) {
  const h = hashStr(name), isDoc = /^Dr\./.test(name);
  const skin = ['#f2c9a5', '#e0a97c', '#c68a5b', '#a56b43', '#7c4a2d', '#f6d7bd'][h % 6];
  const hair = ['#2b2118', '#4a2f1c', '#171717', '#6b4a2b', '#8a8a92', '#3a2a22'][(h >> 3) % 6];
  const bg = isDoc ? ['#d7e6fb', '#dff3ef', '#e6e0fa'][(h >> 5) % 3] : ['#fde9d5', '#dff3ef', '#e3ecfb', '#f6e1ee', '#efe9d7'][(h >> 5) % 5];
  const cloth = isDoc ? '#ffffff' : ['#3b82c4', '#0b857c', '#d46a4a', '#7a62c8', '#e0a030', '#4d5a74'][(h >> 7) % 6];
  const style = (h >> 9) % 4;
  const hairBack = style === 1 ? `<path d="M19 32c-1 9 1 15 4 17h18c3-2 5-8 4-17 0-10-5-16-13-16s-13 6-13 16z" fill="${hair}"/>` : style === 2 ? `<circle cx="32" cy="12" r="6" fill="${hair}"/>` : '';
  const hairTop = style === 3 ? `<path d="M20 28c0-9 5-13 12-13s12 4 12 13c-3-4-7-6-12-6s-9 2-12 6z" fill="${hair}" opacity=".35"/>` : `<path d="M20 29c-1-10 5-15 12-15s13 5 12 15c-2-5-5-8-12-8s-10 3-12 8z" fill="${hair}"/>`;
  const body = isDoc
    ? `<path d="M6 66c0-12 9-19 26-19s26 7 26 19z" fill="${cloth}"/><path d="M26 47l6 10 6-10" fill="#dbe3ee"/><path d="M32 57v9" stroke="#c4cfdd" stroke-width="1.5"/><path d="M22 50c0 8 3 10 6 10M42 50c0 8-3 10-6 10" stroke="#0b857c" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="28" cy="61" r="2" fill="#0b857c"/>`
    : `<path d="M6 66c0-12 9-19 26-19s26 7 26 19z" fill="${cloth}"/><path d="M26 47c1 5 11 5 12 0z" fill="${skin}"/>`;
  return `<svg viewBox="0 0 64 64" role="presentation" aria-hidden="true"><rect width="64" height="64" fill="${bg}"/>${hairBack}${body}<rect x="28" y="38" width="8" height="10" rx="3" fill="${skin}"/><ellipse cx="32" cy="30" rx="11" ry="12.5" fill="${skin}"/>${hairTop}<circle cx="27.5" cy="31" r="1.3" fill="#2a1d16"/><circle cx="36.5" cy="31" r="1.3" fill="#2a1d16"/><path d="M28.5 36.5q3.5 3 7 0" stroke="#7b3f32" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`;
}
const ini = (name, cls = '') => `<span class="avatar ini ${cls}" aria-hidden="true" style="--h:${hashStr(name) % 360}">${esc(initials(name))}</span>`;
const avatar = (name, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${portrait(name)}</span>`;
const empty = (title, desc, action = '', ic = 'inbox') => `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p>${esc(desc)}</p>${action}</div>`;
const errorBox = (msg, act = '') => `<div class="errbox" role="alert">${icon('alert')}<strong>Something went wrong</strong><p>${esc(msg)}</p>${act}</div>`;
const kpi = (k, v, s, ic, act) => { const inner = `<span class="k">${ic ? icon(ic, 'sm') : ''}${esc(k)}</span><span class="v">${v}</span><span class="s">${s || ''}</span>`; return act ? `<button class="kpi" ${act}>${inner}</button>` : `<div class="kpi">${inner}</div>`; };
const pageHead = (title, sub, actions = '') => `<div class="pagehead"><div class="grow"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${actions}</div></div>`;

/* ----- state + routing ----- */
const NAV = {
  patient: [['overview', 'Overview', 'home'], ['appointments', 'Appointments', 'calendar'], ['find', 'Find care', 'search'], ['profile', 'Profile', 'user'], ['reports', 'Reports', 'file'], ['share', 'Share with clinic', 'share'], ['access', 'Access & revocation', 'key'], ['conversations', 'Conversations', 'chat']],
  receptionist: [['overview', 'Overview', 'home'], ['queue', 'Case queue', 'list'], ['appointments', 'Appointments', 'calendar'], ['doctors', 'Doctors', 'stetho'], ['inquiries', 'Patient messages', 'mail']],
  doctor: [['overview', 'Overview', 'home'], ['queue', 'Patient queue', 'users'], ['prescriptions', 'Prescriptions', 'rx']],
  admin: [['overview', 'Overview', 'home'], ['hospitals', 'Hospitals', 'building'], ['people', 'People & access', 'users'], ['cases', 'All cases', 'list'], ['workspaces', 'Open a workspace', 'grid'], ['log', 'Activity log', 'clock']]
};
const ROLE_LABEL = { patient: 'Patient', receptionist: 'Reception desk', doctor: 'Clinician', admin: 'Administrator' };
const ROLE_WS = { patient: 'Patient workspace', receptionist: 'Reception workspace', doctor: 'Clinician workspace', admin: 'Admin console' };
const S = { role: 'patient', page: 'overview', param: '', rec: 'h1', doc: 'd1', failNet: false, failAI: false, demo: false, tok: 0, side: false, user: null, menu: false, denied: false, autoConf: true };
const VIEW = {}, HOOK = {}, ACT = {}, INP = {}, CHG = {}, FRM = {};
const V = {};

function parseHash() {
  const [role, page, ...rest] = location.hash.slice(1).split('-');
  if (!NAV[role]) return { role: 'patient', page: 'overview', param: '' };
  const known = NAV[role].map(n => n[0]).concat(role === 'receptionist' ? ['case'] : role === 'doctor' ? ['brief'] : role === 'admin' ? ['hospital'] : []);
  return { role, page: known.includes(page) ? page : 'overview', param: rest.join('-') };
}
function go(role, page = 'overview', param = '') {
  const h = [role, page, param].filter(Boolean).join('-');
  if (location.hash.slice(1) === h) { render(false); return; }
  location.hash = h;
}
function onRoute() {
  if (!S.user) { showLogin(); return; }
  $('#login').hidden = true; $('#app').hidden = false;
  const raw = location.hash.slice(1).split('-')[0], r = parseHash(); S.denied = false; S.menu = false;
  if (!raw) { location.replace('#' + S.user.role + '-overview'); return; }
  const isAdmin = S.user.role === 'admin';
  if (NAV[raw] && raw !== S.user.role && !isAdmin) { S.denied = true; S.page = 'overview'; S.param = ''; logAudit(S.user.name, S.user.role, 'denied', `${S.user.name} tried to open the ${raw} area without permission`); }
  else { Object.assign(S, r); }
  S.role = isAdmin ? (S.denied ? 'admin' : r.role) : S.user.role; S.side = false; closeOverlay(true); V.demoNote = null;
  if (!S.denied && (S.page === 'case' || S.page === 'brief') && !DB.cases[S.param]) { S.page = 'queue'; S.param = ''; }
  if (!S.denied && S.page === 'hospital' && !HOSPITALS[S.param]) { S.page = 'hospitals'; S.param = ''; }
  render(true);
}
const deniedView = () => empty('Access denied', `Your ${ROLE_LABEL[S.role].toLowerCase()} account cannot open that area. Each role only sees its own dashboard, and every attempt is recorded.`, `<a class="btn primary" href="#${S.role}-overview">Go to my dashboard</a>`, 'lock');
const roleDefault = r => ({ role: r, page: 'overview', param: '' });

/* ----- network simulation ----- */
async function api(fn, ms = 650) {
  await sleep(ms);
  if (S.failNet) throw new Error('We could not reach the server. Check your connection and try again. Your entries are still on screen.');
  return fn();
}
async function busy(btn, fn) {
  if (!btn) return fn();
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Working…';
  try { return await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
}

/* ----- overlay, confirm, toast, tooltip ----- */
function openOverlay(inner, o = {}) {
  V.prevFocus = document.activeElement;
  $('#overlay').innerHTML = `<div class="scrim ${o.drawer ? 'right' : ''}" data-act="scrim"><div class="dlg ${o.cls || ''} ${o.drawer ? 'drawer' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlgT">${inner}</div></div>`;
  V.overlayOpen = true;
  const f = $('#overlay [autofocus]') || $('#overlay .body input,#overlay .body textarea,#overlay .body select') || $('#overlay footer .btn.primary') || $('#overlay .dlg');
  if (f) { f.setAttribute('tabindex', f.tabIndex < 0 ? '-1' : f.getAttribute('tabindex') || '0'); f.focus(); }
}
function closeOverlay(silent) {
  $('#overlay').innerHTML = ''; V.overlayOpen = false; V.onClose && V.onClose(); V.onClose = null;
  if (!silent && V.prevFocus && V.prevFocus.isConnected) V.prevFocus.focus();
}
const dlg = (title, body, footer = '', sub = '') => `<header><div style="flex:1;min-width:0"><h2 id="dlgT">${title}</h2>${sub ? `<p class="muted" style="font-size:13px;margin-top:2px">${sub}</p>` : ''}</div><button class="btn ghost sm" data-act="close" aria-label="Close dialog">${icon('x')}</button></header><div class="body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}`;
function confirmDlg({ title, body, ok = 'Confirm', danger = false, onOk }) {
  V.confirmCb = onOk;
  openOverlay(dlg(esc(title), `<p>${body}</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn ${danger ? 'danger solid' : 'primary'}" data-act="confirm-yes" id="cfmBtn">${esc(ok)}</button>`), { cls: '' });
}
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.setAttribute('role', kind === 'crit' ? 'alert' : 'status');
  t.innerHTML = `${icon(kind === 'crit' ? 'alert' : 'check')}<span>${esc(msg)}</span>`; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4800);
}
function showTip(el) {
  const t = $('#tip'); t.textContent = el.dataset.tip; t.hidden = false;
  const r = el.getBoundingClientRect(), tr = t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2)) + 'px';
  t.style.top = (r.top - tr.height - 8 < 6 ? r.bottom + 8 : r.top - tr.height - 8) + 'px';
}

/* ----- chrome (sidebar + topbar) ----- */
function navCount(role, page) {
  if (role === 'patient' && page === 'appointments') return list('appointments').filter(a => a.patientId === ME.patient && ['confirmed', 'requested'].includes(a.status) && a.at > Date.now()).length || '';
  if (role === 'patient' && page === 'access') return list('accessGrants').filter(g => g.patientId === ME.patient && g.status === 'active').length || '';
  if (role === 'receptionist' && page === 'appointments') return list('appointments').filter(a => a.hospitalId === S.rec && a.status === 'requested').length || '';
  if (role === 'receptionist' && page === 'inquiries') return list('inquiries').filter(i => i.hospitalId === S.rec && i.status === 'open').length || '';
  if (role === 'receptionist' && page === 'queue') return recCases().filter(c => ['shared', 'checked_in', 'ai_failed'].includes(c.status)).length || '';
  if (role === 'doctor' && page === 'queue') return docCases().filter(c => c.status === 'ready_for_doctor').length || '';
  return '';
}
function whoName() { return S.user ? S.user.name : ''; }
function whoSub() { const u = S.user; if (!u) return ''; return u.role === 'admin' ? 'Administrator' : u.role === 'patient' ? 'Patient' : u.role === 'receptionist' ? HOSPITALS[u.hospitalId].name : DOCTORS[u.doctorId].spec + ' · ' + HOSPITALS[DOCTORS[u.doctorId].hospitalId].name; }
const ctxHosp = () => S.role === 'receptionist' ? HOSPITALS[S.rec] : S.role === 'doctor' && DOCTORS[S.doc] ? HOSPITALS[DOCTORS[S.doc].hospitalId] : null;
function renderChrome() {
  $('#app').dataset.role = S.role;
  const cur = S.page === 'case' || S.page === 'brief' ? 'queue' : S.page === 'hospital' ? 'hospitals' : S.page;
  const side = $('#side'); side.classList.toggle('open', S.side);
  const hs = ctxHosp(), asAdmin = S.user && S.user.role === 'admin' && S.role !== 'admin';
  side.innerHTML = `<div class="brand"><div class="logo" aria-hidden="true">${icon('heartPulse')}</div><div><b>ZeptAI</b><span>Clinical Dashboards</span></div></div>
  <div class="side-label">${ROLE_WS[S.role]}</div>
  ${hs ? `<div class="hosp-chip"><span class="hc-ic">${icon('building')}</span><span><b>${esc(hs.name)}</b><small>${esc(hs.area)}, ${esc(hs.city)}</small></span></div>` : ''}
  <nav class="nav" aria-label="${ROLE_LABEL[S.role]} sections">${NAV[S.role].map(([p, l, ic]) => { const c = navCount(S.role, p); return `<a href="#${S.role}-${p}" ${cur === p ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span>${c !== '' ? `<span class="count">${c}</span>` : ''}</a>`; }).join('')}</nav>
  <div class="foot"><div class="sos">${icon('phone')}<div><b>Need urgent help?</b>In an emergency, call your local emergency number.</div></div><div class="small">Demo build · data is mock and resets on reload</div></div>`;
  const nm = id => DB.patients[DB.cases[id].patientId].name;
  const crumb = S.page === 'case' ? `<a href="#receptionist-queue">Case queue</a> / ${esc(nm(S.param))}` : S.page === 'brief' ? `<a href="#doctor-queue">Patient queue</a> / ${esc(nm(S.param))}` : S.page === 'hospital' ? `<a href="#admin-hospitals">Hospitals</a> / ${esc((HOSPITALS[S.param] || { name: '' }).name)}` : (NAV[S.role].find(n => n[0] === S.page) || [0, 'Overview'])[1];
  $('#top').innerHTML = `<button class="btn ghost menu-btn" data-act="menu" aria-label="Open navigation">${icon('menu')}</button>
  <div class="grow"><div class="crumb">${hs ? esc(hs.name) : S.role === 'admin' ? 'All hospitals' : 'My health records'} · ${ROLE_LABEL[S.role]}</div><strong>${crumb}</strong></div>
  ${asAdmin ? `<span class="badge b-ai">${icon('admin', 'sm')} Admin view</span><a class="btn sm" href="#admin-workspaces">Exit to admin</a>` : ''}
  <div class="demo"><button class="btn sm" data-act="demo" aria-expanded="${S.demo}" aria-haspopup="true">${icon('sliders', 'sm')} Demo controls</button>${S.demo ? demoPop() : ''}</div>
  ${S.role === 'patient' ? bellHtml() : ''}
  <button class="btn ghost sm" data-act="theme" aria-label="Toggle dark mode" title="Toggle dark mode">${icon('moon')}</button>
  <div class="demo"><button class="btn ghost who" data-act="usermenu" aria-expanded="${S.menu}" aria-haspopup="true">${avatar(whoName(), 'sm')}<span style="text-align:left;line-height:1.2"><span style="font-weight:600;display:block">${esc(whoName())}</span><span class="faint" style="font-size:11px">${esc(whoSub())}</span></span>${icon('chevD', 'sm')}</button>${S.menu ? userPop() : ''}</div>`;
}
function demoPop() {
  return `<div class="pop" role="group" aria-label="Demo controls">
  <p class="muted" style="font-size:12px">Demo only. These switches help you test error and retry states.</p>
  <label class="switch"><span><strong>Simulate network failure</strong><br><span class="faint" style="font-size:12px">Uploads, shares, vitals and messages fail with a retry</span></span><input type="checkbox" data-change="failNet" ${S.failNet ? 'checked' : ''}></label>
  <label class="switch"><span><strong>Simulate AI job failure</strong><br><span class="faint" style="font-size:12px">Next vitals submit ends in a failed report</span></span><input type="checkbox" data-change="failAI" ${S.failAI ? 'checked' : ''}></label>
  <label class="switch"><span><strong>Auto-confirm appointments</strong><br><span class="faint" style="font-size:12px">Off: the hospital's reception must confirm each request</span></span><input type="checkbox" data-change="autoConf" ${S.autoConf ? 'checked' : ''}></label>
  <button class="btn sm" data-act="reset">${icon('refresh', 'sm')} Reset demo data</button></div>`;
}

/* ----- render pipeline ----- */
function skeleton() { return `<div class="stack"><div class="sk" style="height:34px;width:40%"></div><div class="grid g4"><div class="sk" style="height:84px"></div><div class="sk" style="height:84px"></div><div class="sk" style="height:84px"></div><div class="sk" style="height:84px"></div></div><div class="grid g-main"><div class="sk" style="height:260px"></div><div class="sk" style="height:260px"></div></div></div>`; }
function render(skel) {
  renderChrome();
  const m = $('#main');
  if (skel) { m.innerHTML = skeleton(); m.scrollTop = 0; const t = ++S.tok; setTimeout(() => { if (t === S.tok) paint(true); }, 240); } else paint(false);
}
function paint(fresh) {
  const m = $('#main'); m.classList.toggle('anim', !!fresh); const y = m.scrollTop, fn = S.denied ? deniedView : VIEW[S.role + '/' + S.page];
  try { m.innerHTML = fn ? fn() : empty('Page not found', 'Choose a section from the sidebar.'); } catch (e) { console.error(e); m.innerHTML = errorBox(e.message, '<button class="btn" data-act="retry">Try again</button>'); }
  const h = HOOK[S.role + '/' + S.page]; if (h) h(fresh);
  if (!fresh) m.scrollTop = y; else enhance(m);
}
function softRefresh(tries = 0) {
  if (!S.user) return;
  if (V.overlayOpen) { if (tries < 12) setTimeout(() => softRefresh(tries + 1), 1000); return; }
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $('#main').contains(a)) { if (tries < 12) setTimeout(() => softRefresh(tries + 1), 1000); return; }
  renderChrome(); paint(false);
}

/* ----- shared components ----- */
function fieldHtml({ id, label, value = '', type = 'text', unit, hint, error, req, attrs = '', area, opts }) {
  const inv = error ? ' aria-invalid="true"' : '', desc = ` aria-describedby="${id}-m"`;
  let ctl;
  if (opts) ctl = `<select class="input" id="${id}" name="${id}"${inv}${desc} ${attrs}>${opts.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (area) ctl = `<textarea class="input" id="${id}" name="${id}"${inv}${desc} ${attrs}>${esc(value)}</textarea>`;
  else ctl = `<input class="input" id="${id}" name="${id}" type="${type}" value="${esc(value)}"${inv}${desc} ${attrs}>`;
  if (unit) ctl = `<div class="input-unit">${ctl}<span class="u">${esc(unit)}</span></div>`;
  return `<div class="field"><label for="${id}">${esc(label)}${req ? ' <span class="faint">(required)</span>' : ''}</label>${ctl}<div id="${id}-m">${error ? `<div class="err">${icon('alert', 'sm')}<span>${esc(error)}</span></div>` : hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div></div>`;
}
function docViewer(r) {
  const b = r.body || {};
  let inner;
  if (r.dataUrl && r.fileType.startsWith('image/')) inner = `<img class="imgprev" src="${r.dataUrl}" alt="Uploaded report image: ${esc(r.title)}">`;
  else if (r.upload) inner = `<div class="paper"><h4>${esc(r.title)}</h4><div class="meta">${esc(r.fileName)} · ${sizeStr(r.size)}</div><p>This PDF is stored in Firebase Storage at <span class="mono">reports/${esc(r.patientId)}/${esc(r.id)}</span>. In the live app it renders here through a signed URL. Only the metadata above is copied into Firestore.</p></div>`;
  else if (b.kind === 'lab') inner = `<div class="paper"><h4>${esc(r.title)}</h4><div class="meta">${esc(r.provider)} · ${fmtD(r.date)}</div><div class="scrollx"><table><thead><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference</th><th>Flag</th></tr></thead><tbody>${b.rows.map(x => `<tr><td>${esc(x.test)}</td><td class="mono ${x.flag ? 'fl-' + x.flag : ''}">${x.value}</td><td>${esc(x.unit)}</td><td class="mono">${esc(x.ref)}</td><td class="${x.flag ? 'fl-' + x.flag : ''}">${x.flag ? (x.flag === 'High' ? '▲ High' : '▼ Low') : 'Normal'}</td></tr>`).join('')}</tbody></table></div></div>`;
  else if (b.kind === 'rx') inner = rxPaper(DB.prescriptions[b.px]);
  else if (b.kind === 'text') inner = `<div class="paper"><h4>${esc(r.title)}</h4><div class="meta">${esc(r.provider)} · ${fmtD(r.date)}</div>${b.sections.map(([h, t]) => `<h5>${esc(h)}</h5><p>${esc(t)}</p>`).join('')}</div>`;
  else inner = `<div class="paper"><h4>${esc(r.title)}</h4><div class="meta">${esc(r.provider)} · ${fmtD(r.date)}</div><p>${esc(r.notes || 'No preview content available.')}</p></div>`;
  return inner;
}
const noAllergy = a => !a || /none|not recorded/i.test(a);
const typeIcon = t => ({ 'Blood Test': 'drop', MRI: 'brain', 'X-Ray': 'image', ECG: 'activity', Ultrasound: 'wave', Prescription: 'pill', Other: 'file' }[t] || 'file');
const catColor = t => ({ 'Blood Test': '#e5484d', MRI: '#7a62c8', 'X-Ray': '#3478f6', ECG: '#0b857c', Ultrasound: '#e08a1e', Prescription: '#12a37f', Other: '#8c93a6' }[t] || '#8c93a6');
function openReport(id, ctx = {}) {
  const r = DB.reports[id]; if (!r) return;
  const locked = ctx.locked;
  const shared = ctx.patientView ? list('accessGrants').filter(g => g.status === 'active' && g.reportIds.includes(id)) : [];
  openOverlay(dlg(esc(r.title), `<div class="row">${badge('neu', r.type, typeIcon(r.type))}<span class="muted">${esc(r.provider)} · ${fmtD(r.date)}</span>${r.source === 'hospital' ? badge('info', 'Received from hospital', 'inbox') : ''}</div>
    ${shared.length ? `<div class="alert a-info">${icon('share')}<div><strong>Currently shared with</strong><br>${shared.map(g => esc(granteeName(g))).join(', ')}</div></div>` : ctx.patientView ? `<div class="alert a-good">${icon('lock')}<div class="ink">Private. Nobody has access to this report right now.</div></div>` : ''}
    ${locked ? `<div class="alert a-crit">${icon('lock')}<div>The patient revoked access. This report is hidden.</div></div>` : docViewer(r)}
    <p class="faint" style="font-size:12px">${esc(r.fileName)} · ${sizeStr(r.size)} · uploaded ${fmtD(r.uploadedAt)}</p>`,
    ctx.patientView ? `<button class="btn" data-act="close">Close</button><button class="btn primary" data-act="share-new" data-rep="${id}">${icon('share', 'sm')} Share this report</button>` : `<button class="btn" data-act="close">Close</button>`), { drawer: true });
}
const granteeName = g => `${DOCTORS[g.doctorId].name} · ${HOSPITALS[g.hospitalId].name}`;
function vitalTile(key, v, flag, extra = '') {
  const r = REF[key], cls = flag === 'High' ? 'high' : flag === 'Low' ? 'low' : flag === 'Mid' ? 'mid' : '';
  const ic = { sys: 'heart', dia: 'heart', pulse: 'activity', temp: 'therm', spo2: 'wind', sugar: 'drop', bmi: 'user' }[key] || 'activity';
  const f = flag === 'High' ? `${icon('arrowUp', 'sm')} High` : flag === 'Low' ? `${icon('arrowDown', 'sm')} Low` : flag === 'Mid' ? `${icon('alert', 'sm')} Borderline` : 'Normal';
  return `<div class="vt ${cls}" data-tip="${esc(r.label)}: ${v} ${r.unit}. Reference ${r.lo}–${r.hi}"><div class="l">${icon(ic, 'sm')}${esc(r.label)}</div><div class="n">${v}<small>${r.unit}</small></div><div class="f">${f}${extra}</div></div>`;
}
function vitalsStrip(v) {
  const f = flagsOf(v);
  return `<div class="vstrip">
    <div class="vt ${f.sys || f.dia ? 'high' : ''}" data-tip="Blood pressure ${v.sys}/${v.dia} mmHg. Normal below 130/85"><div class="l">${icon('heart', 'sm')}Blood pressure</div><div class="n">${v.sys}/${v.dia}<small>mmHg</small></div><div class="f">${f.sys === 'High' || f.dia === 'High' ? icon('arrowUp', 'sm') + ' High' : f.sys === 'Low' || f.dia === 'Low' ? icon('arrowDown', 'sm') + ' Low' : 'Normal'}</div></div>
    ${vitalTile('pulse', v.pulse, f.pulse)}${vitalTile('temp', v.temp, f.temp)}${vitalTile('spo2', v.spo2, f.spo2)}
    <div class="vt ${f.sugar === 'High' ? 'high' : f.sugar === 'Mid' ? 'mid' : f.sugar === 'Low' ? 'low' : ''}" data-tip="${esc(v.sugarType)} blood sugar"><div class="l">${icon('drop', 'sm')}Sugar · ${esc(v.sugarType.toLowerCase())}</div><div class="n">${v.sugar}<small>mg/dL</small></div><div class="f">${f.sugar === 'High' ? icon('arrowUp', 'sm') + ' High' : f.sugar === 'Mid' ? icon('alert', 'sm') + ' Borderline' : f.sugar === 'Low' ? icon('arrowDown', 'sm') + ' Low' : 'Normal'}</div></div>
    ${vitalTile('bmi', v.bmi, f.bmi)}</div>`;
}

/* ----- charts (hand-built SVG; one scale for marks, ticks and labels) ----- */
const riskLevel = s => s >= 60 ? ['High', 'crit', 'alert'] : s >= 30 ? ['Moderate', 'warn', 'flag'] : ['Low', 'good', 'check'];
function miniBars({ title, unit, vals, ref, dom, fmt = x => x, note }) {
  const W = 230, Ht = 132, L = 32, R = 6, T = 20, B = 26, iw = W - L - R, ih = Ht - T - B;
  const y = v => T + ih - (Math.max(dom[0], Math.min(dom[1], v)) - dom[0]) / (dom[1] - dom[0]) * ih;
  const n = vals.length, slot = iw / n, bw = Math.min(30, slot * .56);
  const ticks = [dom[0], (dom[0] + dom[1]) / 2, dom[1]];
  const last = vals[n - 1], out = last.v > ref[1] || last.v < ref[0];
  let s = `<svg class="chart chart-sm" viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${esc(title)}: ${vals.map(v => v.lab + ' ' + fmt(v.v) + ' ' + unit).join(', ')}">`;
  ticks.forEach(t => s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--gridl)"/><text x="${L - 5}" y="${y(t) + 3}" text-anchor="end" class="mono">${fmt(+t.toFixed(1))}</text>`);
  s += `<rect x="${L}" y="${y(Math.min(ref[1], dom[1]))}" width="${iw}" height="${Math.max(2, y(Math.max(ref[0], dom[0])) - y(Math.min(ref[1], dom[1])))}" fill="var(--band)" opacity=".75"/>`;
  vals.forEach((v, i) => {
    const cx = L + slot * i + slot / 2, cur = i === n - 1, bad = cur && out, top = y(v.v), base = y(dom[0]);
    s += `<rect x="${cx - bw / 2}" y="${top}" width="${bw}" height="${Math.max(2, base - top)}" rx="3" fill="${bad ? 'var(--crit)' : cur ? 'var(--bar)' : 'var(--bar-old)'}" tabindex="0" data-tip="${esc(v.lab + ': ' + fmt(v.v) + ' ' + unit + (v.extra || ''))}"/>`;
    s += `<text x="${cx}" y="${Ht - 9}" text-anchor="middle" font-size="10">${esc(v.lab)}</text>`;
    if (cur) s += `<text x="${cx}" y="${top - 5}" text-anchor="middle" class="mono" style="font-weight:600;fill:${bad ? 'var(--crit)' : 'var(--ink)'}">${fmt(v.v)}${bad ? (v.v > ref[1] ? ' ▲' : ' ▼') : ''}</text>`;
  });
  return s + '</svg>';
}
function lineChart({ series, ref, unit, w = 640, h = 250, dom, fmt = x => x }) {
  const L = 44, R = 16, T = 16, B = 30, iw = w - L - R, ih = h - T - B;
  const all = series.flatMap(s => s.pts.map(p => p.v)), t0 = Math.min(...series.flatMap(s => s.pts.map(p => p.t))), t1 = Math.max(...series.flatMap(s => s.pts.map(p => p.t)));
  const d0 = dom ? dom[0] : Math.min(...all, ref ? ref[0] : Infinity) * .92, d1 = dom ? dom[1] : Math.max(...all, ref ? ref[1] : -Infinity) * 1.06;
  const x = t => L + (t1 === t0 ? iw / 2 : (t - t0) / (t1 - t0) * iw), y = v => T + ih - (v - d0) / (d1 - d0) * ih;
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Trend chart: ${series.map(q => q.name).join(' and ')}">`;
  for (let i = 0; i <= 4; i++) { const v = d0 + (d1 - d0) * i / 4; s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--gridl)"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" class="mono">${fmt(+v.toFixed(d1 - d0 < 10 ? 1 : 0))}</text>`; }
  if (ref) s += `<rect x="${L}" y="${y(Math.min(ref[1], d1))}" width="${iw}" height="${Math.max(1, y(Math.max(ref[0], d0)) - y(Math.min(ref[1], d1)))}" fill="var(--band)" opacity=".7"/><text x="${w - R - 4}" y="${y(Math.min(ref[1], d1)) + 12}" text-anchor="end" font-size="10">normal ${ref[0]}–${ref[1]}</text>`;
  const pts0 = series[0].pts;
  pts0.forEach(p => s += `<text x="${x(p.t)}" y="${h - 9}" text-anchor="middle" font-size="10">${fmtS(p.t)}</text>`);
  series.forEach((q, si) => {
    const col = si === 0 ? 'var(--bar)' : 'var(--s2)', d = q.pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    if (series.length === 1) s += `<path d="${d} L${x(q.pts[q.pts.length - 1].t)} ${T + ih} L${x(q.pts[0].t)} ${T + ih} Z" fill="${col}" opacity=".1"/>`;
    s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>`;
    q.pts.forEach((p, i) => { const last = i === q.pts.length - 1; s += `<circle cx="${x(p.t)}" cy="${y(p.v)}" r="${last ? 5 : 4}" fill="${last ? col : 'var(--surface)'}" stroke="${col}" stroke-width="2" tabindex="0" data-tip="${esc(q.name + ' · ' + fmtD(p.t) + ': ' + fmt(p.v) + ' ' + unit)}"/>`; });
    const lp = q.pts[q.pts.length - 1]; s += `<text x="${Math.min(x(lp.t), w - 24)}" y="${y(lp.v) - 10}" text-anchor="end" class="mono" style="font-weight:600;fill:var(--ink)">${fmt(lp.v)}</text>`;
  });
  return s + '</svg>';
}
function sparkline(vals, w = 90, h = 28) {
  if (vals.length < 2) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), x = i => 2 + i / (vals.length - 1) * (w - 4), y = v => h - 3 - (mx === mn ? .5 : (v - mn) / (mx - mn)) * (h - 8);
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${vals.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')}" fill="none" stroke="var(--bar)" stroke-width="2"/><circle cx="${x(vals.length - 1)}" cy="${y(vals[vals.length - 1])}" r="3" fill="var(--bar)"/></svg>`;
}
function areaSpark(vals, w = 160, h = 42, col = 'var(--c1)') {
  if (vals.length < 2) return '';
  const id = 'g' + Math.random().toString(36).slice(2, 7), mn = Math.min(...vals), mx = Math.max(...vals), x = i => 2 + i / (vals.length - 1) * (w - 4), y = v => h - 5 - (mx === mn ? .5 : (v - mn) / (mx - mn)) * (h - 12);
  const d = vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${w - 2} ${h} L2 ${h} Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function donut(items, size = 132, center = '') {
  const tot = items.reduce((a, b) => a + b.v, 0) || 1, r = 46, C = 2 * Math.PI * r; let off = 0;
  const arcs = items.filter(i => i.v).map(i => { const len = i.v / tot * C, el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${i.c}" stroke-width="14" stroke-dasharray="${Math.max(0, len - 2).toFixed(1)} ${(C - len + 2).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 60 60)" data-tip="${esc(i.l + ': ' + i.v)}" tabindex="0"/>`; off += len; return el; }).join('');
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${esc(items.map(i => i.l + ' ' + i.v).join(', '))}"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="14"/>${arcs}</svg><b>${center}</b></div>`;
}
function scoreRing(score, col, size = 124) {
  const r = 50, C = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="Health score ${score} out of 100"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="11"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${col}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(score / 100 * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/></svg><b>${score}</b><small>of 100</small></div>`;
}
function rangeBar(v, lo, hi, min, max) {
  const p = x => Math.max(2, Math.min(98, (x - min) / (max - min) * 100)), bad = v < lo || v > hi;
  return `<div class="rangebar" role="img" aria-label="Value ${v}, normal range ${lo} to ${hi}${bad ? ', outside range' : ''}"><span class="ok" style="left:${p(lo)}%;width:${p(hi) - p(lo)}%"></span><span class="pin ${bad ? 'bad' : ''}" style="left:${p(v)}%"></span></div>`;
}
function hospitalArt(id) {
  const pal = { h1: ['#0f8f86', '#2aa7c9'], h2: ['#3478f6', '#7a62c8'], h3: ['#12a37f', '#3478f6'] }[id] || ['#7a62c8', '#2aa7c9'];
  return `<svg viewBox="0 0 400 92" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="ha${id}" x1="0" x2="1"><stop offset="0" stop-color="${pal[0]}"/><stop offset="1" stop-color="${pal[1]}"/></linearGradient></defs><rect width="400" height="92" fill="url(#ha${id})"/><g fill="#fff" opacity=".16"><rect x="250" y="26" width="46" height="66" rx="3"/><rect x="300" y="8" width="62" height="84" rx="3"/><rect x="366" y="38" width="34" height="54" rx="3"/></g><g fill="${pal[0]}" opacity=".55"><rect x="258" y="36" width="8" height="8"/><rect x="274" y="36" width="8" height="8"/><rect x="310" y="20" width="8" height="8"/><rect x="326" y="20" width="8" height="8"/><rect x="342" y="20" width="8" height="8"/></g><path d="M322 62h16m-8-8v16" stroke="#fff" stroke-width="4" opacity=".7"/><path d="M0 70c60-20 100 20 170 0s90-10 120 6" stroke="#fff" stroke-width="2" fill="none" opacity=".35"/></svg>`;
}
function repThumb(r) {
  const t = r.type, hdr = '<rect x="6" y="6" width="20" height="3" rx="1.5" fill="#c5cde0"/><rect x="6" y="12" width="12" height="2" rx="1" fill="#dfe4ef"/>';
  let b;
  if (t === 'Blood Test') b = [0, 1, 2, 3].map(i => `<rect x="6" y="${20 + i * 7}" width="14" height="2" rx="1" fill="#c5cde0"/><rect x="26" y="${20 + i * 7}" width="8" height="2" rx="1" fill="${i === 1 ? '#e0574b' : '#8fa0c4'}"/>`).join('');
  else if (t === 'X-Ray' || t === 'MRI' || t === 'Ultrasound') b = '<rect x="0" y="18" width="40" height="34" fill="#101827"/><ellipse cx="20" cy="36" rx="12" ry="14" fill="#5b6a86" opacity=".7"/><path d="M20 22v28M12 30c4 2 12 2 16 0M11 38c5 2 13 2 18 0" stroke="#c9d3e8" stroke-width="1" fill="none"/>';
  else if (t === 'ECG') b = '<path d="M2 38h8l3-10 5 20 4-26 3 16h13" stroke="#0b857c" stroke-width="1.6" fill="none"/>' + [0, 1].map(i => `<rect x="6" y="${22 + i * 4}" width="14" height="2" rx="1" fill="#d3d9e8"/>`).join('');
  else if (t === 'Prescription') b = '<text x="6" y="34" font-size="16" font-weight="700" fill="#0b857c" font-family="serif">Rx</text>' + [0, 1, 2].map(i => `<rect x="6" y="${40 + i * 4}" width="${28 - i * 6}" height="2" rx="1" fill="#c5cde0"/>`).join('');
  else b = [0, 1, 2, 3, 4].map(i => `<rect x="6" y="${20 + i * 6}" width="${i % 2 ? 26 : 28}" height="2" rx="1" fill="#d3d9e8"/>`).join('');
  return `<span class="thumb" aria-hidden="true"><svg viewBox="0 0 40 52"><rect width="40" height="52" fill="#fff"/>${hdr}${b}</svg></span>`;
}
function riskBars(bd) {
  return bd.slice().sort((a, b) => b.score - a.score).map(b => { const [lv, k, ic] = riskLevel(b.score); return `<div class="rbar" data-tip="${esc(b.label)} risk score ${b.score} of 100 (${lv})"><span>${esc(b.label)}</span><div class="trk"><i class="${b.score >= 60 ? 'hi' : b.score >= 30 ? 'md' : ''}" style="width:${Math.max(3, b.score)}%"></i></div><span class="mono" style="display:flex;gap:6px;align-items:center;justify-content:flex-end">${b.score} ${badge(k, lv, ic)}</span></div>`; }).join('');
}
const gauge = s => { const [lv, k] = riskLevel(s); const col = k === 'crit' ? 'var(--crit)' : k === 'warn' ? 'var(--warn)' : 'var(--good)'; return `<div class="risk"><div class="gauge" style="--g:${s};--gc:${col}" role="img" aria-label="Risk score ${s} of 100, ${lv}"><span>${s}</span></div><div>${badge(k, lv + ' risk', riskLevel(s)[2])}<div class="faint" style="font-size:12px;margin-top:3px">AI score out of 100</div></div></div>`; };

/* ----- motion: staggered entrance, count-up numbers (route changes only) ----- */
function enhance(m) {
  const els = [...m.querySelectorAll('.card,.tile,.kpi,.appt,.hero,.qtile,.kcol,.tw,.clinic,.px-card,.alert')].filter(e => !e.closest('.dlg'));
  els.forEach((e, i) => e.style.setProperty('--i', Math.min(i, 16)));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  m.querySelectorAll('.kpi .v,.countup').forEach(el => { const t = el.textContent.trim(); if (!/^\d{1,5}$/.test(t)) return; const n = +t, t0 = performance.now(); (function f(now) { const k = Math.min(1, (now - t0) / 800), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(n * e); if (k < 1 && el.isConnected) requestAnimationFrame(f); else el.textContent = n; })(t0); });
  clearTimeout(V.animT); V.animT = setTimeout(() => m.classList.remove('anim'), 1400);
}

/* ----- global event wiring ----- */
function bootEvents() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) { if ((S.demo || S.menu) && !e.target.closest('.demo')) { S.demo = false; S.menu = false; renderChrome(); } return; }
    if (el.dataset.act === 'scrim' && e.target !== el) return;
    if (el.tagName === 'A') e.preventDefault();
    if (ACT_ROLE[el.dataset.act] && blocked(ACT_ROLE[el.dataset.act])) return;
    const f = ACT[el.dataset.act]; if (f) f(el, e);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (V.overlayOpen) closeOverlay(); else if (S.demo || S.menu) { S.demo = false; S.menu = false; renderChrome(); } return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-act][tabindex]') && !e.target.matches('input,textarea,select,button')) { e.preventDefault(); e.target.click(); return; }
    if (e.key === 'Tab' && V.overlayOpen) {
      const f = $$('#overlay a[href],#overlay button:not([disabled]),#overlay input:not([disabled]),#overlay select,#overlay textarea,#overlay [tabindex="0"]').filter(x => x.offsetParent !== null);
      if (!f.length) return; const a = f[0], b = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
    }
  });
  document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el && INP[el.dataset.input]) INP[el.dataset.input](el, e); });
  document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && CHG[el.dataset.change]) CHG[el.dataset.change](el, e); });
  document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); if (FRM_ROLE[f.dataset.form] && blocked(FRM_ROLE[f.dataset.form])) return; FRM[f.dataset.form] && FRM[f.dataset.form](f, e); } });
  const tipOn = e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t); };
  document.addEventListener('mouseover', tipOn); document.addEventListener('focusin', tipOn);
  const tipOff = e => { if (e.target.closest && e.target.closest('[data-tip]')) $('#tip').hidden = true; };
  document.addEventListener('mouseout', tipOff); document.addEventListener('focusout', tipOff);
  document.addEventListener('dragover', e => { const d = e.target.closest('.drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  document.addEventListener('dragleave', e => { const d = e.target.closest('.drop'); if (d) d.classList.remove('over'); });
  document.addEventListener('drop', e => { const d = e.target.closest('.drop'); if (d) { e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer.files[0]) pickFile(e.dataTransfer.files[0]); } });
  window.addEventListener('hashchange', onRoute);
}
ACT.close = () => closeOverlay();
ACT.scrim = () => closeOverlay();
ACT['confirm-yes'] = async el => { const cb = V.confirmCb; V.confirmCb = null; await busy(el, async () => { try { await cb(); } catch (e) { toast(e.message, 'crit'); return; } }); if (V.overlayOpen && !V.keepOpen) closeOverlay(); V.keepOpen = false; };
ACT.menu = () => { S.side = !S.side; $('#side').classList.toggle('open', S.side); };
ACT.demo = () => { S.demo = !S.demo; S.menu = false; renderChrome(); };
ACT.theme = () => { const r = document.documentElement, dark = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); r.dataset.theme = dark ? 'light' : 'dark'; renderChrome(); paint(false); };
ACT.retry = () => render(true);
ACT.reset = () => { seed(); S.demo = false; V.chat = null; toast('Demo data reset'); const r = parseHash(); if (r.page === 'case' || r.page === 'brief') location.hash = r.role + '-overview'; render(true); };
CHG.failNet = el => { S.failNet = el.checked; toast(S.failNet ? 'Network failures on. Try an upload, share or vitals submit.' : 'Network back to normal'); };
CHG.failAI = el => { S.failAI = el.checked; };
CHG.autoConf = el => { S.autoConf = el.checked; };

/* ----- sign-in, sessions and per-person authorization ----- */
function scopeLine(user) { return user.role === 'patient' ? 'Only your own records and the cases you share.' : user.role === 'receptionist' ? `Cases shared with ${HOSPITALS[user.hospitalId].name}.` : `Cases assigned to ${DOCTORS[user.doctorId].name}.`; }
function userPop() {
  const u = S.user;
  return `<div class="pop" role="dialog" aria-label="Account"><div class="row nw">${avatar(u.name, 'lg')}<div style="min-width:0"><strong>${esc(u.name)}</strong><div class="muted" style="font-size:12px;overflow-wrap:anywhere">${esc(u.email)}</div><div style="margin-top:4px">${badge(u.role === 'admin' ? 'ai' : 'info', ROLE_LABEL[u.role])}</div></div></div>
  <div class="muted" style="font-size:13px">${esc(whoSub())}</div><button class="btn" data-act="signout">${icon('logout', 'sm')} Sign out</button></div>`;
}
const lgs = () => V.lg || (V.lg = { tab: 'in', role: 'patient', vals: {}, err: {} });
const WF = [['Patient voice or text', 'mic', 'Tell ZeptAI what is wrong'], ['Assistant dialogue', 'chat', 'A guided, conversational intake'], ['Information extraction', 'sparkle', 'Symptoms, history and medicines pulled out'], ['Structured summary', 'clip', 'One clear, reviewable brief'], ['Clinician verification', 'userCheck', 'A doctor reviews and prescribes'], ['Records and export', 'share', 'Shared only with your consent']];
const SPECS = ['General Physician', 'Cardiologist', 'Endocrinologist', 'Pulmonologist', 'Dermatologist', 'Paediatrician', 'Gynaecologist', 'Orthopaedic', 'ENT', 'Neurologist', 'Psychiatrist'];
function authForm() {
  const L = lgs(), v = L.vals, e = L.err, st = L.role !== 'patient', doc = L.role === 'doctor';
  const F = (id, label, o = {}) => fieldHtml({ id: 'su-' + id, label, value: v[id] || '', error: e[id], req: true, ...o });
  return L.tab === 'in'
    ? `<form data-form="login" novalidate class="stack" style="gap:14px"><div id="lgErr" role="alert">${L.msg ? `<div class="alert a-crit">${icon('alert')}<div>${esc(L.msg)}</div></div>` : ''}</div>
      ${fieldHtml({ id: 'lg-email', label: 'Email', type: 'email', req: true, value: v.email || '', attrs: 'autocomplete="username" placeholder="name@example.com"' })}${fieldHtml({ id: 'lg-pass', label: 'Password', type: 'password', req: true, attrs: 'autocomplete="current-password"' })}
      <button class="btn primary lg" id="lgGo">Sign in ${icon('chevR', 'sm')}</button></form>`
    : `<form data-form="signup" novalidate class="stack" style="gap:12px"><div class="lbl">I am a</div>
      <div class="seg full" role="group" aria-label="Account type">${[['patient', 'Patient', 'user'], ['doctor', 'Doctor', 'stetho'], ['receptionist', 'Receptionist', 'clip']].map(([k, l, i]) => `<button type="button" data-act="su-role" data-v="${k}" aria-pressed="${L.role === k}">${icon(i, 'sm')} ${l}</button>`).join('')}</div>
      ${F('name', 'Full name', { attrs: 'autocomplete="name" placeholder="' + (doc ? 'Dr. Full Name' : 'Your name') + '"' })}${F('email', 'Email', { type: 'email', attrs: 'autocomplete="email" placeholder="name@example.com"' })}
      ${st ? `<div class="vgrid">${fieldHtml({ id: 'su-hosp', label: 'Hospital or clinic', opts: Object.values(HOSPITALS).map(h => h.name), value: v.hosp || Object.values(HOSPITALS)[0].name, req: true })}${doc ? fieldHtml({ id: 'su-spec', label: 'Speciality', opts: SPECS, value: v.spec || SPECS[0], req: true }) : ''}</div>` : `<div class="vgrid">${F('age', 'Age', { type: 'number', attrs: 'inputmode="numeric" min="0" max="120"' })}${fieldHtml({ id: 'su-sex', label: 'Sex', opts: ['Female', 'Male', 'Other'], value: v.sex || 'Female', req: true })}</div>`}
      <div class="vgrid">${F('pass', 'Password', { type: 'password', hint: 'At least 8 characters with a letter and a number.', attrs: 'autocomplete="new-password"' })}${F('pass2', 'Confirm password', { type: 'password', attrs: 'autocomplete="new-password"' })}</div>
      ${st ? `<div class="alert a-info">${icon('shield')}<div class="ink" style="font-size:13px">Staff accounts are checked by an administrator before first sign-in. Your hospital will see you only after approval.</div></div>` : ''}
      <label class="check"><input type="checkbox" id="su-agree" ${v.agree ? 'checked' : ''}><span>I agree to the privacy terms. My records stay private until I choose to share them.</span></label><div id="su-agree-m">${e.agree ? `<div class="err" style="color:var(--crit);font-size:12px">${icon('alert', 'sm')} ${esc(e.agree)}</div>` : ''}</div>
      <button class="btn primary lg" id="suGo">${st ? 'Request account' : 'Create account'} ${icon('chevR', 'sm')}</button></form>`;
}
function showLogin(msg = '') {
  S.menu = false; S.demo = false; $('#app').hidden = true; const L = $('#login'); L.hidden = false;
  const g = lgs(); if (msg) g.msg = msg;
  const groups = [['admin', 'Administrator'], ['patient', 'Patients'], ['receptionist', 'Reception desks'], ['doctor', 'Doctors']];
  L.innerHTML = `<div class="auth"><section class="auth-hero"><i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i>
    <div class="brand" style="padding:0"><div class="logo" aria-hidden="true">${icon('heartPulse')}</div><div><b>ZeptAI</b><span>Clinical Dashboards</span></div></div>
    <h1>From first symptom to a prepared doctor.</h1><p>Patients share only what they choose. Reception records vitals in a minute. Doctors open one clear brief, review history and prescribe in the same place.</p>
    <ol class="wf" aria-label="How ZeptAI works">${WF.map(([t, i, d], k) => `<li style="--i:${k}"><span class="wf-ic">${icon(i)}</span><span><b>${t}</b><small>${d}</small></span></li>`).join('')}</ol>
    <div class="trust"><span>${icon('lock', 'sm')} Consent-based sharing</span><span>${icon('shield', 'sm')} Role-based access</span><span>${icon('building', 'sm')} Works across hospitals</span></div></section>
    <section class="auth-card"><div class="tabs full" role="tablist" aria-label="Sign in or create an account"><button role="tab" aria-selected="${g.tab === 'in'}" data-act="lg-tab" data-v="in">Sign in</button><button role="tab" aria-selected="${g.tab === 'up'}" data-act="lg-tab" data-v="up">Create account</button></div>
    <h2 style="font-size:24px;margin:6px 0 4px">${g.tab === 'in' ? 'Welcome back' : 'Join ZeptAI'}</h2><p class="muted" style="margin-bottom:16px">${g.tab === 'in' ? 'Sign in to your workspace.' : 'It takes about a minute.'}</p>
    <div id="authForm">${authForm()}</div>
    <details class="demo-acc" ${g.tab === 'in' ? 'open' : ''}><summary>${icon('zap', 'sm')} Try a demo account <span class="faint">(password <span class="mono">${DEMO_PASSWORD}</span>)</span></summary>
    ${groups.map(([r, l]) => `<div class="lbl" style="margin:12px 0 5px">${l}</div><div class="qgrid">${ACCOUNTS.filter(a => a.role === r && a.status !== 'pending').map(a => `<button class="qa" type="button" data-act="quick-login" data-id="${a.id}">${avatar(a.name, 'sm')}<span><strong>${esc(a.name)}</strong><small>${esc(a.role === 'receptionist' ? HOSPITALS[a.hospitalId].name : a.role === 'doctor' ? DOCTORS[a.doctorId].spec + ' · ' + HOSPITALS[DOCTORS[a.doctorId].hospitalId].name : a.role === 'admin' ? 'All hospitals' : 'Patient')}</small></span></button>`).join('')}</div>`).join('')}</details></section></div>`;
  g.msg = ''; const e = $('#lg-email, #su-name'); e && e.focus();
}
ACT['lg-tab'] = el => { const g = lgs(); g.tab = el.dataset.v; g.err = {}; g.msg = ''; showLogin(); };
ACT['su-role'] = el => { const g = lgs(); keepVals(); g.role = el.dataset.v; g.err = {}; $('#authForm').innerHTML = authForm(); const b = $('#authForm [data-act=su-role][aria-pressed=true]'); b && b.focus(); };
function keepVals() { const g = lgs(); ['name', 'email', 'age', 'sex', 'hosp', 'spec', 'pass', 'pass2'].forEach(k => { const x = $('#su-' + k); if (x && k !== 'pass' && k !== 'pass2') g.vals[k] = x.value; }); const a = $('#su-agree'); if (a) g.vals.agree = a.checked; }
async function doLogin(email, pass, btn, quick) {
  const acc = ACCOUNTS.find(a => a.email.toLowerCase() === email.trim().toLowerCase());
  await busy(btn, async () => {
    await sleep(450);
    if (!acc || pass !== (acc.pass || DEMO_PASSWORD)) { lgs().vals.email = email; showLogin('The email or password is not right. Check both, or pick a demo account below.'); return; }
    if (acc.status === 'pending') { lgs().vals.email = email; showLogin('Your account is waiting for administrator approval. You will be able to sign in as soon as it is approved.'); return; }
    startSession(acc);
  });
}
function startSession(acc) {
  S.user = acc; S.role = acc.role; if (acc.patientId) ME.patient = acc.patientId; if (acc.role === 'receptionist') { S.rec = acc.hospitalId; ME.receptionist = acc.name; } if (acc.role === 'doctor') S.doc = acc.doctorId;
  Object.assign(V, { rep: { q: '', type: 'All', src: 'All', sort: 'new' }, rq: { q: '', status: 'All', doc: 'All', view: 'board', flag: false }, dq: { q: '', st: 'Ready', risk: 'All', sort: 'risk' }, pf: { edit: false, err: {} }, chat: null, vit: null, up: null, sh: null, dtab: 'summary', dtabCase: null, viewed: null, dviewed: null, lg: null });
  toast('Signed in as ' + acc.name); const t = acc.role + '-overview'; if (location.hash.slice(1) === t) onRoute(); else location.hash = t;
  if (!location.hash.startsWith('#' + acc.role)) location.hash = t;
}
FRM.login = (f) => {
  const em = $('#lg-email').value.trim(), pw = $('#lg-pass').value; let bad = false;
  const set = (k, m) => { $('#lg-' + k + '-m').innerHTML = m ? `<div class="err">${icon('alert', 'sm')}<span>${esc(m)}</span></div>` : ''; $('#lg-' + k).setAttribute('aria-invalid', m ? 'true' : 'false'); if (m) bad = true; };
  set('email', /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) ? '' : 'Enter your email address, for example name@example.com.'); set('pass', pw ? '' : 'Enter your password.');
  if (bad) { const x = $('#login [aria-invalid="true"]'); x && x.focus(); return; }
  doLogin(em, pw, $('#lgGo'));
};
FRM.signup = async () => {
  const g = lgs(); keepVals(); const v = g.vals, pw = $('#su-pass').value, pw2 = $('#su-pass2').value, e = {}, st = g.role !== 'patient';
  if ((v.name || '').trim().length < 3) e.name = 'Enter your full name, at least 3 characters.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((v.email || '').trim())) e.email = 'Enter a valid email address, for example name@example.com.';
  else if (ACCOUNTS.some(a => a.email.toLowerCase() === v.email.trim().toLowerCase())) e.email = 'An account with this email already exists. Sign in instead, or use a different email.';
  if (!st) { const age = +v.age; if (!v.age || !(age >= 0 && age <= 120)) e.age = 'Enter your age as a number between 0 and 120.'; }
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) e.pass = 'Use at least 8 characters, including a letter and a number.';
  if (pw2 !== pw) e.pass2 = 'The two passwords do not match. Type the same password again.';
  if (!v.agree) e.agree = 'Tick the box to agree to the privacy terms.';
  g.err = e; if (Object.keys(e).length) { $('#authForm').innerHTML = authForm(); const f = $('#authForm [aria-invalid="true"]') || $('#su-agree'); f && f.focus(); return; }
  await busy($('#suGo'), async () => {
    await sleep(700);
    const id = 'u' + (ACCOUNTS.length + 20) + Math.random().toString(36).slice(2, 4), acc = { id, role: g.role, name: v.name.trim(), email: v.email.trim(), pass: pw };
    if (g.role === 'patient') { const pid = 'p' + id; DB.patients[pid] = { id: pid, name: acc.name, age: +v.age, sex: v.sex || 'Female', phone: '', email: acc.email, blood: 'Unknown', heightCm: '', weightKg: '', allergies: 'Not recorded', conditions: 'Not recorded', medications: 'None', emergencyName: '', emergencyPhone: '' }; acc.patientId = pid; ACCOUNTS.push(acc); logAudit(acc.name, 'patient', 'created', `New patient account created for ${acc.name}`, pid); toast('Welcome to ZeptAI, ' + acc.name.split(' ')[0]); V.lg = null; startSession(acc); location.hash = 'patient-profile'; return; }
    acc.status = 'pending'; acc.hospitalId = (Object.values(HOSPITALS).find(h => h.name === v.hosp) || Object.values(HOSPITALS)[0]).id; if (g.role === 'doctor') acc.spec = v.spec || SPECS[0];
    ACCOUNTS.push(acc); g.tab = 'in'; g.vals = { email: acc.email }; g.err = {}; showLogin(); $('#authForm').insertAdjacentHTML('afterbegin', `<div class="alert a-good" role="status" style="margin-bottom:12px">${icon('check')}<div class="ink"><strong>Request sent.</strong> An administrator will approve your ${g.role} account for ${esc(HOSPITALS[acc.hospitalId].name)}. Then you can sign in.</div></div>`);
  });
};
ACT['quick-login'] = el => { const a = ACCOUNTS.find(x => x.id === el.dataset.id); doLogin(a.email, a.pass || DEMO_PASSWORD, null); };
ACT.usermenu = () => { S.menu = !S.menu; S.demo = false; renderChrome(); };
ACT.signout = () => { closeOverlay(true); const n = S.user && S.user.name; S.user = null; S.menu = false; S.denied = false; V.chat = null; history.replaceState(null, '', location.pathname + location.search); showLogin(); toast((n || 'You') + ' signed out'); };
/* role guards on actions: the UI hides what a role cannot do, and these block it if it is triggered anyway */
const ACT_ROLE = { upload: 'patient', 'share-new': 'patient', 'sh-go': 'patient', revoke: 'patient', 'start-chat-go': 'patient', 'chat-end': 'patient', checkin: 'receptionist', walkin: 'receptionist', 'job-retry': 'receptionist', 'mark-reviewed': 'doctor', 'copy-brief': 'doctor' };
const FRM_ROLE = { upload: 'patient', profile: 'patient', chat: 'patient', checkin: 'receptionist', vitals: 'receptionist', dnote: 'doctor', 'rec-add': 'doctor' };
function blocked(role) { if (S.user && (S.user.role === role || S.user.role === 'admin')) return false; toast('Your account does not have permission to do that.', 'crit'); if (S.user) logAudit(S.user.name, S.user.role, 'denied', `${S.user.name} attempted an action reserved for ${role} accounts`); return true; }
