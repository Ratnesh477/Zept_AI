'use strict';
/* ===== Student 3: Doctor dashboard ===== */
const docCases = () => list('cases').filter(c => c.doctorId === S.doc);
const aiOf = c => DB.aiReports[c.aiReportId];
const readyOnes = () => docCases().filter(c => c.status === 'ready_for_doctor' && aiOf(c));
const topFlag = rep => (rep.flags.find(f => f.sev === 'crit') || rep.flags[0] || { text: 'No abnormal findings' }).text;
const riskBadge = s => { const [lv, k, ic] = riskLevel(s); return `<span style="display:inline-flex;gap:8px;align-items:center"><span class="mono" style="font-weight:600;min-width:22px">${s}</span>${badge(k, lv, ic)}</span>`; };
const visitsAsc = pid => list('visits').filter(v => v.patientId === pid).sort((a, b) => a.at - b.at);

/* ---------- Overview ---------- */
VIEW['doctor/overview'] = () => {
  const d = DOCTORS[S.doc], cs = docCases(), ready = readyOnes().sort((a, b) => aiOf(b).riskScore - aiOf(a).riskScore), high = ready.filter(c => aiOf(c).riskScore >= 60);
  const rv = cs.filter(c => c.reviewedAt && Date.now() - c.reviewedAt < D).length, pending = cs.filter(c => ['shared', 'checked_in', 'vitals_submitted', 'ai_processing', 'ai_failed'].includes(c.status)).length;
  const flags = ready.flatMap(c => aiOf(c).flags.filter(f => f.sev === 'crit').map(f => ({ c, f })));
  return pageHead(`${esc(d.name)}`, `${esc(d.spec)} · ${esc(HOSPITALS[d.hospitalId].name)}. Highest-risk patients first.`, ready.length ? `<button class="btn primary" data-act="next-patient">${icon('stetho', 'sm')} Open next patient</button>` : '')
    + `<div class="grid g4" style="margin-bottom:14px">${kpi('Ready to review', ready.length, 'briefs waiting', 'check', 'data-act="goto-dq"')}${kpi('High risk', high.length, high.length ? 'review these first' : 'none right now', 'flag', 'data-act="goto-dq" data-risk="High"')}${kpi('Reviewed today', rv, 'last 24 hours', 'checks')}${kpi('Still at reception', pending, 'not ready yet', 'clock')}</div>
    ${scheduleCard("Today's schedule", list('appointments').filter(a => a.doctorId === S.doc && a.status === 'confirmed' && sameDay(a.at, Date.now())))}
    <div class="grid g-main"><section class="card"><div class="ch"><h2 class="grow">Priority queue</h2><button class="btn ghost sm" data-act="goto-dq">All patients ${icon('chevR', 'sm')}</button></div>${ready.length ? `<div class="list">${ready.slice(0, 5).map(c => { const p = DB.patients[c.patientId], r = aiOf(c); return `<button class="li-btn" data-act="open-brief" data-id="${c.id}">${avatar(p.name)}<span class="grow"><span class="t">${esc(p.name)}</span> <span class="faint">${p.age}${p.sex[0]}</span><br><span class="sub faint" style="font-size:12px">${esc(topFlag(r))}</span></span>${riskBadge(r.riskScore)}${icon('chevR', 'sm')}</button>`; }).join('')}</div>` : empty('No briefs waiting', 'When reception hands a patient off, the brief appears here.', '', 'check')}</section>
    <section class="card" style="align-self:start"><h2 style="margin-bottom:8px">Critical flags in your queue</h2>${flags.length ? `<ul class="tlist" style="list-style:none;padding:0;margin:0">${flags.slice(0, 6).map(({ c, f }) => `<li><button class="li-btn" style="padding:8px" data-act="open-brief" data-id="${c.id}"><span class="grow"><strong>${esc(DB.patients[c.patientId].name)}</strong><br><span style="font-size:13px">${icon('alert', 'sm')} ${esc(f.text)}</span></span></button></li>`).join('')}</ul>` : `<div class="alert a-good">${icon('check')}<div class="ink">No critical flags across waiting patients.</div></div>`}</section></div>`;
};
ACT['goto-dq'] = el => { if (el.dataset.risk) V.dq.risk = el.dataset.risk; go('doctor', 'queue'); };
ACT['open-brief'] = el => go('doctor', 'brief', el.dataset.id);
ACT['next-patient'] = () => { const n = readyOnes().filter(c => c.id !== S.param).sort((a, b) => aiOf(b).riskScore - aiOf(a).riskScore)[0]; if (n) go('doctor', 'brief', n.id); else { toast('No more patients waiting'); go('doctor', 'queue'); } };

/* ---------- Queue ---------- */
V.dq = { q: '', st: 'Ready', risk: 'All', sort: 'risk' };
function dqRows() {
  const f = V.dq; let cs = docCases().filter(c => ['ready_for_doctor', 'reviewed'].includes(c.status) && aiOf(c));
  if (f.st === 'Ready') cs = cs.filter(c => c.status === 'ready_for_doctor'); if (f.st === 'Reviewed') cs = cs.filter(c => c.status === 'reviewed');
  if (f.q) cs = cs.filter(c => (DB.patients[c.patientId].name + ' ' + topFlag(aiOf(c)) + ' ' + c.concern).toLowerCase().includes(f.q.toLowerCase()));
  if (f.risk !== 'All') cs = cs.filter(c => riskLevel(aiOf(c).riskScore)[0] === f.risk);
  cs.sort((a, b) => f.sort === 'risk' ? aiOf(b).riskScore - aiOf(a).riskScore : (a.readyAt || a.sharedAt) - (b.readyAt || b.sharedAt));
  if (!cs.length) return empty('No patients in this view', 'Change the filters, or wait for reception to hand off the next patient.', '<button class="btn" data-act="dq-clear">Reset filters</button>', 'users');
  return `<div class="tw"><table><caption class="sr">Patient queue</caption><thead><tr><th scope="col">Patient</th><th scope="col">Risk</th><th scope="col">Top finding</th><th scope="col">Flags</th><th scope="col">Status</th><th scope="col">Waiting</th></tr></thead><tbody>${cs.map(c => { const p = DB.patients[c.patientId], r = aiOf(c); return `<tr tabindex="0" data-act="open-brief" data-id="${c.id}" aria-label="Open brief for ${esc(p.name)}"><td><div class="cell-p">${avatar(p.name, 'sm')}<div><strong>${hl(p.name, f.q)}</strong><div class="sub">${p.age}${p.sex[0]} · ${esc(c.token || '')}</div></div></div></td><td>${riskBadge(r.riskScore)}</td><td style="max-width:300px">${hl(topFlag(r), f.q)}</td><td class="num">${r.flags.length}${r.flags.some(x => x.sev === 'crit') ? ' ' + badge('crit', 'Critical', 'alert') : ''}</td><td>${statusBadge(c.status)}</td><td class="num">${ago(c.readyAt || c.sharedAt)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
VIEW['doctor/queue'] = () => {
  const f = V.dq;
  return pageHead('Patient queue', 'Patients whose clinical brief is ready for you.')
    + `<div class="toolbar"><div class="search"><label class="sr" for="dqQ">Search patients</label>${icon('search', 'sm')}<input id="dqQ" type="search" class="input" placeholder="Name or finding" value="${esc(f.q)}" data-input="dqQ"></div>
    <div class="chips" role="group" aria-label="Status">${['Ready', 'Reviewed', 'All'].map(x => `<button class="chip" aria-pressed="${f.st === x}" data-act="dq-st" data-v="${x}">${x}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="Risk level">${['All', 'High', 'Moderate', 'Low'].map(x => `<button class="chip" aria-pressed="${f.risk === x}" data-act="dq-risk" data-v="${x}">${x === 'All' ? 'Any risk' : x + ' risk'}</button>`).join('')}</div>
    <div class="field"><label class="sr" for="dqSort">Sort</label><select id="dqSort" class="input" data-change="dqSort"><option value="risk" ${f.sort === 'risk' ? 'selected' : ''}>Highest risk first</option><option value="wait" ${f.sort === 'wait' ? 'selected' : ''}>Longest wait first</option></select></div></div><div id="dqBody">${dqRows()}</div>`;
};
const dqRefresh = () => { const b = $('#dqBody'); if (b) b.innerHTML = dqRows(); $$('[data-act="dq-st"]').forEach(x => x.setAttribute('aria-pressed', V.dq.st === x.dataset.v)); $$('[data-act="dq-risk"]').forEach(x => x.setAttribute('aria-pressed', V.dq.risk === x.dataset.v)); };
INP.dqQ = el => { V.dq.q = el.value; dqRefresh(); }; CHG.dqSort = el => { V.dq.sort = el.value; dqRefresh(); };
ACT['dq-st'] = el => { V.dq.st = el.dataset.v; dqRefresh(); }; ACT['dq-risk'] = el => { V.dq.risk = el.dataset.v; dqRefresh(); }; ACT['dq-clear'] = () => { V.dq = { q: '', st: 'All', risk: 'All', sort: 'risk' }; paint(false); };

/* ---------- Clinical brief ---------- */
V.dtab = 'summary'; V.dvit = 'bp'; V.trExp = false; V.dcv = 0; V.drep = null;
const noteOf = c => list('doctorNotes').find(n => n.caseId === c.id);
const niceTop = (m, lo = 0) => Math.max(lo, Math.ceil(m * 1.12 / 20) * 20);
function vitalPanels(pid, c) {
  const vs = visitsAsc(pid).slice(-4), mk = (key, dom, fmt, ref, name, note, extra) => `<div class="card flat" style="padding:12px"><div class="ch"><strong class="grow">${name}</strong><span class="faint" style="font-size:12px">Normal ${ref[0]}–${ref[1]} ${REF[key] ? REF[key].unit : ''}</span></div>${note ? `<div class="bandnote">${note}</div>` : ''}${miniBars({ title: name, unit: REF[key] ? REF[key].unit : '', vals: vs.map(v => ({ lab: v.id === c.visitId ? 'Today' : fmtS(v.at), v: v.vitals[key], extra: extra ? extra(v) : '' })), ref, dom, fmt })}</div>`;
  const mx = k => Math.max(...vs.map(v => v.vitals[k]));
  return `<div class="grid g3">${mk('sys', [0, niceTop(mx('sys'), 180)], x => x, [REF.sys.lo, REF.sys.hi], 'Systolic BP', '', v => ` (diastolic ${v.vitals.dia})`)}${mk('pulse', [0, niceTop(mx('pulse'), 140)], x => x, [60, 100], 'Pulse')}${mk('temp', [34, 40], x => x, [REF.temp.lo, REF.temp.hi], 'Temperature', 'Axis starts at 34 °C')}${mk('spo2', [80, 100], x => x, [95, 100], 'SpO₂', 'Axis starts at 80%')}${mk('sugar', [0, niceTop(mx('sugar'), 240)], x => x, [70, 140], 'Blood sugar', 'Mixed fasting and random tests', v => ' (' + v.vitals.sugarType.toLowerCase() + ')')}${mk('bmi', [0, 40], x => x, [18.5, 24.9], 'BMI')}</div>`;
}
function trBody(cv) { const q = (V.trQ || '').trim(), ts = turnsOf(cv.id), show = V.trExp || q ? ts : ts.slice(0, 4); return show.map(t => `<div class="msg ${t.role}"><div class="who">${t.role === 'bot' ? 'ZeptAI' : 'Patient'}${t.via === 'voice' && t.role === 'me' ? ' ' + icon('mic', 'sm') : ''}</div>${hl(t.text, q)}</div>`).join('') + (!V.trExp && !q && ts.length > 4 ? `<p class="faint" style="font-size:12px;text-align:center">${ts.length - 4} more turns hidden</p>` : ''); }
function tabSummary(c, p, rep, rev) {
  const s = rep.sources;
  return `<section class="card"><div class="ch"><h2 class="grow">AI summary</h2>${badge('ai', 'AI generated', 'sparkle')}</div><p style="font-size:15px;line-height:1.6">${esc(rep.summary)}</p><p class="faint" style="font-size:12px;margin-top:8px">From ${plural(s.reports, 'report')}, ${plural(s.conversations, 'conversation')} and ${plural(s.visits, 'visit')}. Check against the source before acting. This does not replace clinical judgement.</p>${rev ? `<div class="alert a-warn" style="margin-top:10px">${icon('lock')}<div class="ink">The patient later revoked access to reports and conversations. This summary was generated from the data available at the time.</div></div>` : ''}</section>
  <section class="card"><h2 style="margin-bottom:8px">Red flags</h2>${rep.flags.length ? `<ul class="tlist" style="list-style:none;padding:0;margin:0">${rep.flags.map(f => `<li class="row nw" style="align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--line)">${badge(f.sev === 'crit' ? 'crit' : 'warn', f.sev === 'crit' ? 'Critical' : 'Watch', f.sev === 'crit' ? 'alert' : 'flag')}<span style="flex:1">${esc(f.text)}</span><span class="tag">${esc(f.src)}</span></li>`).join('')}</ul>` : `<div class="alert a-good">${icon('check')}<div class="ink">Nothing abnormal in the shared data.</div></div>`}</section>
  <div class="split"><section class="card"><h2 style="margin-bottom:4px">Risk breakdown</h2><p class="faint" style="font-size:12px;margin-bottom:6px">Score out of 100 per area. 60+ is high, 30–59 moderate.</p>${riskBars(rep.breakdown)}</section>
  <section class="card"><h2 style="margin-bottom:8px">Recommended actions</h2>${recList(rep, c, true)}</section></div>
  <section class="card"><div class="ch"><h2 class="grow">Vitals against past visits</h2></div>${vitalPanels(p.id, c)}</section>`;
}
function recList(rep, c, short) {
  const done = rep.recs.filter(r => r.done).length;
  return `<p class="faint" style="font-size:12px;margin-bottom:4px" id="recCount">${done} of ${rep.recs.length} addressed</p><div id="recBox">${rep.recs.map(r => `<label class="recitem ${r.done ? 'done' : ''}"><input type="checkbox" data-change="rec-toggle" data-id="${r.id}" ${r.done ? 'checked' : ''} style="width:16px;height:16px;margin-top:3px;accent-color:var(--accent)"><span>${esc(r.text)}</span></label>`).join('')}</div>
  <form data-form="rec-add" class="row nw" style="margin-top:10px;align-items:flex-end"><div class="field" style="flex:1"><label class="sr" for="recNew">Add an action</label><input id="recNew" class="input" placeholder="Add your own action" maxlength="140"></div><button class="btn sm">${icon('plus', 'sm')} Add</button></form>`;
}
CHG['rec-toggle'] = el => { if (blocked('doctor')) { el.checked = !el.checked; return; } const c = DB.cases[S.param], r = aiOf(c).recs.find(x => x.id === el.dataset.id); r.done = el.checked; el.closest('.recitem').classList.toggle('done', r.done); $('#recCount').textContent = `${aiOf(c).recs.filter(x => x.done).length} of ${aiOf(c).recs.length} addressed`; };
FRM['rec-add'] = () => { const i = $('#recNew'), t = i.value.trim(); if (!t) { toast('Type the action first', 'crit'); i.focus(); return; } const rep = aiOf(DB.cases[S.param]); rep.recs.push({ id: uid('r'), text: t }); paint(false); $('#recNew').focus(); };
function tabReports(c, p, rev) {
  if (rev) return LOCKED; const reps = c.reportIds.map(i => DB.reports[i]).filter(Boolean);
  if (!reps.length) return empty('No reports were shared', 'The patient shared no reports with this case.', '', 'file');
  const sel = DB.reports[V.drep] && reps.includes(DB.reports[V.drep]) ? DB.reports[V.drep] : reps[0];
  return `<div class="split" style="grid-template-columns:minmax(220px,.8fr) minmax(0,1.4fr)"><section class="card"><h2 style="margin-bottom:6px">Shared reports</h2><div class="list">${reps.map(r => { const n = (r.body && r.body.rows || []).filter(x => x.flag).length; return `<button class="li-btn ${r.id === sel.id ? 'hl' : ''}" data-act="drep" data-id="${r.id}" aria-pressed="${r.id === sel.id}"><span class="grow"><span class="t">${esc(r.title)}</span><br><span class="sub faint" style="font-size:12px">${esc(r.type)} · ${fmtS(r.date)}</span></span>${n ? badge('warn', n + ' abnormal', 'alert') : ''}</button>`; }).join('')}</div></section><section class="card"><div class="ch"><h2 class="grow">${esc(sel.title)}</h2><span class="muted" style="font-size:12px">${esc(sel.provider)}</span></div>${docViewer(sel)}</section></div>`;
}
ACT.drep = el => { V.drep = el.dataset.id; paint(false); };
function tabConv(c, p, rev) {
  if (rev) return LOCKED; const cvs = c.conversationIds.map(i => DB.conversations[i]).filter(Boolean);
  if (!cvs.length) return empty('No conversation was shared', 'The patient did not include a ZeptAI conversation.', '', 'chat');
  const cv = cvs[Math.min(V.dcv, cvs.length - 1)], sm = cv.summary;
  return `<section class="card"><div class="ch"><h2 class="grow">Conversation summary</h2>${badge('ai', 'AI generated', 'sparkle')}</div><dl class="kv" style="margin:8px 0"><dt>Main problem</dt><dd>${esc(sm.chiefComplaint)}</dd><dt>Duration</dt><dd>${esc(sm.duration)}</dd><dt>Severity</dt><dd>${esc(sm.severity)} / 10</dd><dt>Symptoms</dt><dd>${sm.symptoms.map(x => `<span class="tag">${esc(x)}</span>`).join(' ')}</dd><dt>Medicines</dt><dd>${esc(sm.medications)}</dd></dl>${sm.redFlags.length ? `<div class="alert a-crit">${icon('flag')}<div><strong>Flagged:</strong> ${sm.redFlags.map(esc).join(', ')}</div></div>` : ''}</section>
  <section class="card"><div class="ch"><h2 class="grow">Raw transcript</h2><span class="faint" style="font-size:12px">${cv.mode === 'voice' ? 'Voice' : 'Text'} · ${fmtDT(cv.startedAt)}</span><button class="btn sm" data-act="tr-exp" aria-expanded="${V.trExp}">${icon(V.trExp ? 'chevD' : 'chevR', 'sm')} ${V.trExp ? 'Collapse' : 'Expand all'}</button></div><div class="search" style="max-width:none;margin-bottom:8px"><label class="sr" for="dtrq">Search transcript</label>${icon('search', 'sm')}<input id="dtrq" type="search" class="input" placeholder="Search the transcript" value="${esc(V.trQ || '')}" data-input="dtrq" data-cv="${cv.id}"></div><div class="msgs" id="dtrBody" style="max-height:420px">${trBody(cv)}</div><p class="faint" id="dtrCount" style="font-size:12px;margin-top:4px"></p></section>`;
}
INP.dtrq = el => { V.trQ = el.value; const cv = DB.conversations[el.dataset.cv]; $('#dtrBody').innerHTML = trBody(cv); const n = document.querySelectorAll('#dtrBody mark').length; $('#dtrCount').textContent = V.trQ.trim() ? (n ? plural(n, 'match', 'matches') : 'No matches. Try a shorter word.') : ''; };
ACT['tr-exp'] = () => { V.trExp = !V.trExp; paint(false); };
const VMETA = { bp: ['Blood pressure', 'mmHg', [90, 129]], sugar: ['Blood sugar', 'mg/dL', [70, 140]], pulse: ['Pulse', 'bpm', [60, 100]], spo2: ['SpO₂', '%', [95, 100]], temp: ['Temperature', '°C', [36.1, 37.5]], weightKg: ['Weight', 'kg', null] };
function tabVitals(c, p) {
  const vs = visitsAsc(p.id), m = V.dvit, [name, unit, ref] = VMETA[m];
  const series = m === 'bp' ? [{ name: 'Systolic', pts: vs.map(v => ({ t: v.at, v: v.vitals.sys })) }, { name: 'Diastolic', pts: vs.map(v => ({ t: v.at, v: v.vitals.dia })) }] : [{ name, pts: vs.map(v => ({ t: v.at, v: v.vitals[m] })) }];
  return `<section class="card"><div class="chips" role="group" aria-label="Choose a vital sign" style="margin-bottom:10px">${Object.entries(VMETA).map(([k, v]) => `<button class="chip" data-act="dvit" data-v="${k}" aria-pressed="${m === k}">${v[0]}</button>`).join('')}</div>${vs.length < 2 ? '<p class="muted">Only one visit on file, so there is no trend to draw yet.</p>' : `<div class="ch" style="margin-bottom:4px"><h2 class="grow">${name} over ${vs.length} visits</h2>${series.length > 1 ? `<div class="legend"><span><i style="background:var(--bar)"></i>Systolic</span><span><i style="background:var(--s2)"></i>Diastolic</span></div>` : ''}</div>${lineChart({ series, ref: m === 'bp' ? null : ref, unit, dom: m === 'bp' ? [40, Math.max(200, Math.ceil(Math.max(...vs.map(v => v.vitals.sys)) / 40) * 40)] : null })}${m === 'bp' ? '<p class="bandnote">Target is below 130/85 mmHg.</p>' : ''}`}</section>
  <section class="card"><h2 style="margin-bottom:8px">All recorded visits</h2><div class="tw"><table><caption class="sr">Recorded visits</caption><thead><tr><th scope="col">Date</th><th scope="col">BP</th><th scope="col">Pulse</th><th scope="col">Temp</th><th scope="col">SpO₂</th><th scope="col">Sugar</th><th scope="col">Weight</th></tr></thead><tbody>${vs.slice().reverse().map(v => { const f = flagsOf(v.vitals), x = k => f[k] === 'High' ? ' ▲' : f[k] === 'Low' ? ' ▼' : ''; return `<tr><td>${fmtD(v.at)}${v.id === c.visitId ? ' ' + badge('info', 'This visit') : ''}</td><td class="mono">${v.vitals.sys}/${v.vitals.dia}${f.sys === 'High' || f.dia === 'High' ? ' ▲' : ''}</td><td class="mono">${v.vitals.pulse}${x('pulse')}</td><td class="mono">${v.vitals.temp}${x('temp')}</td><td class="mono">${v.vitals.spo2}${x('spo2')}</td><td class="mono">${v.vitals.sugar}${f.sugar === 'High' ? ' ▲' : ''}</td><td class="mono">${v.vitals.weightKg} kg</td></tr>`; }).join('')}</tbody></table></div><p class="bandnote" style="margin-top:6px">▲ above and ▼ below the usual range.</p></section>`;
}
ACT.dvit = el => { V.dvit = el.dataset.v; paint(false); };
VIEW['doctor/brief'] = () => {
  const c = DB.cases[S.param];
  if (!c || c.doctorId !== S.doc) return empty('Not assigned to you', c ? `This case is assigned to ${DOCTORS[c.doctorId].name}. You can only open cases assigned to you.` : 'This case no longer exists.', '<a class="btn" href="#doctor-queue">Back to queue</a>', 'lock');
  const p = DB.patients[c.patientId], rep = aiOf(c), vis = DB.visits[c.visitId];
  if (!['ready_for_doctor', 'reviewed'].includes(c.status) || !rep || !vis) return `<div class="stack">${empty('Brief not ready', 'Reception has not finished this patient yet.', `${statusBadge(c.status)}<a class="btn" href="#doctor-queue">Back to queue</a>`, 'clock')}</div>`;
  const rev = accessRevoked(c), note = noteOf(c), crit = rep.flags.filter(f => f.sev === 'crit');
  if (V.dtabCase !== c.id) { V.dtabCase = c.id; V.dtab = 'summary'; V.drep = null; V.trExp = false; V.trQ = ''; V.dcv = 0; }
  if (!rev && !(V.dviewed || (V.dviewed = new Set())).has(c.id)) { V.dviewed.add(c.id); logAudit(DOCTORS[c.doctorId].name, 'doctor', 'viewed', `${DOCTORS[c.doctorId].name} opened the clinical brief and shared records for ${p.name}`, p.id); }
  const tabs = [['summary', 'Summary', 'sparkle'], ['reports', `Reports (${rev ? 0 : c.reportIds.length})`, 'file'], ['conversation', 'Conversation', 'chat'], ['vitals', 'Vitals trends', 'activity'], ['history', 'History', 'clock'], ['prescribe', 'Prescribe', 'rx']];
  const body = V.dtab === 'summary' ? tabSummary(c, p, rep, rev) : V.dtab === 'reports' ? tabReports(c, p, rev) : V.dtab === 'conversation' ? tabConv(c, p, rev) : V.dtab === 'vitals' ? tabVitals(c, p) : V.dtab === 'prescribe' ? tabPrescribe(c, p, rev) : tabHistory(c, p, rev);
  return `<section class="card" style="margin-bottom:14px"><div class="row between" style="align-items:flex-start"><div class="row nw">${avatar(p.name, 'lg')}<div><h1>${esc(p.name)}</h1><div class="muted">${p.age} years · ${esc(p.sex)} · ${esc(p.blood)} · ${esc(c.token || '')}</div><div class="row" style="margin-top:6px">${noAllergy(p.allergies) ? `<span class="tag">Allergies: ${esc(p.allergies)}</span>` : badge('crit', 'Allergy: ' + p.allergies, 'alert')}<span class="tag">${esc(p.conditions)}</span></div></div></div>
    <div class="row">${gauge(rep.riskScore)}<div class="stack" style="gap:6px"><div class="row"><button class="btn sm" data-act="copy-brief">${icon('clip', 'sm')} Copy summary</button><button class="btn sm" data-act="next-patient">Next patient ${icon('chevR', 'sm')}</button></div>${c.status === 'reviewed' ? badge('neu', 'Reviewed ' + fmtDT(c.reviewedAt), 'checks') : `<button class="btn primary" data-act="mark-reviewed">${icon('checks', 'sm')} Mark reviewed</button>`}</div></div></div>
    ${crit.length ? `<div class="alert a-crit" style="margin-top:12px" role="alert">${icon('alert')}<div><strong>Look at first:</strong> ${crit.slice(0, 2).map(f => esc(f.text)).join(' · ')}</div></div>` : ''}<div style="margin-top:12px">${vitalsStrip(vis.vitals)}</div>${vis.notes ? `<p class="muted" style="margin-top:8px"><strong>Desk note:</strong> ${esc(vis.notes)}</p>` : ''}</section>
  <div class="grid g-brief"><div class="stack"><div class="tabs" role="tablist" aria-label="Brief sections">${tabs.map(([k, l, ic]) => `<button role="tab" id="tab-${k}" aria-selected="${V.dtab === k}" data-act="dtab" data-v="${k}">${icon(ic, 'sm')} ${l}</button>`).join('')}</div><div class="stack" role="tabpanel" aria-labelledby="tab-${V.dtab}">${body}</div></div>
  <div class="stack" style="align-self:start"><section class="card"><h2 style="margin-bottom:8px">Doctor notes</h2><form data-form="dnote" novalidate>${fieldHtml({ id: 'dn-dx', label: 'Impression', value: note ? note.diagnosis : '', attrs: 'maxlength="100" placeholder="Working diagnosis"' })}<div style="height:10px"></div>${fieldHtml({ id: 'dn-text', label: 'Notes and plan', area: true, value: note ? note.text : '', attrs: 'maxlength="800" placeholder="Examination findings, plan, follow-up"' })}<div class="row between" style="margin-top:10px"><span class="faint" style="font-size:12px" id="dnState">${note ? 'Saved ' + ago(note.at) : 'Not saved yet'}</span><button class="btn primary sm" id="dnSave">Save note</button></div></form></section>
  <section class="card"><h2 style="margin-bottom:6px">Action checklist</h2>${recList(rep, c)}</section></div></div>`;
};
HOOK['doctor/brief'] = fresh => { if (fresh) { const m = $('#main'); m.scrollTop = 0; } };
ACT.dtab = el => { V.dtab = el.dataset.v; paint(false); };
FRM.dnote = async () => {
  const c = DB.cases[S.param], dx = $('#dn-dx').value.trim(), tx = $('#dn-text').value.trim();
  if (!dx && !tx) { $('#dn-text-m').innerHTML = `<div class="err">${icon('alert', 'sm')}<span>Write an impression or a note before saving.</span></div>`; $('#dn-text').focus(); return; }
  await busy($('#dnSave'), async () => { try { await api(() => { let n = noteOf(c); if (!n) { const id = uid('n'); n = DB.doctorNotes[id] = { id, caseId: c.id, doctorId: c.doctorId }; } n.diagnosis = dx; n.text = tx; n.at = Date.now(); }, 600); $('#dnState').textContent = 'Saved just now'; $('#dn-text-m').innerHTML = ''; toast('Note saved'); } catch (e) { toast(e.message, 'crit'); } });
};
ACT['mark-reviewed'] = () => {
  const c = DB.cases[S.param], n = noteOf(c), p = DB.patients[c.patientId], open = aiOf(c).recs.filter(r => !r.done).length;
  confirmDlg({ title: 'Mark ' + p.name + ' as reviewed?', ok: 'Mark reviewed', body: `${n ? 'Your note is saved.' : 'You have not saved a note for this patient.'} ${open ? plural(open, 'recommended action is', 'recommended actions are') + ' still unchecked.' : 'All recommended actions are checked.'} The patient will see this case as reviewed.`,
    onOk: async () => { await api(() => { c.status = 'reviewed'; c.reviewedAt = Date.now(); }, 600); toast(p.name + ' marked as reviewed'); renderChrome(); paint(false); } });
};
ACT['copy-brief'] = () => {
  const c = DB.cases[S.param], p = DB.patients[c.patientId], r = aiOf(c), v = DB.visits[c.visitId].vitals, n = noteOf(c);
  const txt = `Clinical brief: ${p.name}, ${p.age}${p.sex[0]}\nRisk: ${r.riskScore}/100 (${riskLevel(r.riskScore)[0]})\n${r.summary}\nVitals: BP ${v.sys}/${v.dia}, pulse ${v.pulse}, temp ${v.temp} °C, SpO2 ${v.spo2}%, ${v.sugarType.toLowerCase()} sugar ${v.sugar}, BMI ${v.bmi}\nRed flags:\n${r.flags.map(f => '- ' + f.text).join('\n') || '- none'}\nActions:\n${r.recs.map(x => (x.done ? '[x] ' : '[ ] ') + x.text).join('\n')}${n ? '\nImpression: ' + n.diagnosis + '\nNotes: ' + n.text : ''}`;
  const fallback = () => { openOverlay(dlg('Copy summary', `<p class="muted">Select the text and copy it.</p><textarea class="input" style="min-height:260px" readonly id="cpTxt">${esc(txt)}</textarea>`, '<button class="btn" data-act="close">Close</button>')); const t = $('#cpTxt'); t && t.select(); };
  try { navigator.clipboard.writeText(txt).then(() => toast('Summary copied'), fallback); } catch (e) { fallback(); }
};
