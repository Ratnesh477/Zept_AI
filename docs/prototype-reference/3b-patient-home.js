'use strict';
/* ===== Patient portal: rich overview, appointments, share with clinic, access & revocation ===== */
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const sameDay = (a, b) => midnight(a) === midnight(b);
const myAppts = () => list('appointments').filter(a => a.patientId === ME.patient);
const upcoming = () => myAppts().filter(a => ['confirmed', 'requested'].includes(a.status) && a.at > Date.now() - 30 * 6e4).sort((a, b) => a.at - b.at);
const pastAppts = () => myAppts().filter(a => a.status === 'completed' || (a.status === 'confirmed' && a.at <= Date.now() - 30 * 6e4)).sort((a, b) => b.at - a.at);
const dayLabel = t => { const n = Math.round((midnight(t) - midnight(Date.now())) / D); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 && n < 7 ? DAYN[new Date(t).getDay()] : fmtS(t); };
const countdown = t => { const n = Math.round((midnight(t) - midnight(Date.now())) / D); if (n === 0) { const m = Math.round((t - Date.now()) / 6e4); return m > 60 ? 'Today at ' + fmtT(t) : m > 0 ? 'In ' + m + ' min' : 'Happening now'; } return n === 1 ? 'Tomorrow, ' + fmtT(t) : 'In ' + n + ' days'; };
const typeIc = t => t === 'Video' ? 'video' : t === 'Follow-up' ? 'refresh' : 'building';
const apptBadge = a => a.status === 'requested' ? badge('warn', 'Awaiting confirmation', 'clock') : a.status === 'cancelled' ? badge('neu', 'Cancelled', 'x') : a.status === 'completed' || a.at < Date.now() ? badge('neu', 'Completed', 'checks') : badge('good', 'Confirmed', 'check');

/* ----- labs, vitals, medication helpers ----- */
function parseRef(ref) {
  const s = String(ref); let m;
  if ((m = s.match(/^([\d.]+)\s*[–-]\s*([\d.]+)$/))) return [+m[1], +m[2]];
  if ((m = s.match(/^<\s*([\d.]+)/))) return [0, +m[1]];
  if ((m = s.match(/^>\s*([\d.]+)/))) return [+m[1], +m[1] * 2];
  return null;
}
function labSeries() {
  const out = {};
  myReports().filter(r => r.body && r.body.kind === 'lab').sort((a, b) => a.date - b.date).forEach(r => r.body.rows.forEach(x => { if (typeof x.value === 'number') (out[x.test] = out[x.test] || { test: x.test, unit: x.unit, ref: x.ref, pts: [] }).pts.push({ t: r.date, v: x.value, flag: x.flag }); }));
  return Object.values(out);
}
const latestLabRows = () => { const rs = myReports().filter(r => r.body && r.body.kind === 'lab').sort((a, b) => b.date - a.date).slice(0, 2); return rs.flatMap(r => r.body.rows.map(x => ({ ...x, rep: r }))); };
const myVisits = () => list('visits').filter(v => v.patientId === ME.patient).sort((a, b) => a.at - b.at);
const myMeds = () => list('meds').filter(m => m.patientId === ME.patient);
const adherence = () => { const ms = myMeds(); if (!ms.length) return null; const tot = ms.length * 7, got = ms.reduce((a, m) => a + m.log.reduce((x, y) => x + y, 0), 0); return Math.round(got / tot * 100); };
function healthScore() {
  const v = myVisits().slice(-1)[0], f = v ? flagsOf(v.vitals) : null, keys = ['sys', 'dia', 'pulse', 'temp', 'spo2', 'sugar'];
  const vitals = f ? Math.round(keys.filter(k => !f[k]).length / keys.length * 100) : null;
  const rows = latestLabRows(), labs = rows.length ? Math.round(rows.filter(x => !x.flag).length / rows.length * 100) : null;
  const med = adherence(), p = meP(), prof = Math.round(PF.filter(([k]) => String(p[k] ?? '').trim()).length / PF.length * 100);
  const fac = [['Vitals in range', vitals, 'activity', v ? 'Last visit ' + fmtS(v.at) : 'No visit yet'], ['Lab markers in range', labs, 'drop', rows.length ? rows.filter(x => x.flag).length + ' outside range' : 'No labs yet'], ['Medicines taken', med, 'pill', 'Past 7 days'], ['Profile complete', prof, 'user', 'Keeps shared info accurate']].filter(x => x[1] != null);
  const score = Math.round(fac.reduce((a, x) => a + x[1], 0) / (fac.length || 1));
  return { score, fac };
}
function reminders() {
  const r = [], nx = upcoming()[0];
  if (nx) { const n = Math.round((midnight(nx.at) - midnight(Date.now())) / D); if (n <= 3) r.push({ ic: 'calendar', t: `${nx.type} visit with ${DOCTORS[nx.doctorId].name}`, s: countdown(nx.at) + ' · ' + fmtT(nx.at), act: 'goto', page: 'appointments' }); }
  const left = myMeds().filter(m => !m.takenToday).length; if (left) r.push({ ic: 'pill', t: `${plural(left, 'medicine')} still to take today`, s: 'Tick them off on your overview', act: 'goto', page: 'overview' });
  list('inquiries').filter(i => i.patientId === ME.patient && i.patientUnread).forEach(i => r.push({ ic: 'mail', t: `Reply from ${HOSPITALS[i.hospitalId].name}`, s: i.topic, act: 'goto', page: 'find' }));
  const nw = myReports().filter(x => x.source === 'hospital' && !DB.reads[x.id]); nw.forEach(x => r.push({ ic: 'inbox', t: `New result: ${x.title}`, s: 'Sent by ' + x.provider, act: 'open-report', id: x.id }));
  myCases().filter(c => c.status === 'ready_for_doctor').forEach(c => r.push({ ic: 'check', t: 'Your doctor is ready to review your brief', s: HOSPITALS[c.hospitalId].name, act: 'goto', page: 'share' }));
  myGrants().filter(g => g.status === 'active' && g.expires !== 'Until revoked' && g.expires !== 'Until I revoke').forEach(g => r.push({ ic: 'key', t: `Access for ${DOCTORS[g.doctorId].name} expires in ${g.expires}`, s: 'Review it any time', act: 'goto', page: 'access' }));
  return r;
}
function bellHtml() { const n = reminders().length; return `<button class="btn ghost sm bell" data-act="bell" aria-label="Reminders${n ? ', ' + n + ' new' : ''}">${icon('bell')}${n ? `<span class="n">${n}</span>` : ''}</button>`; }
ACT.bell = () => {
  const r = reminders();
  openOverlay(dlg('Reminders', r.length ? `<div class="list">${r.map(x => `<button class="li-btn" data-act="${x.act}" data-page="${x.page || ''}" data-id="${x.id || ''}"><span class="assure"><span class="ic">${icon(x.ic)}</span></span><span class="grow"><span class="t">${esc(x.t)}</span><br><span class="sub">${esc(x.s)}</span></span>${icon('chevR', 'sm')}</button>`).join('')}</div>` : empty('All caught up', 'Nothing needs your attention right now.', '', 'check'), '<button class="btn" data-act="close">Close</button>'), { drawer: true });
};
const _goto = ACT.goto; ACT.goto = el => { if (V.overlayOpen) closeOverlay(true); go('patient', el.dataset.page); };
const _openRep = ACT['open-report']; ACT['open-report'] = el => { if (V.overlayOpen) closeOverlay(true); DB.reads[el.dataset.id] = true; openReport(el.dataset.id, { patientView: true }); renderChrome(); };

ACT['med-tick'] = el => {
  const m = DB.meds[el.dataset.id]; m.takenToday = !m.takenToday; m.log[6] = m.takenToday ? 1 : 0;
  renderChrome(); paint(false); if (m.takenToday) toast(`${m.name} marked as taken`);
};

/* ===================== OVERVIEW ===================== */
function heroArt() {
  return `<svg class="art" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><circle cx="700" cy="30" r="170" fill="#fff" opacity=".07"/><circle cx="90" cy="320" r="150" fill="#fff" opacity=".07"/><circle cx="470" cy="260" r="90" fill="#fff" opacity=".05"/><path d="M0 235h170l22-52 34 100 30-70 20 22h524" fill="none" stroke="#fff" stroke-width="2.2" opacity=".22" stroke-linejoin="round"/><g stroke="#fff" opacity=".12" stroke-width="3" stroke-linecap="round"><path d="M640 70v26M627 83h26"/><path d="M730 150v18M721 159h18"/><path d="M360 40v16M352 48h16"/></g></svg>`;
}
function tile(key, label, ic, color, unit, get, fmtv, vis) {
  const vals = vis.map(get).filter(x => x != null);
  if (!vals.length) return `<div class="tile"><div class="k"><span class="dotic" style="background:${color}">${icon(ic, 'sm')}</span>${label}</div><div class="v">—</div><div class="d">No readings yet</div></div>`;
  const last = vals[vals.length - 1], prev = vals.length > 1 ? vals[vals.length - 2] : null, dv = prev == null ? null : +(last - prev).toFixed(1);
  const lv = vis[vis.length - 1], fl = flagsOf(lv.vitals), bad = key === 'bp' ? (fl.sys || fl.dia) : fl[key];
  return `<div class="tile"><div class="k"><span class="dotic" style="background:${color}">${icon(ic, 'sm')}</span>${label}</div>
  <div class="v">${fmtv(last, lv.vitals)}<small>${unit}</small></div>
  <div class="d">${bad ? badge('warn', bad === 'Low' ? 'Below range' : 'Above range', 'flag') : badge('good', 'In range', 'check')}<span class="faint">${dv == null ? fmtS(lv.at) : (dv === 0 ? 'No change' : (dv > 0 ? '▲ ' : '▼ ') + Math.abs(dv)) + ' since ' + fmtS(vis[vis.length - 2].at)}</span></div>
  <div class="sp">${areaSpark(vals, 160, 42, color)}</div></div>`;
}
VIEW['patient/overview'] = () => {
  const p = meP(), hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const reps = myReports().sort((a, b) => b.date - a.date), grants = myGrants().filter(g => g.status === 'active'), cases = myCases();
  const open = cases.filter(c => !['reviewed', 'revoked'].includes(c.status) && !accessRevoked(c)), lastCase = open[0] || cases[0];
  const up = upcoming(), nx = up[0], meds = myMeds(), left = meds.filter(m => !m.takenToday).length, vis = myVisits().slice(-5), rem = reminders();
  const hs = healthScore(), sc = hs.score, scCol = sc >= 80 ? 'var(--good)' : sc >= 60 ? 'var(--warn)' : 'var(--crit)';
  const sub = [up.length ? `${plural(up.length, 'upcoming appointment')}` : 'No upcoming appointments', meds.length ? (left ? `${plural(left, 'medicine')} to take today` : 'all medicines taken today') : '', `${plural(grants.length, 'clinic')} can see your records`].filter(Boolean).join(' · ');
  const nxDoc = nx && DOCTORS[nx.doctorId];

  /* hero */
  let out = `<section class="hero" aria-label="Welcome">${heroArt()}<div><div class="eyebrow">${DAYN[new Date().getDay()]}, ${fmtD(Date.now())}</div><h1>${greet}, ${esc(p.name.split(' ')[0])}</h1><p>${sub}.</p>
    <div class="acts"><button class="btn white" data-act="apt-new">${icon('calendar', 'sm')} Book appointment</button><button class="btn glass" data-act="share-new">${icon('share', 'sm')} Share records</button><button class="btn glass" data-act="start-chat">${icon('chat', 'sm')} Talk to ZeptAI</button></div></div>
    <div class="glassbox">${nx ? `<div class="kicker">${icon('calendar', 'sm')} Next appointment</div><div class="big" style="margin:4px 0 12px">${countdown(nx.at)}</div>
      <div class="row nw">${avatar(nxDoc.name, 'lg')}<div style="min-width:0"><strong style="display:block">${esc(nxDoc.name)}</strong><span style="opacity:.9;font-size:13px">${esc(nxDoc.spec)}</span><br><span style="opacity:.85;font-size:12px">${icon('mapPin', 'sm')} ${esc(HOSPITALS[nx.hospitalId].name)}</span></div></div>
      <div class="row" style="margin-top:12px"><span class="badge" style="background:rgba(255,255,255,.22);color:#fff">${icon(typeIc(nx.type), 'sm')} ${esc(nx.type)} · ${dayLabel(nx.at)}, ${fmtT(nx.at)}</span></div>
      <div class="row" style="margin-top:12px"><button class="btn glass sm" data-act="goto" data-page="appointments">Details</button>${nx.caseId ? `<span class="badge" style="background:rgba(255,255,255,.22);color:#fff">${icon('check', 'sm')} Records shared</span>` : `<button class="btn white sm" data-act="share-new" data-doc="${nx.doctorId}">${icon('share', 'sm')} Share records first</button>`}</div>`
      : `<div class="kicker">${icon('calendar', 'sm')} Next appointment</div><div class="big" style="margin:4px 0 8px">Nothing booked</div><p style="opacity:.9;font-size:13px;margin:0 0 12px">Pick a doctor and a time that suits you.</p><button class="btn white sm" data-act="apt-new">${icon('plus', 'sm')} Book appointment</button>`}</div></section>`;

  const QT = [['Book a visit', 'calendar', 'Pick a doctor and time', '#3478f6', 'apt-new'], ['Find care', 'search', 'Search hospitals', '#0b9e8f', 'goto|find'], ['Upload report', 'upload', 'Auto-sorted for you', '#7a62c8', 'upload'], ['Talk to ZeptAI', 'chat', 'Voice or text intake', '#f08a24', 'start-chat'], ['Share records', 'share', 'You stay in control', '#12a37f', 'share-new'], ['Messages', 'mail', 'Ask a hospital', '#e25b8f', 'goto|find']];
  out += `<div class="qgrid2" role="group" aria-label="Quick actions">${QT.map(([t, i, d, c, a]) => { const [act, pg] = a.split('|'); return `<button class="qtile" style="--qc:${c}66" data-act="${act}" ${pg ? `data-page="${pg}"` : ''}><span class="qi" style="background:linear-gradient(135deg,${c},${c}cc)">${icon(i)}</span><span><b>${t}</b><small>${d}</small></span></button>`; }).join('')}</div>
  <div class="promo green" style="margin-bottom:18px"><div class="grow"><h3>Your reports, sorted automatically</h3><p>Upload a PDF or photo and ZeptAI files it under Blood Test, MRI, X-Ray, ECG, Ultrasound or Prescription.</p></div><button class="btn white" data-act="upload">${icon('upload', 'sm')} Upload a report</button></div>`;

  /* health tiles */
  out += `<div class="grid g4" style="margin-bottom:18px">
    ${tile('bp', 'Blood pressure', 'heart', 'var(--c1)', 'mmHg', v => v.vitals.sys, (s, vt) => s + '/' + vt.dia, vis)}
    ${tile('pulse', 'Heart rate', 'activity', 'var(--c2)', 'bpm', v => v.vitals.pulse, x => x, vis)}
    ${tile('weightKg', 'Weight', 'scale', 'var(--c3)', 'kg', v => v.vitals.weightKg, x => x, vis).replace(/<span class="badge[^>]*>.*?<\/span>(?=<span class="faint">)/, '')}
    ${tile('spo2', 'Oxygen (SpO₂)', 'wind', 'var(--c4)', '%', v => v.vitals.spo2, x => x, vis)}</div>`;

  /* labs trend + appointments / score + meds */
  const ls = labSeries().filter(s => s.pts.length >= 2).sort((a, b) => b.pts.length - a.pts.length), sel = ls.find(s => s.test === V.labSel) || ls.find(s => s.test === 'Haemoglobin') || ls[0];
  const trend = sel ? (() => { const ref = parseRef(sel.ref), lp = sel.pts[sel.pts.length - 1], fp = sel.pts[0], better = ref && (lp.v >= ref[0] && lp.v <= ref[1]) ? 'good' : (Math.abs(lp.v - (ref ? (ref[0] + ref[1]) / 2 : lp.v)) < Math.abs(fp.v - (ref ? (ref[0] + ref[1]) / 2 : fp.v)) ? 'info' : 'warn');
    return `<section class="card"><div class="ch"><h2 class="grow">Lab trend</h2>${badge(better, better === 'good' ? 'In range' : better === 'info' ? 'Moving toward range' : 'Moving away from range', better === 'warn' ? 'flag' : 'trend')}</div>
    <div class="chips" role="group" aria-label="Choose a lab marker" style="margin-bottom:8px">${ls.slice(0, 6).map(s => `<button class="chip" data-act="lab-pick" data-v="${esc(s.test)}" aria-pressed="${s.test === sel.test}">${esc(s.test)}</button>`).join('')}</div>
    <div class="scrollx">${lineChart({ series: [{ name: sel.test, pts: sel.pts }], ref, unit: sel.unit, w: 640, h: 230, fmt: x => x })}</div>
    <p class="bandnote">${esc(sel.test)}: ${sel.pts.map(q => q.v).join(' → ')} ${esc(sel.unit)} across ${plural(sel.pts.length, 'result')}. Shaded band is the normal range${ref ? ' (' + esc(sel.ref) + ')' : ''}.</p></section>`; })()
    : `<section class="card"><h2 style="margin-bottom:8px">Lab trend</h2>${empty('Not enough results yet', 'Once you have two results for the same test, the trend appears here.', `<button class="btn" data-act="upload">${icon('upload', 'sm')} Upload a report</button>`, 'trend')}</section>`;

  const wk = Array.from({ length: 7 }, (_, i) => midnight(Date.now()) + i * D);
  const apptList = up.length ? up.slice(0, 3).map(a => apptRow(a)).join('') : `<p class="muted">No upcoming appointments.</p>`;
  const apptCard = `<section class="card"><div class="ch"><h2 class="grow">Upcoming appointments</h2><button class="btn ghost sm" data-act="goto" data-page="appointments">See all ${icon('chevR', 'sm')}</button></div>
    <div class="week" role="group" aria-label="Next seven days" style="margin-bottom:14px">${wk.map((d, i) => { const n = up.filter(a => sameDay(a.at, d)).length; return `<button class="day ${i === 0 ? 'today' : ''}" data-act="goto" data-page="appointments" aria-label="${DAYN[new Date(d).getDay()]} ${fmtS(d)}, ${n ? plural(n, 'appointment') : 'no appointments'}">${DAYN[new Date(d).getDay()]}<b>${new Date(d).getDate()}</b><span class="pip">${n ? '<i></i>' : ''}</span></button>`; }).join('')}</div>
    <div class="stack" style="gap:10px">${apptList}</div></section>`;

  const factors = hs.fac.map(([l, v, ic, s]) => `<div class="rbar" style="grid-template-columns:28px minmax(0,1fr) 44px;gap:10px" data-tip="${esc(l)}: ${v}%. ${esc(s)}"><span>${icon(ic, 'sm')}</span><div><div style="font-size:13px;font-weight:550">${esc(l)}</div><div class="trk" style="margin-top:4px"><i class="${v < 50 ? 'hi' : v < 80 ? 'md' : ''}" style="width:${Math.max(3, v)}%;background:${v >= 80 ? 'var(--c2)' : ''}"></i></div></div><span class="num" style="text-align:right;font-weight:600">${v}%</span></div>`).join('');
  const scoreCard = `<section class="card"><div class="ch"><h2 class="grow">Health score</h2>${badge(sc >= 80 ? 'good' : sc >= 60 ? 'warn' : 'crit', sc >= 80 ? 'Looking good' : sc >= 60 ? 'Needs attention' : 'See your doctor', sc >= 80 ? 'check' : 'flag')}</div>
    <div class="row nw" style="gap:18px;align-items:center;margin:4px 0 10px">${scoreRing(sc, scCol, 118)}<p class="muted" style="font-size:13px">Based on your last visit, recent labs, medicines and profile. It is a guide, not a diagnosis.</p></div>${factors}</section>`;

  const medRows = meds.length ? meds.map(m => `<div class="med ${m.takenToday ? 'done' : ''}"><span class="pill">${icon('pill')}</span><div class="grow" style="flex:1;min-width:0"><div class="t" style="font-weight:600">${esc(m.name)} <span class="faint" style="font-weight:400">${esc(m.dose)}</span></div><div class="sub faint" style="font-size:12px">${esc(m.when)} · ${esc(m.label)}</div></div><button class="tick" data-act="med-tick" data-id="${m.id}" aria-pressed="${m.takenToday}" aria-label="${esc(m.name)} ${m.takenToday ? 'taken, undo' : 'mark as taken'}">${icon('check', 'sm')}</button></div>`).join('') : '<p class="muted">No medicines on your list.</p>';
  const ad = adherence();
  const medCard = `<section class="card"><div class="ch"><h2 class="grow">Today's medicines</h2>${meds.length ? badge(left ? 'warn' : 'good', left ? left + ' to take' : 'All done', left ? 'clock' : 'check') : ''}</div>${medRows}
    ${ad != null ? `<div class="divider"></div><div class="row between"><span class="muted" style="font-size:13px">7-day adherence</span><strong class="num">${ad}%</strong></div><div class="week" style="margin-top:8px" aria-label="Medicines taken per day this week">${[6, 5, 4, 3, 2, 1, 0].map(i => { const day = midnight(Date.now()) - i * D, k = 6 - i, got = meds.reduce((a, m) => a + m.log[k], 0), pct = Math.round(got / meds.length * 100); return `<div class="day" data-tip="${DAYN[new Date(day).getDay()]}: ${got} of ${meds.length} taken" style="padding:6px 2px"><span style="width:100%;height:34px;display:flex;align-items:flex-end;justify-content:center"><span style="width:12px;border-radius:6px;height:${Math.max(6, pct * .34)}px;background:${pct === 100 ? 'var(--c2)' : pct >= 50 ? 'var(--c3)' : 'var(--line2)'}"></span></span>${DAYN[new Date(day).getDay()][0]}</div>`; }).join('')}</div>` : ''}</section>`;

  out += `<div class="grid g-main" style="margin-bottom:18px"><div class="stack">${trend}${apptCard}</div><div class="stack">${scoreCard}${medCard}</div></div>`;

  /* labs ranges, records donut, who can see */
  const rows = latestLabRows().sort((a, b) => (b.flag ? 1 : 0) - (a.flag ? 1 : 0)).slice(0, 4);
  const labCard = `<section class="card"><div class="ch"><h2 class="grow">Latest lab results</h2><button class="btn ghost sm" data-act="goto" data-page="reports">All reports ${icon('chevR', 'sm')}</button></div>
    ${rows.length ? rows.map(x => { const r = parseRef(x.ref), span = r ? r[1] - r[0] : 1, mn = r ? r[0] - span * .8 : 0, mx = r ? r[1] + span * .8 : x.value * 2; return `<div style="padding:8px 0"><div class="row between"><span style="font-weight:550">${esc(x.test)}</span><span class="num"><strong>${x.value}</strong> <span class="faint">${esc(x.unit)}</span> ${x.flag ? badge('warn', x.flag, x.flag === 'High' ? 'arrowUp' : 'arrowDown') : badge('good', 'Normal', 'check')}</span></div>${r ? rangeBar(x.value, r[0], r[1], Math.max(0, mn), mx) : ''}<div class="faint" style="font-size:11px">Normal ${esc(x.ref)} ${esc(x.unit)} · ${esc(x.rep.provider)}, ${fmtS(x.rep.date)}</div></div>`; }).join('') : empty('No lab results yet', 'Upload a report to see your values against normal ranges.', '', 'drop')}</section>`;
  const types = REPORT_CATS, cols = types.map(catColor);
  const dn = types.map((t, i) => ({ l: t, v: reps.filter(r => r.type === t).length, c: cols[i] }));
  const recCard = `<section class="card"><div class="ch"><h2 class="grow">My records</h2><button class="btn ghost sm" data-act="upload">${icon('upload', 'sm')} Upload</button></div>
    <div class="donut-row">${donut(dn, 128, reps.length)}<div class="dleg">${dn.map(d => `<div><i style="background:${d.c}"></i>${d.l}<b>${d.v}</b></div>`).join('')}</div></div>
    <div class="divider"></div><div class="list">${reps.slice(0, 3).map(r => `<button class="li-btn" data-act="open-report" data-id="${r.id}">${repThumb(r)}<span class="grow"><span class="t">${esc(r.title)}</span><br><span class="sub">${esc(r.provider)} · ${fmtS(r.date)}</span></span>${r.source === 'hospital' && !DB.reads[r.id] ? badge('info', 'New') : ''}</button>`).join('')}</div></section>`;
  const accCard = `<section class="card"><div class="ch"><h2 class="grow">Who can see my data</h2><button class="btn ghost sm" data-act="goto" data-page="access">Manage ${icon('chevR', 'sm')}</button></div>
    ${grants.length ? grants.map(g => `<div class="li"><span class="avatar">${portrait(DOCTORS[g.doctorId].name)}</span><div class="grow"><div class="t">${esc(DOCTORS[g.doctorId].name)}</div><div class="sub">${esc(HOSPITALS[g.hospitalId].name)} · ${plural(g.reportIds.length, 'report')}</div></div><button class="btn danger sm" data-act="revoke" data-id="${g.id}">Revoke</button></div>`).join('') : `<div class="alert a-good">${icon('shield')}<div class="ink"><strong>Everything is private.</strong> Nobody can see your records until you share them.</div></div>`}
    <div class="alert a-info" style="margin-top:12px">${icon('lock')}<div class="ink" style="font-size:13px">You decide what each doctor sees. Revoking takes effect instantly.</div></div></section>`;
  out += `<div class="grid g3" style="margin-bottom:18px">${labCard}${recCard}${accCard}</div>`;

  /* case, reminders, care team, conversations, activity */
  const careIds = [...new Set([...myAppts().map(a => a.doctorId), ...cases.map(c => c.doctorId)])];
  out += `<div class="grid g-main"><div class="stack">
    <section class="card"><div class="ch"><h2 class="grow">Your latest case</h2>${lastCase ? statusBadge(lastCase.status) : ''}</div>${lastCase ? `<p class="muted" style="margin-bottom:12px">${esc(lastCase.concern || 'Shared records')} · ${esc(HOSPITALS[lastCase.hospitalId].name)}, ${esc(DOCTORS[lastCase.doctorId].name)}${lastCase.token ? ' · token <span class="mono">' + esc(lastCase.token) + '</span>' : ''}</p>${stepper(lastCase.status)}${lastCase.status === 'ready_for_doctor' ? `<div class="alert a-good" style="margin-top:12px">${icon('check')}<div class="ink">Vitals recorded and the clinical brief is ready. The doctor will see you shortly.</div></div>` : lastCase.status === 'revoked' ? `<div class="alert a-crit" style="margin-top:12px">${icon('lock')}<div class="ink">You revoked this share, so the hospital can no longer open your records.</div></div>` : ''}` : empty('No shared cases yet', 'Share records with a clinic and follow progress here.', `<button class="btn primary" data-act="share-new">${icon('share', 'sm')} Share records</button>`, 'share')}</section>
    <section class="card"><div class="ch"><h2 class="grow">Conversation history</h2><button class="btn ghost sm" data-act="goto" data-page="conversations">Open ${icon('chevR', 'sm')}</button></div><div class="list">${myConvs().slice(0, 3).map(c => `<button class="li-btn" data-act="open-conv" data-id="${c.id}"><span class="assure"><span class="ic">${icon(c.mode === 'voice' ? 'mic' : 'chat')}</span></span><span class="grow"><span class="t">${esc(c.title)}</span><br><span class="sub">${ago(c.startedAt)} · ${c.mode === 'voice' ? 'Voice' : 'Text'}</span></span>${icon('chevR', 'sm')}</button>`).join('') || '<p class="muted">No conversations yet.</p>'}</div></section>
  </div><div class="stack">
    <section class="card"><div class="ch"><h2 class="grow">Reminders</h2>${rem.length ? badge('info', rem.length + ' new', 'bell') : ''}</div>${rem.length ? `<div class="list">${rem.slice(0, 4).map(x => `<button class="li-btn" data-act="${x.act}" data-page="${x.page || ''}" data-id="${x.id || ''}"><span class="assure"><span class="ic">${icon(x.ic)}</span></span><span class="grow"><span class="t">${esc(x.t)}</span><br><span class="sub">${esc(x.s)}</span></span></button>`).join('')}</div>` : `<p class="muted">You are all caught up.</p>`}</section>
    <section class="card"><h2 style="margin-bottom:8px">My care team</h2><div class="list">${careIds.map(id => { const d = DOCTORS[id]; return `<div class="li"><span class="avatar lg">${portrait(d.name)}</span><div class="grow"><div class="t">${esc(d.name)}</div><div class="sub">${esc(d.spec)} · ${esc(HOSPITALS[d.hospitalId].name)}</div></div><button class="btn sm" data-act="apt-new" data-doc="${id}">Book</button></div>`; }).join('') || '<p class="muted">Your doctors appear here after you book or share.</p>'}</div></section>
    <section class="card"><div class="ch"><h2 class="grow">Recent activity</h2></div><ul class="tl">${myAudit().slice(0, 4).map(a => `<li><div>${esc(a.detail)}</div><div class="when">${esc(a.who)} · ${ago(a.at)}</div></li>`).join('') || '<li class="muted">Nothing yet.</li>'}</ul></section>
  </div></div>`;
  return out;
};
ACT['lab-pick'] = el => { V.labSel = el.dataset.v; paint(false); };

/* ===================== APPOINTMENTS ===================== */
function apptRow(a, full) {
  const d = DOCTORS[a.doctorId], dt = new Date(a.at);
  return `<div class="appt ${full ? 'big' : ''}"><div class="when"><span>${MON[dt.getMonth()]}</span><b>${dt.getDate()}</b></div><div class="grow"><div class="row" style="gap:8px"><strong>${esc(a.reason)}</strong>${apptBadge(a)}</div>
  <div class="muted" style="font-size:13px;margin-top:2px">${icon('clock', 'sm')} ${dayLabel(a.at)}, ${fmtT(a.at)} · ${icon(typeIc(a.type), 'sm')} ${esc(a.type)}</div>
  <div class="row nw" style="margin-top:8px;gap:8px">${avatar(d.name, 'sm')}<span style="font-size:13px"><strong>${esc(d.name)}</strong> <span class="faint">· ${esc(HOSPITALS[a.hospitalId].name)}</span></span></div>
  ${full && ['confirmed', 'requested'].includes(a.status) && a.at > Date.now() ? `<div class="row" style="margin-top:12px">${a.caseId ? badge('good', 'Records shared', 'check') : `<button class="btn sm" data-act="share-new" data-doc="${a.doctorId}">${icon('share', 'sm')} Share records</button>`}<button class="btn sm" data-act="apt-edit" data-id="${a.id}">${icon('calendar', 'sm')} Reschedule</button><button class="btn danger sm" data-act="apt-cancel" data-id="${a.id}">Cancel</button></div>` : ''}</div></div>`;
}
V.apt = { tab: 'upcoming', month: midnight(Date.now()), sel: null };
VIEW['patient/appointments'] = () => {
  const up = upcoming(), past = pastAppts(), canc = myAppts().filter(a => a.status === 'cancelled').sort((a, b) => b.at - a.at), nx = up[0], t = V.apt.tab;
  const shown = t === 'upcoming' ? up : t === 'past' ? past : canc, selDay = V.apt.sel;
  const list_ = (selDay ? myAppts().filter(a => a.status !== 'cancelled' && sameDay(a.at, selDay)).sort((a, b) => a.at - b.at) : shown);
  const m = new Date(V.apt.month), first = new Date(m.getFullYear(), m.getMonth(), 1), start = first.getTime() - first.getDay() * D, days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start + i * D); d.setHours(12); return d.getTime(); });
  const cal = `<section class="card"><div class="ch"><h2 class="grow">${MONF[m.getMonth()]} ${m.getFullYear()}</h2><button class="btn ghost sm" data-act="cal-nav" data-v="-1" aria-label="Previous month">${icon('chevL', 'sm')}</button><button class="btn ghost sm" data-act="cal-nav" data-v="1" aria-label="Next month">${icon('chevR', 'sm')}</button></div>
    <div class="cal">${DAYN.map(d => `<span class="h">${d[0]}</span>`).join('')}${days.map(d => { const dd = new Date(d), mine = myAppts().some(a => a.status !== 'cancelled' && sameDay(a.at, d)); return `<button class="${dd.getMonth() !== m.getMonth() ? 'mute' : ''} ${sameDay(d, Date.now()) ? 'today' : ''} ${selDay && sameDay(d, selDay) ? 'sel' : ''}" data-act="cal-pick" data-v="${midnight(d)}" aria-label="${dd.getDate()} ${MONF[dd.getMonth()]}${mine ? ', has appointment' : ''}">${dd.getDate()}${mine ? '<i></i>' : ''}</button>`; }).join('')}</div>
    ${selDay ? `<div class="row between" style="margin-top:10px"><span class="muted" style="font-size:13px">Showing ${fmtD(selDay)}</span><button class="btn ghost sm" data-act="cal-pick" data-v="">Clear</button></div>` : ''}</section>`;
  return pageHead('Appointments', 'Book, move or cancel visits, and send your records ahead of time.', `<button class="btn primary" data-act="apt-new">${icon('plus', 'sm')} Book appointment</button>`)
    + (nx ? `<section class="hero" style="grid-template-columns:minmax(0,1fr) auto">${heroArt()}<div><div class="eyebrow">Next appointment</div><h1 style="font-size:28px">${countdown(nx.at)}</h1><p>${esc(nx.reason)} with ${esc(DOCTORS[nx.doctorId].name)} · ${esc(HOSPITALS[nx.hospitalId].name)} · ${esc(nx.type)}</p><div class="acts">${nx.caseId ? `<span class="badge" style="background:rgba(255,255,255,.22);color:#fff">${icon('check', 'sm')} Records shared</span>` : `<button class="btn white" data-act="share-new" data-doc="${nx.doctorId}">${icon('share', 'sm')} Share records with ${esc(DOCTORS[nx.doctorId].name.split(' ').slice(0, 2).join(' '))}</button>`}<button class="btn glass" data-act="apt-edit" data-id="${nx.id}">Reschedule</button></div></div><span class="avatar xl" style="box-shadow:0 0 0 4px rgba(255,255,255,.35)">${portrait(DOCTORS[nx.doctorId].name)}</span></section>` : '')
    + `<div class="grid g-main"><div><div class="tabs" role="tablist" aria-label="Appointment lists">${[['upcoming', 'Upcoming', up.length], ['past', 'Past', past.length], ['cancelled', 'Cancelled', canc.length]].map(([k, l, n]) => `<button role="tab" aria-selected="${t === k && !selDay}" data-act="apt-tab" data-v="${k}">${l} <span class="faint">${n}</span></button>`).join('')}</div>
    <div class="stack" style="gap:12px">${list_.length ? list_.map(a => apptRow(a, true)).join('') : empty(selDay ? 'Nothing on this day' : t === 'upcoming' ? 'No upcoming appointments' : 'Nothing here', selDay ? 'Pick another date or book a visit.' : 'When you book a visit it appears here.', `<button class="btn primary" data-act="apt-new">${icon('calendar', 'sm')} Book appointment</button>`, 'calendar')}</div></div>
    <div class="stack">${cal}<section class="card"><h2 style="margin-bottom:10px">Before your visit</h2>${[['share', 'Share your records', 'Send reports and your ZeptAI summary so the doctor is prepared.'], ['clipboard', 'Arrive 10 minutes early', 'Reception checks you in and records your vitals.'], ['pill', 'Bring your medicines', 'Or have the list on your Overview ready.']].map(([i, a, b]) => `<div class="assure" style="margin-bottom:12px"><span class="ic">${icon(i === 'clipboard' ? 'clip' : i)}</span><div><strong>${a}</strong><div class="muted" style="font-size:13px">${b}</div></div></div>`).join('')}</section></div></div>`;
};
ACT['apt-tab'] = el => { V.apt.tab = el.dataset.v; V.apt.sel = null; paint(false); };
ACT['cal-nav'] = el => { const d = new Date(V.apt.month); d.setMonth(d.getMonth() + +el.dataset.v); V.apt.month = d.getTime(); paint(false); };
ACT['cal-pick'] = el => { V.apt.sel = el.dataset.v ? +el.dataset.v : null; paint(false); };

/* booking modal */
const SLOTS = Array.from({ length: 18 }, (_, i) => 9 * 60 + i * 30);
function slotTaken(did, at, ignore) { return list('appointments').some(a => a.id !== ignore && a.status !== 'cancelled' && a.at === at && (a.doctorId === did || a.patientId === ME.patient)); }
ACT['apt-new'] = el => { V.bk = { id: null, hosp: el.dataset.doc ? DOCTORS[el.dataset.doc].hospitalId : 'All', doc: el.dataset.doc || 'd1', day: null, slot: null, type: 'In-person', reason: '', err: {}, done: false }; renderBook(true); };
ACT['apt-edit'] = el => { const a = DB.appointments[el.dataset.id]; V.bk = { id: a.id, hosp: DOCTORS[a.doctorId].hospitalId, doc: a.doctorId, day: midnight(a.at), slot: null, type: a.type, reason: a.reason, err: {}, done: false }; renderBook(true); };
function renderBook(open) {
  const b = V.bk, today = midnight(Date.now()), days = []; for (let i = 0; days.length < 10; i++) { const d = today + i * D; if (new Date(d).getDay() !== 0) days.push(d); }
  if (b.day == null) b.day = days.find(d => SLOTS.some(mn => { const at = d + mn * 6e4; return at > Date.now() + 30 * 6e4 && !slotTaken(b.doc, at, b.id); })) || days[0];
  let body, foot;
  if (b.done) {
    const d = DOCTORS[b.doc], a = DB.appointments[b.done];
    body = `<div class="alert ${a.status === 'confirmed' ? 'a-good' : 'a-info'}" id="bkState" role="status">${icon(a.status === 'confirmed' ? 'check' : 'clock')}<div class="ink"><strong>${a.status === 'confirmed' ? 'Appointment confirmed' : 'Request sent'}.</strong> ${esc(d.name)}, ${fmtD(a.at)} at ${fmtT(a.at)}. ${a.status === 'confirmed' ? '' : 'The clinic will confirm shortly.'}</div></div>${apptRow(a)}<div class="alert a-ai">${icon('sparkle')}<div class="ink">Tip: share your reports now so ${esc(d.name.split(' ')[1])} can review them before you arrive. You choose what is shared and can revoke it at any time.</div></div>`;
    foot = `<button class="btn" data-act="close">Done</button><button class="btn primary" data-act="apt-share" data-doc="${b.doc}">${icon('share', 'sm')} Share records now</button>`;
  } else {
    const er = b.err;
    body = `<fieldset class="tlist" style="border:0;padding:0;margin:0"><legend class="lbl" style="margin-bottom:6px">Choose a doctor</legend><div style="margin-bottom:8px">${fieldHtml({ id: 'bkHosp', label: 'Hospital', opts: ['All hospitals', ...Object.values(HOSPITALS).map(h => h.name)], value: b.hosp === 'All' ? 'All hospitals' : HOSPITALS[b.hosp].name, attrs: 'data-change="bkHosp"' })}</div><div class="tlist" style="max-height:210px;overflow:auto">${Object.values(DOCTORS).filter(d => b.hosp === 'All' || d.hospitalId === b.hosp).map(d => `<label class="opt"><input type="radio" name="bkDoc" value="${d.id}" data-change="bkDoc" ${b.doc === d.id ? 'checked' : ''}><span class="avatar">${portrait(d.name)}</span><span class="grow"><strong>${esc(d.name)}</strong> <span class="muted">· ${esc(d.spec)}</span><br><span class="faint" style="font-size:12px">${icon('mapPin', 'sm')} ${esc(HOSPITALS[d.hospitalId].name)}</span></span></label>`).join('')}</div></fieldset>
    <div><div class="lbl" style="margin-bottom:6px">Pick a day</div><div class="dayrow" role="group" aria-label="Day">${days.map(d => `<button type="button" class="dchip" data-act="bk-day" data-v="${d}" aria-pressed="${b.day === d}">${DAYN[new Date(d).getDay()]}<b>${new Date(d).getDate()}</b>${MON[new Date(d).getMonth()]}</button>`).join('')}</div></div>
    <div><div class="lbl" style="margin-bottom:6px">Pick a time</div><div class="slots" role="group" aria-label="Time slots">${SLOTS.map(mn => { const at = b.day + mn * 6e4, off = at < Date.now() + 30 * 6e4 || slotTaken(b.doc, at, b.id); return `<button type="button" class="slot" data-act="bk-slot" data-v="${at}" aria-pressed="${b.slot === at}" ${off ? 'disabled' : ''} ${off ? 'aria-label="' + fmtT(at) + ' unavailable"' : ''}>${fmtT(at)}</button>`; }).join('')}</div>${er.slot ? `<div class="err" style="color:var(--crit);font-size:12px;margin-top:6px" role="alert">${icon('alert', 'sm')} ${esc(er.slot)}</div>` : '<div class="hint faint" style="font-size:12px;margin-top:6px">Greyed-out times are already booked.</div>'}</div>
    <div><div class="lbl" style="margin-bottom:6px">Visit type</div><div class="seg" role="group" aria-label="Visit type">${[['In-person', 'building'], ['Video', 'video'], ['Follow-up', 'refresh']].map(([t, i]) => `<button type="button" data-act="bk-type" data-v="${t}" aria-pressed="${b.type === t}">${icon(i, 'sm')} ${t}</button>`).join('')}</div></div>
    ${fieldHtml({ id: 'bkReason', label: 'Reason for visit', area: true, req: true, value: b.reason, error: er.reason, hint: 'A short note helps the doctor prepare.', attrs: 'data-input="bkReason" maxlength="160" placeholder="For example, follow-up on my blood count"' })}<div id="bkFail"></div>`;
    foot = `<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="bk-go" id="bkGo">${icon('check', 'sm')} ${b.id ? 'Save new time' : 'Request appointment'}</button>`;
  }
  const html = dlg(b.done ? 'All set' : b.id ? 'Reschedule appointment' : 'Book an appointment', body, foot, b.done ? '' : 'Pick a doctor, a day and a time.');
  if (open) openOverlay(html, { cls: 'wide' }); else { const st = $('#overlay .body') ? $('#overlay .body').scrollTop : 0; $('#overlay .dlg').innerHTML = html; if ($('#overlay .body')) $('#overlay .body').scrollTop = st; }
}
CHG.bkHosp = el => { const h = Object.values(HOSPITALS).find(x => x.name === el.value); V.bk.hosp = h ? h.id : 'All'; const first = Object.values(DOCTORS).find(d => !h || d.hospitalId === h.id); if (first && (!h || DOCTORS[V.bk.doc].hospitalId !== h.id)) V.bk.doc = first.id; V.bk.slot = null; renderBook(); };
CHG.bkDoc = el => { V.bk.doc = el.value; V.bk.slot = null; renderBook(); const r = $('#overlay input[name=bkDoc]:checked'); if (r) r.focus(); };
INP.bkReason = el => { V.bk.reason = el.value; };
ACT['bk-day'] = el => { V.bk.day = +el.dataset.v; V.bk.slot = null; renderBook(); const b = $('#overlay .dchip[aria-pressed=true]'); if (b) b.focus(); };
ACT['bk-slot'] = el => { V.bk.slot = +el.dataset.v; V.bk.err.slot = ''; renderBook(); const b = $('#overlay .slot[aria-pressed=true]'); if (b) b.focus(); };
ACT['bk-type'] = el => { V.bk.type = el.dataset.v; renderBook(); const b = $('#overlay [data-act=bk-type][aria-pressed=true]'); if (b) b.focus(); };
ACT['apt-share'] = el => { const doc = el.dataset.doc; closeOverlay(true); ACT['share-new']({ dataset: { doc } }); };
ACT['bk-go'] = async el => {
  const b = V.bk; b.err = {};
  if (!b.slot) b.err.slot = 'Choose a time. Pick an available day and then one of the open times.';
  if ((b.reason || '').trim().length < 5) b.err.reason = 'Tell the doctor why you are coming, in at least a few words.';
  if (b.err.slot || b.err.reason) { renderBook(); const f = $('#overlay [aria-invalid=true]') || $('#overlay .err'); if (f) f.scrollIntoView({ block: 'center' }); return; }
  await busy(el, async () => {
    try {
      let id = b.id;
      await api(() => {
        if (slotTaken(b.doc, b.slot, b.id)) throw new Error('That time was just taken. Choose another slot.');
        const d = DOCTORS[b.doc];
        if (id) { const a = DB.appointments[id]; Object.assign(a, { doctorId: b.doc, hospitalId: d.hospitalId, at: b.slot, type: b.type, reason: b.reason.trim(), status: 'requested' }); }
        else { id = uid('ap'); DB.appointments[id] = { id, patientId: ME.patient, doctorId: b.doc, hospitalId: d.hospitalId, at: b.slot, type: b.type, reason: b.reason.trim(), status: 'requested', caseId: null }; }
        logAudit(meP().name, 'patient', b.id ? 'rescheduled' : 'booked', `${b.id ? 'Rescheduled' : 'Requested'} appointment with ${d.name} on ${fmtDT(b.slot)}`, ME.patient);
      }, 800);
      b.done = id; renderBook(); renderChrome(); if (S.role === 'patient' && ['overview', 'appointments'].includes(S.page)) paint(false);
      if (S.autoConf) setTimeout(() => { const a = DB.appointments[id]; if (a && a.status === 'requested') { a.status = 'confirmed'; toast(`Appointment confirmed with ${DOCTORS[a.doctorId].name}, ${fmtS(a.at)} at ${fmtT(a.at)}`); if (V.bk && V.bk.done === id && V.overlayOpen) renderBook(); if (S.user && S.role === 'patient') { renderChrome(); if (!V.overlayOpen) paint(false); } } }, 2200);
    } catch (err) { $('#bkFail').innerHTML = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>Could not book</strong><br>${esc(err.message)}</div></div>`; }
  });
};
ACT['apt-cancel'] = el => {
  const a = DB.appointments[el.dataset.id];
  confirmDlg({ title: 'Cancel this appointment?', danger: true, ok: 'Cancel appointment', body: `Your ${esc(a.type.toLowerCase())} visit with ${esc(DOCTORS[a.doctorId].name)} on ${fmtD(a.at)} at ${fmtT(a.at)} will be cancelled and the time freed for others.${a.caseId ? ' Records you shared stay shared until you revoke them.' : ''}`,
    onOk: async () => { await api(() => { a.status = 'cancelled'; logAudit(meP().name, 'patient', 'cancelled', `Cancelled appointment with ${DOCTORS[a.doctorId].name} on ${fmtDT(a.at)}`, ME.patient); }, 500); toast('Appointment cancelled'); renderChrome(); paint(false); } });
};

/* ===================== SHARE WITH CLINIC ===================== */
VIEW['patient/share'] = () => {
  const cases = myCases(), grants = myGrants().filter(g => g.status === 'active'), docs = Object.values(DOCTORS);
  const clinicCard = h => { const ds = docs.filter(d => d.hospitalId === h.id), shared = grants.filter(g => g.hospitalId === h.id); if (!ds.length) return '';
    return `<article class="card clinic"><div class="banner">${hospitalArt(h.id)}</div><div class="who"><span class="avatar xl" style="border-radius:20px">${portrait(ds[0].name)}</span><div style="padding-bottom:6px"><strong style="font-size:16px">${esc(h.name)}</strong><div class="faint" style="font-size:12px">${icon('mapPin', 'sm')} ${h.id === 'h1' ? 'Hospital' : 'Clinic'} · ${plural(ds.length, 'doctor')}</div></div></div>
    <div class="info">${ds.map(d => `<div class="li"><span class="avatar">${portrait(d.name)}</span><div class="grow"><div class="t">${esc(d.name)}</div><div class="sub">${esc(d.spec)}${shared.some(g => g.doctorId === d.id) ? ' · ' + 'can see your records' : ''}</div></div><button class="btn sm primary" data-act="share-new" data-doc="${d.id}">${icon('share', 'sm')} Share</button></div>`).join('')}</div></article>`; };
  return pageHead('Share with clinic', 'Choose a doctor, pick exactly which records they can see, and follow your case from check-in to review.', `<button class="btn primary" data-act="share-new">${icon('share', 'sm')} New share</button>`)
    + `<div class="grid g3" style="margin-bottom:18px">${Object.values(HOSPITALS).map(clinicCard).join('')}
    <article class="card tint"><h2 style="margin-bottom:12px">How sharing works</h2>${[['lock', 'You stay in control', 'Only the reports and conversations you tick are shared. Nothing else is visible.'], ['clock', 'Choose how long', 'Access can last 7 days, 30 days or until you revoke.'], ['key', 'Revoke any time', 'Go to Access & revocation. The hospital loses access immediately.'], ['eye', 'Every view is logged', 'You can see when a doctor opened your records.']].map(([i, a, b]) => `<div class="assure" style="margin-bottom:14px"><span class="ic">${icon(i)}</span><div><strong>${a}</strong><div class="muted" style="font-size:13px">${b}</div></div></div>`).join('')}</article></div>`
    + `<section><h2 style="margin-bottom:10px">My shared cases</h2>${cases.length ? `<div class="stack">${cases.map(c => { const d = DOCTORS[c.doctorId]; return `<article class="card"><div class="ch" style="margin-bottom:6px"><span class="avatar">${portrait(d.name)}</span><div class="grow"><strong>${esc(d.name)}</strong> <span class="muted">· ${esc(HOSPITALS[c.hospitalId].name)}</span><div class="faint" style="font-size:12px">${esc(c.concern || 'Shared records')} · shared ${ago(c.sharedAt)}${c.token ? ' · token ' + esc(c.token) : ''}</div></div>${statusBadge(c.status)}</div>${stepper(c.status)}<div class="chips" style="margin-top:12px">${c.reportIds.map(i => DB.reports[i]).filter(Boolean).map(r => `<button class="chip" data-act="open-report" data-id="${r.id}">${icon('file', 'sm')} ${esc(r.title)}</button>`).join('')}${c.conversationIds.map(i => DB.conversations[i]).filter(Boolean).map(x => `<span class="chip">${icon('chat', 'sm')} ${esc(x.title)}</span>`).join('')}</div></article>`; }).join('')}</div>` : empty('Nothing shared yet', 'Share your records before a visit and your doctor will be ready for you.', `<button class="btn primary" data-act="share-new">${icon('share', 'sm')} Share records</button>`, 'share')}</section>`;
};

/* ===================== ACCESS & REVOCATION ===================== */
V.acc = { f: 'All' };
VIEW['patient/access'] = () => {
  const gs = myGrants().sort((a, b) => b.grantedAt - a.grantedAt), act = gs.filter(g => g.status === 'active'), past = gs.filter(g => g.status !== 'active'), log0 = myAudit();
  const f = V.acc.f, log = f === 'All' ? log0 : log0.filter(a => a.action === f.toLowerCase());
  const views = log0.filter(a => a.action === 'viewed').length, reps = new Set(act.flatMap(g => g.reportIds)).size;
  const col = a => a.action === 'granted' ? 'good' : a.action === 'revoked' ? 'crit' : a.action === 'viewed' ? 'info' : 'neu';
  return pageHead('Access & revocation', 'See exactly who can view your records. Revoking takes effect immediately.', act.length > 1 ? `<button class="btn danger" data-act="revoke-all">${icon('lock', 'sm')} Revoke all access</button>` : '')
    + `<div class="grid g4" style="margin-bottom:18px">${kpi('Active shares', act.length, act.length ? 'doctors can see data' : 'all private', 'key')}${kpi('Reports visible', reps, 'across active shares', 'file')}${kpi('Doctor views', views, 'logged in total', 'eye')}${kpi('Revoked', past.filter(g => g.status === 'revoked').length, 'shares ended by you', 'lock')}</div>`
    + `<div class="grid g-main"><div class="stack"><section><h2 style="margin-bottom:10px">Who has access now</h2>${act.length ? `<div class="stack">${act.map(g => accessCard(g)).join('')}</div>` : `<div class="alert a-good">${icon('shield')}<div class="ink"><strong>Your records are private.</strong> Nobody can see them until you share.</div></div>`}</section>
    <section><h2 style="margin-bottom:10px">Past access</h2>${past.length ? `<div class="stack">${past.map(g => accessCard(g, true)).join('')}</div>` : '<p class="muted">No past shares.</p>'}</section></div>
    <section class="card" style="align-self:start"><h2 style="margin-bottom:6px">Access history</h2><p class="faint" style="font-size:12px;margin-bottom:10px">Every grant, revoke and doctor view, with the time it happened.</p>
    <div class="chips" role="group" aria-label="Filter history" style="margin-bottom:12px">${['All', 'Granted', 'Revoked', 'Viewed'].map(x => `<button class="chip" data-act="acc-f" data-v="${x}" aria-pressed="${f === x}">${x}</button>`).join('')}</div>
    <ul class="tl">${log.slice(0, 12).map(a => `<li><div>${badge(col(a), a.action[0].toUpperCase() + a.action.slice(1))} <span style="margin-left:4px">${esc(a.detail)}</span></div><div class="when">${esc(a.who)} · ${ago(a.at)}</div></li>`).join('') || '<li class="muted">No events match.</li>'}</ul></section></div>`;
};
ACT['acc-f'] = el => { V.acc.f = el.dataset.v; paint(false); };
ACT['revoke-all'] = () => {
  const act = myGrants().filter(g => g.status === 'active');
  confirmDlg({ title: 'Revoke all access?', danger: true, ok: 'Revoke everything', body: `${plural(act.length, 'doctor')} will immediately lose access to all your shared records. Vitals and notes a hospital already recorded stay in their own medical record.`,
    onOk: async () => { await api(() => { act.forEach(g => { g.status = 'revoked'; g.revokedAt = Date.now(); const c = DB.cases[g.caseId]; if (c && c.status === 'shared') c.status = 'revoked'; if (c) c.revokedAt = g.revokedAt; logAudit(meP().name, 'patient', 'revoked', `Revoked access for ${DOCTORS[g.doctorId].name}, ${HOSPITALS[g.hospitalId].name}`, ME.patient); }); }, 700); toast('All access revoked'); renderChrome(); paint(false); } });
};
ACT_ROLE['revoke-all'] = 'patient';
['apt-new', 'apt-edit', 'bk-go', 'apt-cancel', 'med-tick'].forEach(k => ACT_ROLE[k] = 'patient');

/* ===== shared by reception + doctor overviews ===== */
function scheduleCard(title, appts) {
  const now = Date.now(), rows = appts.sort((a, b) => a.at - b.at);
  return `<section class="card" style="margin-bottom:18px"><div class="ch"><h2 class="grow">${title}</h2>${badge('info', plural(rows.length, 'appointment'), 'calendar')}</div>${rows.length ? `<div class="list">${rows.map(a => {
    const p = DB.patients[a.patientId], d = DOCTORS[a.doctorId], c = list('cases').find(x => x.patientId === a.patientId && x.hospitalId === a.hospitalId && x.doctorId === a.doctorId && x.status !== 'revoked' && !accessRevoked(x));
    return `<div class="li"><span class="num" style="width:68px;font-weight:650">${fmtT(a.at)}</span><span class="avatar">${portrait(p.name)}</span><div class="grow"><div class="t">${esc(p.name)} <span class="faint" style="font-weight:400">· ${p.age} ${p.sex[0]}</span></div><div class="sub">${esc(a.reason)} · ${esc(d.name)}</div></div>${badge('neu', a.type, typeIc(a.type))}${c ? badge('good', 'Records shared', 'check') : badge('warn', 'No records shared', 'alert')}${a.at < now - 30 * 6e4 ? '' : a.at < now + 30 * 6e4 ? badge('info', 'Now', 'clock') : ''}</div>`; }).join('')}</div>` : '<p class="muted">Nothing scheduled today.</p>'}</section>`;
}


/* ===================== FIND CARE: search hospitals + message them ===================== */
V.fc = { q: '', spec: 'All', city: 'All', tab: 'hospitals' };
function nextSlot(did) { for (let i = 0; i < 10; i++) { const day = midnight(Date.now()) + i * D; if (new Date(day).getDay() === 0) continue; for (const mn of SLOTS) { const at = day + mn * 6e4; if (at > Date.now() + 30 * 6e4 && !slotTaken(did, at)) return at; } } return null; }
const isOpenNow = h => { const [a, b] = h.hours.split('–').map(x => x.trim()), p = t => { const m = t.match(/(\d+):(\d+)\s*(am|pm)/i); return (+m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + +m[2]; }, n = new Date(), mins = n.getHours() * 60 + n.getMinutes(); return n.getDay() !== 0 && mins >= p(a) && mins <= p(b); };
function fcResults() {
  const f = V.fc, q = f.q.trim().toLowerCase();
  const hs = Object.values(HOSPITALS).filter(h => (f.city === 'All' || h.city === f.city) && (f.spec === 'All' || docsOf(h.id).some(d => d.spec === f.spec) || h.tags.includes(f.spec)) && (!q || (h.name + ' ' + h.city + ' ' + h.area + ' ' + h.tags.join(' ') + ' ' + docsOf(h.id).map(d => d.name + ' ' + d.spec).join(' ')).toLowerCase().includes(q)));
  const ds = Object.values(DOCTORS).filter(d => { const h = HOSPITALS[d.hospitalId]; return (f.city === 'All' || h.city === f.city) && (f.spec === 'All' || d.spec === f.spec) && (!q || (d.name + ' ' + d.spec + ' ' + h.name + ' ' + h.city).toLowerCase().includes(q)); });
  if (f.tab === 'hospitals') return hs.length ? `<div class="grid g3">${hs.map(h => { const ds_ = docsOf(h.id), first = ds_[0]; return `<article class="card hcard"><div class="banner">${hospitalArt(h.id)}</div><div class="inner"><div class="row between" style="align-items:flex-start"><h3>${hl(h.name, f.q)}</h3>${isOpenNow(h) ? '<span class="open-dot"><i></i>Open now</span>' : badge('neu', 'Closed now')}</div>
      <div class="muted" style="font-size:13px">${icon('mapPin', 'sm')} ${hl(h.area + ', ' + h.city, f.q)}<br>${icon('clock', 'sm')} ${esc(h.hours)} · ${icon('phone', 'sm')} ${esc(h.phone)}</div>
      <div class="chips">${h.tags.map(t => `<span class="tag">${hl(t, f.q)}</span>`).join('')}</div>
      <div class="row nw" style="gap:0">${ds_.slice(0, 4).map(d => `<span class="avatar sm" style="margin-right:-8px" data-tip="${esc(d.name + ' · ' + d.spec)}">${portrait(d.name)}</span>`).join('')}<span class="faint" style="margin-left:18px;font-size:12px">${plural(ds_.length, 'doctor')}</span></div>
      <div class="row" style="margin-top:auto;padding-top:6px">${first ? `<button class="btn primary sm" data-act="apt-new" data-doc="${first.id}">${icon('calendar', 'sm')} Book</button>` : badge('neu', 'Doctors joining soon', 'clock')}<button class="btn sm" data-act="hc-msg" data-h="${h.id}">${icon('mail', 'sm')} Message</button>${first ? `<button class="btn sm" data-act="share-new" data-doc="${first.id}">${icon('share', 'sm')} Share</button>` : ''}</div></div></article>`; }).join('')}</div>` : empty('No hospitals match', 'Try a different name, city or speciality, or clear the filters.', '<button class="btn" data-act="fc-clear">Clear filters</button>', 'search');
  return ds.length ? `<div class="grid g3">${ds.map(d => { const h = HOSPITALS[d.hospitalId], ns = nextSlot(d.id); return `<article class="card"><div class="row nw">${avatar(d.name, 'lg')}<div style="min-width:0"><strong style="font-size:16px">${hl(d.name, f.q)}</strong><div class="muted" style="font-size:13px">${hl(d.spec, f.q)}</div><div class="faint" style="font-size:12px">${icon('building', 'sm')} ${hl(h.name, f.q)}</div></div></div>
    <div class="alert a-info" style="margin:12px 0">${icon('clock')}<div class="ink" style="font-size:13px">${ns ? `Next available <strong>${dayLabel(ns)}, ${fmtT(ns)}</strong>` : 'No slots in the next 10 days'}</div></div>
    <div class="row"><button class="btn primary sm" data-act="apt-new" data-doc="${d.id}">${icon('calendar', 'sm')} Book</button><button class="btn sm" data-act="hc-msg" data-h="${h.id}" data-d="${d.id}">${icon('mail', 'sm')} Message</button><button class="btn sm" data-act="share-new" data-doc="${d.id}">${icon('share', 'sm')} Share</button></div></article>`; }).join('')}</div>` : empty('No doctors match', 'Try another speciality or city.', '<button class="btn" data-act="fc-clear">Clear filters</button>', 'stetho');
}
function inquiryThread(i) {
  const h = HOSPITALS[i.hospitalId], d = i.doctorId && DOCTORS[i.doctorId];
  return `<article class="card"><div class="ch"><span class="ic-tile">${icon('mail')}</span><div class="grow"><strong>${esc(i.topic)}</strong> <span class="muted">· ${esc(h.name)}${d ? ' · ' + esc(d.name) : ''}</span><div class="faint" style="font-size:12px">${ago(i.at)}</div></div>${i.status === 'answered' ? badge('good', 'Answered', 'check') : badge('warn', 'Waiting for reply', 'clock')}</div>
  <div class="thread"><div class="msg me">${esc(i.message)}</div>${i.replies.map(r => `<div class="msg ${r.role === 'patient' ? 'me' : 'staff'}"><div class="who">${r.role === 'patient' ? 'You' : esc(r.by) + ' · ' + esc(h.name)}</div>${esc(r.text)}</div>`).join('')}</div>
  <div class="row" style="margin-top:12px"><button class="btn sm" data-act="inq-more" data-id="${i.id}">${icon('send', 'sm')} Add a message</button></div></article>`;
}
VIEW['patient/find'] = () => {
  const f = V.fc, cities = [...new Set(Object.values(HOSPITALS).map(h => h.city))], specs = [...new Set(Object.values(DOCTORS).map(d => d.spec))].sort(), mine = list('inquiries').filter(i => i.patientId === ME.patient).sort((a, b) => b.at - a.at);
  return pageHead('Find care', 'Search any hospital on ZeptAI by name, city, doctor or speciality. Message the front desk, book a visit or share your records.')
    + `<div class="searchbig" style="margin-bottom:14px"><label class="sr" for="fcQ">Search hospitals and doctors</label>${icon('search')}<input id="fcQ" class="input" type="search" autocomplete="off" placeholder="Try “cardiology”, “Bengaluru” or a doctor’s name" value="${esc(f.q)}" data-input="fcQ"></div>
    <div class="row between" style="margin-bottom:6px"><div class="seg" role="group" aria-label="Search for">${[['hospitals', 'Hospitals', 'building'], ['doctors', 'Doctors', 'stetho']].map(([k, l, i]) => `<button data-act="fc-tab" data-v="${k}" aria-pressed="${f.tab === k}">${icon(i, 'sm')} ${l}</button>`).join('')}</div>
    <div class="field" style="min-width:170px"><label class="sr" for="fcCity">City</label><select id="fcCity" class="input" data-change="fcCity"><option value="All">All cities</option>${cities.map(c => `<option ${f.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
    <div class="chips cats" role="group" aria-label="Speciality">${['All', ...specs].map(t => `<button class="chip" data-act="fc-spec" data-v="${esc(t)}" aria-pressed="${f.spec === t}">${esc(t === 'All' ? 'All specialities' : t)}</button>`).join('')}</div>
    <div id="fcRes" style="margin-bottom:26px">${fcResults()}</div>
    <section><div class="ch" style="margin-bottom:10px"><h2 class="grow">My messages to hospitals</h2>${mine.length ? badge('neu', plural(mine.length, 'thread')) : ''}</div>${mine.length ? `<div class="grid g2">${mine.map(inquiryThread).join('')}</div>` : empty('No messages yet', 'Use Message on any hospital to ask about appointments, reports, billing or insurance. Their reception team replies here.', '', 'mail')}</section>`;
};
HOOK['patient/find'] = () => { const un = list('inquiries').filter(i => i.patientId === ME.patient && i.patientUnread); if (un.length) setTimeout(() => { un.forEach(i => i.patientUnread = false); renderChrome(); }, 600); };
const fcRefresh = () => { const r = $('#fcRes'); if (r) r.innerHTML = fcResults(); $$('[data-act=fc-tab]').forEach(b => b.setAttribute('aria-pressed', V.fc.tab === b.dataset.v)); $$('[data-act=fc-spec]').forEach(b => b.setAttribute('aria-pressed', V.fc.spec === b.dataset.v)); };
INP.fcQ = el => { V.fc.q = el.value; fcRefresh(); };
CHG.fcCity = el => { V.fc.city = el.value; fcRefresh(); };
ACT['fc-tab'] = el => { V.fc.tab = el.dataset.v; fcRefresh(); };
ACT['fc-spec'] = el => { V.fc.spec = el.dataset.v; fcRefresh(); };
ACT['fc-clear'] = () => { V.fc = { q: '', spec: 'All', city: 'All', tab: V.fc.tab }; paint(false); };
function msgDialog(o) {
  V.msg = { ...o, err: '' }; const h = HOSPITALS[o.h];
  openOverlay(dlg(o.id ? 'Add a message' : 'Message ' + esc(h.name), `<form id="msgForm" data-form="inq" novalidate class="stack"><div class="alert a-info">${icon('mail')}<div class="ink" style="font-size:13px">The reception team at <strong>${esc(h.name)}</strong> replies here, usually within a working day. Do not use this for emergencies. Call ${esc(h.phone)} or your local emergency number.</div></div>
    ${o.id ? '' : fieldHtml({ id: 'iq-topic', label: 'Topic', opts: ['Appointment', 'Reports', 'Billing', 'Insurance', 'Directions', 'Other'] })}
    ${fieldHtml({ id: 'iq-msg', label: 'Your message', area: true, req: true, attrs: 'maxlength="500" placeholder="Write what you need help with"' })}<div id="iqFail"></div></form>`,
    `<button class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit" form="msgForm" id="iqGo">${icon('send', 'sm')} Send</button>`));
}
ACT['hc-msg'] = el => msgDialog({ h: el.dataset.h, d: el.dataset.d || null });
ACT['inq-more'] = el => msgDialog({ h: DB.inquiries[el.dataset.id].hospitalId, id: el.dataset.id });
FRM.inq = async () => {
  const m = V.msg, text = $('#iq-msg').value.trim();
  if (text.length < 10) { $('#iq-msg-m').innerHTML = `<div class="err">${icon('alert', 'sm')}<span>Write at least a short sentence (10 characters) so the team knows how to help.</span></div>`; $('#iq-msg').setAttribute('aria-invalid', 'true'); $('#iq-msg').focus(); return; }
  await busy($('#iqGo'), async () => { try { await api(() => {
    if (m.id) { const i = DB.inquiries[m.id]; i.replies.push({ by: meP().name, role: 'patient', text, at: Date.now() }); i.status = 'open'; }
    else { const id = uid('iq'); DB.inquiries[id] = { id, patientId: ME.patient, hospitalId: m.h, doctorId: m.d, topic: $('#iq-topic').value, message: text, at: Date.now(), status: 'open', replies: [], patientUnread: false }; }
    logAudit(meP().name, 'patient', 'messaged', `Sent a message to ${HOSPITALS[m.h].name}`, ME.patient);
  }, 700); closeOverlay(true); toast('Message sent to ' + HOSPITALS[m.h].name); renderChrome(); paint(false); } catch (e) { $('#iqFail').innerHTML = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>Message not sent</strong><br>${esc(e.message)}</div></div>`; } });
};
ACT_ROLE['hc-msg'] = 'patient'; ACT_ROLE['inq-more'] = 'patient'; ACT_ROLE['upload'] = 'patient';
