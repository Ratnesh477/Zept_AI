'use strict';
/* ===== Student 2: Receptionist dashboard ===== */
const recCases = () => list('cases').filter(c => c.hospitalId === S.rec).sort((a, b) => b.sharedAt - a.sharedAt);
const hasFlag = c => c.conversationIds.some(i => DB.conversations[i] && DB.conversations[i].summary.redFlags.length);
const nextToken = () => 'Q-' + String(Math.max(0, ...list('cases').map(c => c.token ? +c.token.slice(2) : 0)) + 1).padStart(3, '0');
const COLS = [['shared', 'Awaiting check-in', 'clock', ['shared']], ['checked_in', 'Checked in', 'userCheck', ['checked_in']], ['ai', 'AI report', 'sparkle', ['vitals_submitted', 'ai_processing']], ['ready', 'Ready for doctor', 'check', ['ready_for_doctor']], ['attn', 'Needs attention', 'alert', ['ai_failed', 'revoked']], ['done', 'Reviewed', 'checks', ['reviewed']]];
const caseBadges = c => statusBadge(c.status) + (accessRevoked(c) && c.status !== 'revoked' ? ' ' + badge('crit', 'Access revoked', 'lock') : '');

function caseCard(c) {
  const p = DB.patients[c.patientId], d = DOCTORS[c.doctorId];
  return `<button class="kcard" data-act="open-case" data-id="${c.id}" aria-label="Open case for ${esc(p.name)}, ${STATUS[c.status].label}"><div class="row nw">${avatar(p.name)}<div style="min-width:0;flex:1"><strong>${hl(p.name, V.rq.q)}</strong><div class="faint" style="font-size:12px">${p.age}${p.sex[0]} · ${c.token ? c.token : 'No token yet'}</div></div>${hasFlag(c) ? `<span data-tip="Conversation contains a flagged symptom" style="color:var(--crit)">${icon('flag')}</span>` : ''}</div><div class="q">${esc(c.concern || 'No reason given')}</div><div class="row">${caseBadges(c)}</div><div class="row faint" style="font-size:12px;gap:12px"><span>${icon('stetho', 'sm')} ${esc(d.name.replace('Dr. ', 'Dr '))}</span><span>${icon('file', 'sm')} ${c.reportIds.length}</span><span>${icon('chat', 'sm')} ${c.conversationIds.length}</span><span style="margin-left:auto">${ago(c.sharedAt)}</span></div></button>`;
}
function openCase(id) { go('receptionist', 'case', id); }
ACT['open-case'] = el => openCase(el.dataset.id);

/* ---------- Overview ---------- */
VIEW['receptionist/overview'] = () => {
  const cs = recCases(), n = st => cs.filter(c => st.includes(c.status)).length, h = HOSPITALS[S.rec];
  const attn = cs.filter(c => ['ai_failed', 'revoked'].includes(c.status) || (accessRevoked(c) && c.status !== 'reviewed'));
  const next = cs.filter(c => c.status === 'shared').sort((a, b) => a.sharedAt - b.sharedAt).slice(0, 3);
  const mx = Math.max(1, ...COLS.map(c => n(c[3])));
  const doneToday = cs.filter(c => c.reviewedAt && Date.now() - c.reviewedAt < D).length;
  return pageHead('Reception desk', `${esc(h.name)} · cases patients have shared with your hospital.`, `<button class="btn primary" data-act="goto-queue">${icon('list', 'sm')} Open case queue</button>`)
    + `<div class="grid g4" style="margin-bottom:14px">${kpi('Awaiting check-in', n(['shared']), 'shared, not yet arrived', 'clock', 'data-act="goto-queue" data-st="shared"')}${kpi('Need vitals', n(['checked_in']), 'checked in, waiting at desk', 'userCheck', 'data-act="goto-queue" data-st="checked_in"')}${kpi('AI report running', n(['vitals_submitted', 'ai_processing']), 'usually under 10 seconds', 'sparkle', 'data-act="goto-queue" data-st="ai"')}${kpi('Ready for doctor', n(['ready_for_doctor']), 'handed off to clinicians', 'check', 'data-act="goto-queue" data-st="ready"')}</div>
    ${hubTiles()}
    ${scheduleCard('Expected today', list('appointments').filter(a => a.hospitalId === S.rec && a.status === 'confirmed' && sameDay(a.at, Date.now())))}
    <div class="grid g-main"><div class="stack">
    <section class="card"><h2 style="margin-bottom:8px">Status pipeline</h2>${COLS.map(([k, l, ic, st]) => { const v = n(st); return `<div class="rbar" data-tip="${esc(l)}: ${v}"><span>${l}</span><div class="trk"><i class="${k === 'attn' && v ? 'hi' : ''}" style="width:${v ? Math.max(4, v / mx * 100) : 0}%"></i></div><span class="mono">${v}</span></div>`; }).join('')}<p class="faint" style="font-size:12px;margin-top:6px">${doneToday} reviewed by doctors in the last 24 hours.</p></section>
    <section class="card"><div class="ch"><h2 class="grow">Next up for check-in</h2></div>${next.length ? `<div class="list">${next.map(c => { const p = DB.patients[c.patientId]; return `<button class="li-btn" data-act="open-case" data-id="${c.id}">${avatar(p.name)}<span class="grow"><span class="t">${esc(p.name)}</span> <span class="faint">${p.age}${p.sex[0]}</span><br><span class="sub faint" style="font-size:12px">${esc(c.concern)} · shared ${ago(c.sharedAt)}</span></span>${hasFlag(c) ? badge('crit', 'Flagged', 'flag') : ''}${icon('chevR', 'sm')}</button>`; }).join('')}</div>` : empty('Nobody is waiting', 'New shared cases appear here as soon as patients send them.', '', 'check')}</section></div>
    <section class="card" style="align-self:start"><h2 style="margin-bottom:8px">Needs attention</h2>${attn.length ? `<div class="list">${attn.map(c => `<button class="li-btn" data-act="open-case" data-id="${c.id}"><span class="grow"><span class="t">${esc(DB.patients[c.patientId].name)}</span><br>${caseBadges(c)}</span>${icon('chevR', 'sm')}</button>`).join('')}</div>` : `<div class="alert a-good">${icon('check')}<div class="ink">No failed reports or revoked cases.</div></div>`}</section></div>`;
};
ACT['goto-queue'] = el => { if (el.dataset.st) V.rq.status = el.dataset.st; go('receptionist', 'queue'); };

/* ---------- Queue ---------- */
V.rq = { q: '', status: 'All', doc: 'All', view: 'board', flag: false };
function queueRows() {
  const f = V.rq; let cs = recCases();
  if (f.q) cs = cs.filter(c => (DB.patients[c.patientId].name + ' ' + (c.token || '') + ' ' + c.concern).toLowerCase().includes(f.q.toLowerCase()));
  if (f.status !== 'All') cs = cs.filter(c => COLS.find(x => x[0] === f.status)[3].includes(c.status));
  if (f.doc !== 'All') cs = cs.filter(c => c.doctorId === f.doc);
  if (f.flag) cs = cs.filter(hasFlag);
  if (!cs.length) return empty('No cases match', recCases().length ? 'Clear a filter or search for another name.' : 'No patient has shared a case with this hospital yet.', recCases().length ? '<button class="btn" data-act="rq-clear">Clear filters</button>' : '', 'inbox');
  if (f.view === 'board') {
    const cols = f.status === 'All' ? COLS : COLS.filter(c => c[0] === f.status);
    return `<div class="kan">${cols.map(([k, l, ic, st]) => { const items = cs.filter(c => st.includes(c.status)); return `<section class="kcol" aria-label="${l}"><h3>${icon(ic, 'sm')} ${l}<span class="n">${items.length}</span></h3>${items.map(caseCard).join('') || '<p class="faint" style="font-size:12px;padding:6px">Empty</p>'}</section>`; }).join('')}</div>`;
  }
  return `<div class="tw"><table><caption class="sr">Case queue</caption><thead><tr><th scope="col">Patient</th><th scope="col">Status</th><th scope="col">Doctor</th><th scope="col">Shared</th><th scope="col">Reason</th><th scope="col">Waiting</th></tr></thead><tbody>${cs.map(c => { const p = DB.patients[c.patientId]; return `<tr tabindex="0" data-act="open-case" data-id="${c.id}" aria-label="Open case for ${esc(p.name)}"><td><div class="cell-p">${avatar(p.name, 'sm')}<div><strong>${hl(p.name, f.q)}</strong> ${hasFlag(c) ? badge('crit', 'Flagged', 'flag') : ''}<div class="sub">${p.age}${p.sex[0]} · ${c.token || 'No token'}</div></div></div></td><td>${caseBadges(c)}</td><td>${esc(DOCTORS[c.doctorId].name)}</td><td>${icon('file', 'sm')} ${c.reportIds.length} &nbsp;${icon('chat', 'sm')} ${c.conversationIds.length}</td><td style="max-width:260px">${esc(c.concern)}</td><td class="num">${ago(c.sharedAt)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
VIEW['receptionist/queue'] = () => {
  const f = V.rq, docs = Object.values(DOCTORS).filter(d => d.hospitalId === S.rec);
  return pageHead('Case queue', 'Patient-shared cases for ' + esc(HOSPITALS[S.rec].name) + '. Open a case to check in and record vitals.', `<div class="seg" role="group" aria-label="Queue layout"><button data-act="rq-view" data-v="board" aria-pressed="${f.view === 'board'}">${icon('grid', 'sm')} Board</button><button data-act="rq-view" data-v="table" aria-pressed="${f.view === 'table'}">${icon('list', 'sm')} Table</button></div>`)
    + `<div class="toolbar"><div class="search"><label class="sr" for="rqQ">Search cases</label>${icon('search', 'sm')}<input id="rqQ" type="search" class="input" placeholder="Name, token or reason" value="${esc(f.q)}" data-input="rqQ"></div>
    <div class="chips" role="group" aria-label="Filter by status"><button class="chip" aria-pressed="${f.status === 'All'}" data-act="rq-st" data-v="All">All</button>${COLS.map(c => `<button class="chip" aria-pressed="${f.status === c[0]}" data-act="rq-st" data-v="${c[0]}">${c[1]}</button>`).join('')}</div>
    <div class="field"><label class="sr" for="rqDoc">Doctor</label><select id="rqDoc" class="input" data-change="rqDoc"><option value="All">All doctors</option>${docs.map(d => `<option value="${d.id}" ${f.doc === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" data-change="rqFlag" ${f.flag ? 'checked' : ''}><span>Flagged conversations only</span></label></div><div id="rqBody">${queueRows()}</div>`;
};
const rqRefresh = () => { const b = $('#rqBody'); if (b) b.innerHTML = queueRows(); $$('[data-act="rq-st"]').forEach(x => x.setAttribute('aria-pressed', V.rq.status === x.dataset.v)); $$('[data-act="rq-view"]').forEach(x => x.setAttribute('aria-pressed', V.rq.view === x.dataset.v)); };
INP.rqQ = el => { V.rq.q = el.value; rqRefresh(); }; CHG.rqDoc = el => { V.rq.doc = el.value; rqRefresh(); }; CHG.rqFlag = el => { V.rq.flag = el.checked; rqRefresh(); };
ACT['rq-st'] = el => { V.rq.status = el.dataset.v; rqRefresh(); }; ACT['rq-view'] = el => { V.rq.view = el.dataset.v; rqRefresh(); };
ACT['rq-clear'] = () => { V.rq = { q: '', status: 'All', doc: 'All', view: V.rq.view, flag: false }; paint(false); };

/* ---------- Case detail ---------- */
const lastVisitOf = (pid, exceptId) => list('visits').filter(v => v.patientId === pid && v.id !== exceptId).sort((a, b) => b.at - a.at)[0];
const convLine = cv => { const sm = cv.summary; return `Patient reports ${sm.chiefComplaint.charAt(0).toLowerCase() + sm.chiefComplaint.slice(1)}. ${sm.duration} Severity ${sm.severity} out of 10. Symptoms: ${sm.symptoms.join(', ') || 'none noted'}. Medicines: ${sm.medications}`; };
function convCard(cv, revoked) {
  if (revoked) return '';
  const sm = cv.summary;
  return `<div class="card flat"><div class="ch"><strong class="grow">${icon('chat', 'sm')} ${esc(cv.title)}</strong>${badge('neu', cv.mode === 'voice' ? 'Voice' : 'Text', cv.mode === 'voice' ? 'mic' : 'chat')}</div><dl class="kv" style="margin:8px 0"><dt>Duration</dt><dd>${esc(sm.duration)}</dd><dt>Severity</dt><dd>${esc(sm.severity)} / 10</dd><dt>Symptoms</dt><dd>${sm.symptoms.map(x => `<span class="tag">${esc(x)}</span>`).join(' ')}</dd></dl>${sm.redFlags.length ? `<div class="alert a-crit">${icon('flag')}<div><strong>Flagged:</strong> ${sm.redFlags.map(esc).join(', ')}</div></div>` : ''}<button class="btn sm" style="margin-top:8px" data-act="open-transcript" data-id="${cv.id}">Read transcript</button></div>`;
}
const LOCKED = `<div class="alert a-crit">${icon('lock')}<div><strong>The patient revoked access.</strong><br>Shared reports and conversations are hidden. Vitals recorded at this hospital are still available.</div></div>`;
VIEW['receptionist/case'] = () => {
  const c = DB.cases[S.param]; if (!c) return empty('Case not found', '', '<a class="btn" href="#receptionist-queue">Back to queue</a>');
  if (c.hospitalId !== S.rec) return empty('Different hospital', 'This case was shared with ' + HOSPITALS[c.hospitalId].name + '. Your account only covers ' + HOSPITALS[S.rec].name + '.', '<a class="btn" href="#receptionist-queue">Back to queue</a>', 'lock');
  const p = DB.patients[c.patientId], rev = accessRevoked(c), d = DOCTORS[c.doctorId], reps = c.reportIds.map(i => DB.reports[i]).filter(Boolean), convs = c.conversationIds.map(i => DB.conversations[i]).filter(Boolean), pv = lastVisitOf(p.id, c.visitId), vis = DB.visits[c.visitId];
  if (!rev && !V.viewed) V.viewed = new Set();
  if (!rev && c.status !== 'shared' && !V.viewed.has(c.id) && c.status !== 'reviewed') { V.viewed.add(c.id); logAudit(ME.receptionist, 'receptionist', 'viewed', `Reception at ${HOSPITALS[c.hospitalId].name} opened shared records for ${p.name}`, p.id); }
  const idx = Math.max(0, PIPE.indexOf(c.status === 'ai_failed' ? 'ai_processing' : c.status === 'revoked' ? 'shared' : c.status)), nodes = [['Shared', 0], ['Checked in', 1], ['Vitals', 2], ['Ready', 4]], cur = c.status === 'reviewed' ? 3 : idx >= 4 ? 3 : idx >= 2 ? 2 : idx, stLabel = (STATUS[c.status] || STATUS.shared).label;
  return `<section class="card" style="margin-bottom:18px"><div class="casehead">${ini(p.name, 'xl')}<div class="grow" style="flex:1;min-width:220px"><h1>${esc(p.name)}</h1><div class="muted" style="font-size:16px;margin-top:2px">${p.age}y · ${esc(p.sex)} · ${esc(p.blood)} · shared ${fmtD(c.sharedAt)}</div>${c.concern ? `<div style="margin-top:10px;font-size:16px;font-weight:550">${esc(c.concern)}</div>` : ''}<div class="row" style="margin-top:8px"><span class="faint" style="font-size:13px">${icon('stetho', 'sm')} ${esc(d.name)} · ${esc(d.spec)} ${c.token ? '· Token ' + esc(c.token) : ''}</span></div></div><div class="row"><span class="pri">${hasFlag(c) ? 'Priority' : 'Routine'}</span>${caseBadges(c)}</div></div>
  <div class="pn-lab"><span>Case progress</span><b>${esc(stLabel)}</b></div>
  <div class="pn" role="img" aria-label="Case progress: step ${cur + 1} of 4, ${esc(stLabel)}">${nodes.map(([l], i) => `${i ? `<span class="bar"><i style="--f:${i <= cur ? 1 : 0}"></i></span>` : ''}<span class="node ${i < cur || (i === cur && ['ready_for_doctor', 'reviewed'].includes(c.status) && i === 3) ? 'done' : i === cur ? 'cur' : ''}" data-tip="${l}">${i < cur || (i === 3 && ['ready_for_doctor', 'reviewed'].includes(c.status)) ? icon('check', 'sm') : i + 1}</span>`).join('')}</div>
  <div class="pn-lab" style="margin-top:8px;font-size:12px">${nodes.map(([l]) => `<span>${l}</span>`).join('')}</div></section>
  <div class="grid g-case"><div class="stack">
    <section class="card"><div class="ch-ic"><span class="ic-tile">${icon('file')}</span><div><h2>Shared reports</h2><p>${plural(reps.length, 'file')}${convs.length ? ' · ' + plural(convs.length, 'conversation') : ''}</p></div></div>${rev ? LOCKED : reps.length ? `${reps.length ? `<div>${reps.map(r => `<button class="filecard" style="margin-bottom:8px" data-act="rec-report" data-id="${r.id}"><span class="ft">${r.fileType && r.fileType.startsWith('image') ? 'IMG' : 'PDF'}</span><span class="grow" style="flex:1;min-width:0"><strong>${esc(r.title)}</strong><br><span class="faint" style="font-size:13px">${esc(r.type)} · ${fmtD(r.date)}</span></span>${(r.body && r.body.rows || []).some(x => x.flag) ? badge('warn', 'Abnormal values', 'alert') : ''}${icon('chevR', 'sm')}</button>`).join('')}</div>` : ''}` : empty('No reports shared', 'This patient shared no reports. You can still record vitals.', '', 'inbox')}</section>
    ${rev ? '' : convs.map(cv => `<section class="card"><div class="ch-ic"><span class="ic-tile">${icon('chat')}</span><div><h2>Conversation summary</h2><p>From ZeptAI Care chat</p></div></div><div class="sumbox">${esc(convLine(cv))}</div><p class="faint" style="font-size:13px;margin-top:12px">${DB.turns && turnsOf(cv.id).length} messages · ${cv.mode} mode · ${fmtD(cv.startedAt)}</p>${cv.summary.redFlags.length ? `<div class="alert a-crit" style="margin-top:10px">${icon('flag')}<div class="ink"><strong>Red flag:</strong> ${cv.summary.redFlags.map(esc).join(', ')}</div></div>` : ''}<div class="row" style="margin-top:12px"><button class="btn sm" data-act="open-transcript" data-id="${cv.id}">${icon('chat', 'sm')} Read transcript</button></div></section>`).join('')}
    <section class="card"><h2 style="margin-bottom:10px">Patient summary</h2><dl class="kv" style="gap:8px 16px"><dt>Allergies</dt><dd>${noAllergy(p.allergies) ? esc(p.allergies) : badge('crit', p.allergies, 'alert')}</dd><dt>Conditions</dt><dd>${esc(p.conditions)}</dd><dt>Medicines</dt><dd>${esc(p.medications)}</dd><dt>Phone</dt><dd class="mono">${esc(p.phone)}</dd><dt>Emergency</dt><dd>${esc(p.emergencyName)} · <span class="mono">${esc(p.emergencyPhone)}</span></dd></dl></section>
  </div><div class="stack">${workflowPanel(c, p, vis, pv, rev)}</div></div>`;
};
HOOK['receptionist/case'] = () => { const c = DB.cases[S.param]; if (c && c.status === 'checked_in') { if (!V.vitErr) vitHints(); else bmiCalc(); } };
ACT['rec-report'] = el => { const c = DB.cases[S.param]; openReport(el.dataset.id, { locked: accessRevoked(c) }); };
ACT['open-transcript'] = el => { const cv = DB.conversations[el.dataset.id]; V.trq = ''; openOverlay(dlg('Transcript', `<p class="muted">${esc(cv.title)}</p>${transcriptPanel(cv.id, 'Patient')}`, '<button class="btn" data-act="close">Close</button>'), { drawer: true }); };
function transcriptPanel(id, who) { return `<div class="search" style="max-width:none"><label class="sr" for="trq">Search transcript</label>${icon('search', 'sm')}<input id="trq" type="search" class="input" placeholder="Search this conversation" data-input="trq" data-cv="${id}" data-who="${who}"></div><div class="msgs" id="trBody" style="max-height:480px">${transcriptHtml(id, '', who)}</div><p class="faint" id="trCount" style="font-size:12px"></p>`; }
INP.trq = el => { const q = el.value.trim(); $('#trBody').innerHTML = transcriptHtml(el.dataset.cv, q, el.dataset.who); const n = (document.querySelectorAll('#trBody mark').length); $('#trCount').textContent = q ? (n ? plural(n, 'match', 'matches') : 'No matches. Try a shorter word.') : ''; };

/* workflow: check-in -> vitals -> AI job */
function workflowPanel(c, p, vis, pv, rev) {
  const s = c.status, j = c.jobId && DB.aiReportJobs[c.jobId];
  const step = (n, title, state, inner) => `<div class="wfs ${state}"><div class="ch" style="margin-bottom:8px"><span class="avatar sm" style="${state === 'done' ? 'background:var(--good-bg);color:var(--good)' : state === 'now' ? 'background:var(--accent);color:var(--on-acc)' : ''}">${state === 'done' ? icon('check', 'sm') : n}</span><h3 class="grow" style="font-size:16px">${title}</h3>${state === 'lock' ? badge('neu', 'Locked', 'lock') : state === 'done' ? badge('good', 'Done', 'check') : ''}</div>${inner}</div>`;
  const st1 = s === 'shared' ? 'now' : s === 'revoked' ? 'now' : 'done';
  const s1 = s === 'shared' ? `<p class="muted" style="margin-bottom:10px">Confirm the patient is at the desk and verify photo ID.</p><button class="btn primary" data-act="checkin" data-id="${c.id}">${icon('userCheck', 'sm')} Check in patient</button>`
    : s === 'revoked' ? `<div class="alert a-crit">${icon('lock')}<div><strong>The patient revoked this share before arriving.</strong><br>You cannot see their documents. If they are at the desk you can continue as a walk-in and record vitals.</div></div><button class="btn" style="margin-top:10px" data-act="walkin" data-id="${c.id}">${icon('userCheck', 'sm')} Continue as walk-in</button>`
    : `<p class="muted">Checked in ${c.checkedInAt ? fmtT(c.checkedInAt) + ', ' + ago(c.checkedInAt) : ''}. ${c.walkIn ? 'Walk-in without shared documents.' : ''}</p>`;
  let s2;
  if (s === 'shared' || s === 'revoked') s2 = `<p class="muted">Check the patient in first. The vitals form opens next.</p>`;
  else if (s === 'checked_in') s2 = vitalsForm(c, p, pv);
  else s2 = vis ? `${vitalsStrip(vis.vitals)}${vis.notes ? `<p class="muted" style="margin-top:8px">Note: ${esc(vis.notes)}</p>` : ''}<p class="faint" style="font-size:12px;margin-top:6px">Recorded ${fmtT(vis.at)} by ${esc(vis.recordedBy)}.</p>` : '<p class="muted">No vitals on file.</p>';
  const st2 = ['shared', 'revoked'].includes(s) ? 'lock' : s === 'checked_in' ? 'now' : 'done';
  let s3;
  if (['shared', 'revoked', 'checked_in'].includes(s)) s3 = `<p class="muted">Starts automatically when you submit vitals. The doctor sees a ready brief afterwards.</p>`;
  else if (s === 'ai_failed') s3 = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>The AI report failed.</strong><br>${esc(j ? j.error : 'Unknown error')}</div></div><button class="btn primary" style="margin-top:10px" data-act="job-retry" data-id="${c.id}">${icon('refresh', 'sm')} Retry report</button>`;
  else if (s === 'ready_for_doctor' || s === 'reviewed') s3 = `<div class="alert a-good">${icon('check')}<div class="ink"><strong>${s === 'reviewed' ? 'Reviewed by the doctor.' : 'Handed off.'}</strong> ${esc(DOCTORS[c.doctorId].name)} ${s === 'reviewed' ? 'has reviewed' : 'can now open'} the clinical brief.</div></div>`;
  else { const stages = ['Collecting shared reports', 'Reading the conversation', 'Analysing vitals and history', 'Drafting the clinical brief']; s3 = `<div class="prog" role="progressbar" aria-valuenow="${j ? j.progress : 0}" aria-valuemin="0" aria-valuemax="100" aria-label="AI report progress"><i style="width:${j ? j.progress : 5}%"></i></div><ul class="tlist" style="list-style:none;padding:0;margin:10px 0 0">${stages.map((x, i) => `<li class="row" style="gap:8px;color:${j && i < j.step ? 'var(--ink)' : 'var(--ink3)'}">${j && i < j.step ? icon('check', 'sm') : j && i === j.step ? '<span class="spin" style="width:13px;height:13px"></span>' : icon('clock', 'sm')} ${x}</li>`).join('')}</ul>`; }
  const st3 = ['ready_for_doctor', 'reviewed'].includes(s) ? 'done' : ['shared', 'revoked', 'checked_in'].includes(s) ? 'lock' : 'now';
  const sub = s === 'shared' ? 'Patient has not arrived yet' : s === 'checked_in' ? 'Record vitals now' : ['ready_for_doctor', 'reviewed'].includes(s) ? 'Handed to the doctor' : 'In progress';
  return `<section class="card"><div class="ch-ic"><span class="ic-tile">${icon('clip')}</span><div><h2>Check-in &amp; vitals</h2><p>${sub}</p></div></div><div class="stack" style="gap:18px">${step(1, 'Check in', st1, s1)}${step(2, 'Record vitals', st2, s2)}${step(3, 'AI report and handoff', st3, s3)}</div></section>`;
}
ACT.checkin = el => {
  const c = DB.cases[el.dataset.id], p = DB.patients[c.patientId], tok = nextToken();
  openOverlay(dlg('Check in ' + esc(p.name), `<form id="ciForm" data-form="checkin" data-id="${c.id}" novalidate class="stack"><div class="card flat"><dl class="kv"><dt>Patient</dt><dd>${esc(p.name)}, ${p.age}${p.sex[0]}</dd><dt>Doctor</dt><dd>${esc(DOCTORS[c.doctorId].name)}</dd><dt>Queue token</dt><dd class="mono"><strong>${tok}</strong></dd></dl></div><label class="check"><input type="checkbox" id="ciId" aria-describedby="ciId-m"><span>I have checked the patient's photo ID and it matches this name.</span></label><div id="ciId-m"></div></form>`, `<button class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit" form="ciForm">${icon('userCheck', 'sm')} Check in</button>`));
};
FRM.checkin = async (f) => {
  if (!$('#ciId').checked) { $('#ciId-m').innerHTML = `<div class="err">${icon('alert', 'sm')}<span>Confirm the ID check before checking in. This protects the patient from a mismatched record.</span></div>`; $('#ciId').focus(); return; }
  const c = DB.cases[f.dataset.id], btn = $('#overlay footer .btn.primary');
  await busy(btn, async () => { try { await api(() => { c.status = 'checked_in'; c.token = nextToken(); c.checkedInAt = Date.now(); logAudit(ME.receptionist, 'receptionist', 'viewed', `Reception at ${HOSPITALS[c.hospitalId].name} opened shared records for ${DB.patients[c.patientId].name} at check-in`, c.patientId); }, 700); closeOverlay(); toast('Checked in. Token ' + c.token); renderChrome(); paint(false); } catch (e) { toast(e.message, 'crit'); } });
};
ACT.walkin = async el => { const c = DB.cases[el.dataset.id]; await busy(el, async () => { try { await api(() => { c.status = 'checked_in'; c.walkIn = true; c.token = nextToken(); c.checkedInAt = Date.now(); c.reportIds = []; c.conversationIds = []; }, 600); toast('Checked in as walk-in'); renderChrome(); paint(false); } catch (e) { toast(e.message, 'crit'); } }); };

/* vitals form with validation */
const VF = ['heightCm', 'weightKg', 'sys', 'dia', 'pulse', 'temp', 'spo2', 'sugar'];
function checkVital(k, raw, all) {
  const r = REF[k]; if (raw === '' || raw == null) return { err: `Enter ${r.label.toLowerCase()}. It can't be left blank.` };
  const v = +raw; if (!isFinite(v)) return { err: `${r.label} must be a number, for example ${k === 'temp' ? '36.8' : '72'}.` };
  if (v < r.hard[0] || v > r.hard[1]) return { err: `${r.label} must be between ${r.hard[0]} and ${r.hard[1]} ${r.unit}. Check for a typing slip such as an extra or missing digit.` };
  if (k === 'dia' && all.sys && v >= +all.sys) return { err: 'Diastolic must be lower than systolic. Check that the two numbers are not swapped.' };
  if (k === 'sys' && all.dia && v <= +all.dia) return { err: 'Systolic must be higher than diastolic. Check that the two numbers are not swapped.' };
  let w = '';
  if (k === 'sys') w = v >= 180 ? 'crit' : v > 129 ? 'High' : v < 90 ? 'Low' : ''; if (k === 'dia') w = v >= 120 ? 'crit' : v > 84 ? 'High' : v < 60 ? 'Low' : '';
  if (k === 'pulse') w = v > 130 || v < 45 ? 'crit' : v > 100 ? 'High' : v < 60 ? 'Low' : ''; if (k === 'temp') w = v >= 39.5 ? 'crit' : v > 37.5 ? 'High' : v < 36.1 ? 'Low' : '';
  if (k === 'spo2') w = v < 90 ? 'crit' : v < 95 ? 'Low' : ''; if (k === 'sugar') w = v < 54 || v > 400 ? 'crit' : v > 140 ? 'High' : v < 70 ? 'Low' : '';
  return { ok: true, warn: w };
}
const warnMsg = (r, w) => w === 'crit' ? `<div class="err" style="font-weight:600">${icon('alert', 'sm')}<span>Critical value. Tell the doctor now. You can still submit.</span></div>` : w ? `<div class="hint" style="color:var(--warn);font-weight:600">${icon('alert', 'sm')} ${w === 'High' ? 'Above' : 'Below'} the usual range ${r.lo}–${r.hi} ${r.unit}</div>` : '<div class="hint">Within the usual range</div>';
function vitalsForm(c, p, pv) {
  const d = V.vit && V.vit.caseId === c.id ? V.vit.vals : { heightCm: p.heightCm || '', weightKg: '', sys: '', dia: '', pulse: '', temp: '', spo2: '', sugar: '', sugarType: 'Fasting', notes: '' }, er = V.vit && V.vit.caseId === c.id ? V.vit.err : {};
  const F = (k, extra = '') => fieldHtml({ id: 'vt-' + k, label: REF[k].label, value: d[k], unit: REF[k].unit, req: true, error: er[k], attrs: `inputmode="decimal" autocomplete="off" data-input="vit" data-k="${k}" ${extra}` });
  return `<form id="vitForm" data-form="vitals" data-id="${c.id}" novalidate>
  <div class="row between" style="margin-bottom:10px"><span class="muted" style="font-size:13px">Takes under a minute. Press Tab to move between fields.</span>${pv ? `<button type="button" class="btn sm" data-act="vit-copy" data-id="${pv.id}" data-tip="Fills the vitals fields from ${fmtD(pv.at)}. Check each value before submitting.">${icon('refresh', 'sm')} Copy last visit</button>` : ''}</div>
  ${Object.keys(er).length ? `<div class="alert a-crit" role="alert" style="margin-bottom:10px">${icon('alert')}<div><strong>Fix ${plural(Object.keys(er).length, 'field')} before submitting.</strong> Each one is marked below.</div></div>` : ''}
  <h3 style="margin-bottom:8px">Body and sugar</h3><div class="vgrid">${F('heightCm')}${F('weightKg')}<div class="field"><label>BMI (calculated)</label><div class="mono" id="vt-bmi" style="padding:7px 0;font-weight:600">—</div></div>${F('sugar')}${fieldHtml({ id: 'vt-sugarType', label: 'Sugar test', opts: ['Fasting', 'Random', 'Post-meal'], value: d.sugarType })}</div>
  <h3 style="margin:14px 0 8px">Cardio and temperature</h3><div class="vgrid">${F('sys')}${F('dia')}${F('pulse')}${F('temp', 'step="0.1"')}${F('spo2')}</div>
  <div style="margin-top:12px">${fieldHtml({ id: 'vt-notes', label: 'Visit notes (optional)', area: true, value: d.notes, attrs: 'maxlength="300" placeholder="Anything the doctor should know from the desk"' })}</div>
  <div id="vitFail"></div><div class="row" style="margin-top:14px"><button class="btn primary" type="submit" id="vitGo">${icon('sparkle', 'sm')} Submit vitals and start AI report</button></div></form>`;
}
function vitHints() { VF.forEach(k => { const i = $('#vt-' + k); if (i && i.value !== '') INP.vit(i, null, true); }); bmiCalc(); }
function bmiCalc() { const h = +($('#vt-heightCm') || {}).value, w = +($('#vt-weightKg') || {}).value, el = $('#vt-bmi'); if (!el) return; const b = h >= 50 && w >= 2 ? bmiOf(h, w) : null; el.textContent = b ? b + ' kg/m² · ' + (b < 18.5 ? 'low' : b < 25 ? 'normal' : b < 30 ? 'above normal' : 'high') : '—'; }
INP.vit = (el, e, quiet) => {
  const k = el.dataset.k, all = { sys: ($('#vt-sys') || {}).value, dia: ($('#vt-dia') || {}).value }, m = $('#vt-' + k + '-m'), res = checkVital(k, el.value.trim(), all);
  if (k === 'heightCm' || k === 'weightKg') { bmiCalc(); }
  if (el.value.trim() === '') { m.innerHTML = ''; el.removeAttribute('aria-invalid'); return; }
  if (res.err) { el.setAttribute('aria-invalid', 'true'); m.innerHTML = `<div class="err">${icon('alert', 'sm')}<span>${esc(res.err)}</span></div>`; }
  else { el.removeAttribute('aria-invalid'); m.innerHTML = k === 'heightCm' || k === 'weightKg' ? '' : warnMsg(REF[k], res.warn); }
};
ACT['vit-copy'] = el => { const v = DB.visits[el.dataset.id].vitals; VF.forEach(k => { const i = $('#vt-' + k); if (i) i.value = v[k]; }); $('#vt-sugarType').value = v.sugarType; vitHints(); toast('Copied from the last visit. Check each value.'); $('#vt-sys').focus(); };
FRM.vitals = async (f) => {
  const c = DB.cases[f.dataset.id], vals = {}, err = {}; VF.forEach(k => vals[k] = $('#vt-' + k).value.trim()); vals.sugarType = $('#vt-sugarType').value; vals.notes = $('#vt-notes').value.trim();
  VF.forEach(k => { const r = checkVital(k, vals[k], vals); if (r.err) err[k] = r.err; });
  V.vit = { caseId: c.id, vals, err };
  if (Object.keys(err).length) { V.vitErr = true; paint(false); V.vitErr = false; const first = $('#vitForm [aria-invalid="true"]'); first && first.focus(); return; }
  const btn = $('#vitGo');
  await busy(btn, async () => { try {
    await api(() => {
      const num = {}; VF.forEach(k => num[k] = +vals[k]); const vid = uid('v');
      DB.visits[vid] = { id: vid, caseId: c.id, patientId: c.patientId, at: Date.now(), vitals: { ...num, sugarType: vals.sugarType, bmi: bmiOf(num.heightCm, num.weightKg) }, notes: vals.notes, recordedBy: ME.receptionist };
      c.visitId = vid; c.status = 'vitals_submitted'; V.vit = null; startJob(c.id);
    }, 700);
    toast('Vitals saved. AI report is being generated.'); renderChrome(); paint(false);
  } catch (e) { $('#vitFail').innerHTML = `<div class="alert a-crit" role="alert" style="margin-top:10px">${icon('alert')}<div><strong>Vitals were not saved.</strong><br>${esc(e.message)}<br><button type="button" class="btn sm" style="margin-top:8px" onclick="document.getElementById('vitForm').requestSubmit()">${icon('refresh', 'sm')} Retry</button></div></div>`; } });
};
/* AI report job placeholder: aiReportJobs document -> processing -> ready or failed */
function startJob(cid) {
  const c = DB.cases[cid], jid = uid('j'); c.jobId = jid;
  const j = DB.aiReportJobs[jid] = { id: jid, caseId: cid, status: 'processing', step: 0, progress: 8, startedAt: Date.now(), willFail: S.failAI };
  setTimeout(() => { c.status = 'ai_processing'; softRefresh(); }, 700);
  const tick = () => {
    if (j.status !== 'processing') return;
    j.step++; j.progress = Math.min(95, 8 + j.step * 22);
    if (j.willFail && j.step === 2) { j.status = 'failed'; j.error = 'The report service timed out while analysing the history. Nothing was lost. Retry to run the report again.'; c.status = 'ai_failed'; toast('AI report failed for ' + DB.patients[c.patientId].name, 'crit'); renderChrome(); softRefresh(); return; }
    if (j.step >= 4) { const rep = generateAiReport(c); c.aiReportId = rep.id; j.status = 'ready'; j.progress = 100; c.status = 'ready_for_doctor'; c.readyAt = Date.now(); toast(`Brief ready for ${DOCTORS[c.doctorId].name}: ${DB.patients[c.patientId].name}`); renderChrome(); softRefresh(); return; }
    softRefresh(); setTimeout(tick, 1100);
  };
  setTimeout(tick, 1300);
}
ACT['job-retry'] = async el => { const c = DB.cases[el.dataset.id]; await busy(el, async () => { await sleep(400); c.status = 'vitals_submitted'; startJob(c.id); }); renderChrome(); paint(false); };
