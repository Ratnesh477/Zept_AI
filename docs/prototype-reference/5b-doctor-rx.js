'use strict';
/* ===== Doctor: visit history with prescriptions, prescribe + consultation report, prescription register ===== */
const DRUGS = ['Paracetamol', 'Ibuprofen', 'Amoxicillin', 'Azithromycin', 'Cetirizine', 'Pantoprazole', 'Metformin', 'Amlodipine', 'Atorvastatin', 'Telmisartan', 'Levothyroxine', 'Ferrous ascorbate', 'Folic acid', 'Vitamin C', 'Cholecalciferol', 'Salbutamol inhaler', 'Tiotropium inhaler', 'Montelukast', 'Omeprazole', 'ORS sachet'];
const FREQS = ['Once daily', 'Twice daily', 'Three times daily', 'At night', 'Once a week', 'Only if needed'];
const rxOf = pid => list('prescriptions').filter(x => x.patientId === pid).sort((a, b) => b.at - a.at);
function rxPaper(px) {
  if (!px) return '<p class="muted">This prescription is no longer available.</p>';
  const d = DOCTORS[px.doctorId], h = HOSPITALS[px.hospitalId], p = DB.patients[px.patientId];
  return `<div class="rx"><div class="rx-h"><div><b>${esc(h.name)}</b><small>${esc(h.area)}, ${esc(h.city)} · ${esc(h.phone)}</small></div><div style="text-align:right"><b>${esc(d.name)}</b><small>${esc(d.spec)}</small></div></div>
  <div class="row between" style="margin-bottom:10px"><div><b>${esc(p.name)}</b> <span style="color:#5d6985">${p.age}${p.sex[0]} · ${esc(p.blood)}</span></div><div style="color:#5d6985">${fmtD(px.at)}</div></div>
  <h5>Diagnosis</h5><p><b>${esc(px.diagnosis)}</b></p>${px.findings ? `<h5>Consultation report</h5><p>${esc(px.findings)}</p>` : ''}
  ${px.items.length ? `<div class="row" style="gap:10px;margin-top:12px"><span class="sym">℞</span><span style="color:#5d6985;font-size:12px">Medicines</span></div><div class="scrollx"><table><thead><tr><th>#</th><th>Medicine</th><th>Dose</th><th>How often</th><th>Days</th></tr></thead><tbody>${px.items.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.drug)}</b></td><td>${esc(x.dose)}</td><td>${esc(x.freq)}</td><td>${x.days}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${px.advice ? `<h5>Advice</h5><p>${esc(px.advice)}</p>` : ''}${px.followUp ? `<h5>Follow-up</h5><p>${fmtD(px.followUp)}</p>` : ''}<div class="sig"><div>${esc(d.name)}<br><span style="color:#5d6985">Digitally issued on ZeptAI</span></div></div></div>`;
}
ACT['rx-view'] = el => { const px = DB.prescriptions[el.dataset.id]; openOverlay(dlg('Prescription', rxPaper(px), `<button class="btn" data-act="close">Close</button>${S.role === 'doctor' || S.user.role === 'admin' ? `<button class="btn" data-act="rx-copy" data-id="${px.id}">${icon('clip', 'sm')} Copy text</button>` : ''}`), { cls: 'wide' }); };
ACT['rx-copy'] = el => { const px = DB.prescriptions[el.dataset.id], p = DB.patients[px.patientId], t = `${HOSPITALS[px.hospitalId].name}\n${DOCTORS[px.doctorId].name}\nPatient: ${p.name}\nDate: ${fmtD(px.at)}\nDiagnosis: ${px.diagnosis}\n${px.items.map((x, i) => `${i + 1}. ${x.drug} ${x.dose}, ${x.freq}, ${x.days} days`).join('\n')}\nAdvice: ${px.advice || '-'}`; try { navigator.clipboard.writeText(t).then(() => toast('Prescription copied')); } catch (e) { toast('Copy is not available here', 'crit'); } };
const rxCard = (x, withPatient) => `<button class="px-card" data-act="rx-view" data-id="${x.id}"><div class="row between" style="width:100%"><strong>${esc(x.diagnosis)}</strong><span class="faint" style="font-size:12px">${fmtD(x.at)}</span></div>${withPatient ? `<div class="row nw">${avatar(DB.patients[x.patientId].name, 'sm')}<span>${esc(DB.patients[x.patientId].name)}</span></div>` : `<div class="faint" style="font-size:12px">${esc(DOCTORS[x.doctorId].name)}</div>`}<div class="pill-list">${x.items.slice(0, 3).map(i => `<div class="pl">${icon('pill', 'sm')}<span><b>${esc(i.drug)}</b> ${esc(i.dose)} · ${esc(i.freq)} · ${i.days} days</span></div>`).join('') || '<span class="faint">Advice only</span>'}${x.items.length > 3 ? `<span class="faint" style="font-size:12px">+${x.items.length - 3} more</span>` : ''}</div></button>`;

/* ----- history: visits + prescriptions + notes, newest first ----- */
function tabHistory(c, p, rev) {
  const hid = DOCTORS[S.doc].hospitalId, days = {};
  const add = (t, k, o) => { const key = midnight(t); (days[key] = days[key] || []).push({ k, t, ...o }); };
  list('visits').filter(v => v.patientId === p.id && v.id !== c.visitId).forEach(v => { const vc = v.caseId && DB.cases[v.caseId]; if (!vc || vc.hospitalId === hid) add(v.at, 'visit', { v }); });
  rxOf(p.id).filter(x => x.hospitalId === hid).forEach(x => add(x.at, 'rx', { x }));
  list('cases').filter(x => x.patientId === p.id && x.id !== c.id && x.hospitalId === hid && x.status === 'reviewed').forEach(x => { const n = noteOf(x); if (n) add(n.at, 'note', { n, x }); });
  const keys = Object.keys(days).map(Number).sort((a, b) => b - a), pxs = rxOf(p.id).filter(x => x.hospitalId === hid), vs = list('visits').filter(v => v.patientId === p.id && v.id !== c.visitId).length;
  return `<section class="card"><div class="ch-ic"><span class="ic-tile">${icon('clock')}</span><div><h2>Visits &amp; prescriptions</h2><p>${plural(vs, 'earlier visit')} · ${plural(pxs.length, 'prescription')} at ${esc(HOSPITALS[hid].name)}</p></div></div>
  ${keys.length ? `<ol class="vh">${keys.map(k => { const d = new Date(k), it = days[k]; return `<li><div class="vd"><span>${MON[d.getMonth()]}</span><b>${d.getDate()}</b><span>${d.getFullYear()}</span></div><div class="stack" style="gap:10px">${it.map(i => i.k === 'visit' ? `<div class="vb"><div class="row">${badge('info', 'Visit · vitals recorded', 'activity')}<span class="faint" style="font-size:12px">${fmtT(i.t)}${i.v.caseId ? ' · ' + esc(DB.cases[i.v.caseId].concern || '') : ''}</span></div><div class="vstrip" style="grid-template-columns:repeat(auto-fit,minmax(88px,1fr))"><div class="vt"><div class="l">BP</div><div class="n">${i.v.vitals.sys}/${i.v.vitals.dia}</div></div><div class="vt"><div class="l">Pulse</div><div class="n">${i.v.vitals.pulse}</div></div><div class="vt"><div class="l">SpO₂</div><div class="n">${i.v.vitals.spo2}<small>%</small></div></div><div class="vt"><div class="l">Weight</div><div class="n">${i.v.vitals.weightKg}<small>kg</small></div></div><div class="vt"><div class="l">Sugar</div><div class="n">${i.v.vitals.sugar}</div></div></div>${i.v.notes ? `<div class="muted" style="font-size:13px">Desk note: ${esc(i.v.notes)}</div>` : ''}</div>`
      : i.k === 'rx' ? `<div class="vb" style="border-color:var(--accent-line)"><div class="row">${badge('good', 'Prescription', 'rx')}<span class="faint" style="font-size:12px">${esc(DOCTORS[i.x.doctorId].name)}${i.x.doctorId === S.doc ? ' (you)' : ''}</span></div><strong>${esc(i.x.diagnosis)}</strong>${i.x.findings ? `<div class="muted" style="font-size:13px">${esc(i.x.findings)}</div>` : ''}<div class="pill-list">${i.x.items.map(m => `<div class="pl">${icon('pill', 'sm')}<span><b>${esc(m.drug)}</b> ${esc(m.dose)} · ${esc(m.freq)} · ${m.days} days</span></div>`).join('')}</div>${i.x.advice ? `<div class="muted" style="font-size:13px">Advice: ${esc(i.x.advice)}</div>` : ''}<div class="row"><button class="btn sm" data-act="rx-view" data-id="${i.x.id}">${icon('file', 'sm')} Open prescription</button></div></div>`
      : `<div class="vb">${badge('neu', 'Doctor note', 'clip')}<strong>${esc(i.n.diagnosis)}</strong><div class="muted" style="font-size:13px">${esc(i.n.text)}</div></div>`).join('')}</div></li>`; }).join('')}</ol>` : empty('No earlier visits', 'This is the first visit on record at this hospital.', '', 'clock')}</section>`;
}

/* ----- prescribe + consultation report ----- */
V.rx = null;
const newRow = () => ({ drug: '', dose: '', freq: 'Once daily', days: '' });
function tabPrescribe(c, p, rev) {
  if (!V.rx || V.rx.caseId !== c.id) { const n = noteOf(c); V.rx = { caseId: c.id, dx: n ? n.diagnosis : '', findings: '', items: [newRow()], advice: '', follow: '', addMeds: true, err: {}, done: null }; }
  const r = V.rx, e = r.err, issued = list('prescriptions').filter(x => x.caseId === c.id).sort((a, b) => b.at - a.at);
  const allergy = noAllergy(p.allergies) ? null : p.allergies, minF = new Date(Date.now() + D).toISOString().slice(0, 10);
  const row = (m, i) => { const bad = allergy && m.drug && allergy.toLowerCase().split(/[,;/ ]+/).some(w => w.length > 3 && m.drug.toLowerCase().includes(w));
    return `<div class="mrow" data-i="${i}"><div class="field"><label for="rx-d${i}">Medicine</label><input id="rx-d${i}" class="input" list="drugs" data-input="rxF" data-k="drug" data-i="${i}" value="${esc(m.drug)}" ${e['d' + i] ? 'aria-invalid="true"' : ''} placeholder="Start typing"></div>
    <div class="field"><label for="rx-s${i}">Dose</label><input id="rx-s${i}" class="input" data-input="rxF" data-k="dose" data-i="${i}" value="${esc(m.dose)}" placeholder="500 mg"></div>
    <div class="field"><label for="rx-f${i}">How often</label><select id="rx-f${i}" class="input" data-change="rxS" data-i="${i}">${FREQS.map(f => `<option ${m.freq === f ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
    <div class="field"><label for="rx-n${i}">Days</label><input id="rx-n${i}" class="input" type="number" min="1" max="365" data-input="rxF" data-k="days" data-i="${i}" value="${esc(m.days)}"></div>
    <button type="button" class="btn ghost sm" data-act="rx-del" data-i="${i}" aria-label="Remove medicine ${i + 1}" ${r.items.length < 2 ? 'disabled' : ''}>${icon('trash', 'sm')}</button>
    ${bad ? `<div class="alert a-crit" style="grid-column:1/-1" role="alert">${icon('alert')}<div class="ink"><strong>Allergy warning:</strong> ${esc(p.name.split(' ')[0])} is allergic to ${esc(allergy)}. Check ${esc(m.drug)} before issuing.</div></div>` : ''}${e['d' + i] ? `<div class="err" style="grid-column:1/-1;color:var(--crit);font-size:12px">${icon('alert', 'sm')} ${esc(e['d' + i])}</div>` : ''}</div>`; };
  if (r.done) { const px = DB.prescriptions[r.done]; return `<section class="card"><div class="alert a-good" role="status">${icon('check')}<div class="ink"><strong>Prescription and report issued.</strong> ${esc(p.name)} can now see it in Reports${r.sumMeds ? ', and the medicines are on their daily list' : ''}${r.sumFollow ? '. A follow-up visit was booked' : ''}.</div></div><div style="margin:14px 0">${rxPaper(px)}</div><div class="row"><button class="btn" data-act="rx-another">${icon('plus', 'sm')} Write another</button><button class="btn primary" data-act="dtab" data-v="history">${icon('clock', 'sm')} See in history</button></div></section>`; }
  return `<section class="card"><div class="ch-ic"><span class="ic-tile">${icon('rx')}</span><div><h2>Prescription &amp; consultation report</h2><p>For ${esc(p.name)}. It goes to the patient's records and to your history.</p></div></div>
  ${rev ? `<div class="alert a-warn" style="margin-bottom:12px">${icon('lock')}<div class="ink">The patient revoked sharing. You can still issue a prescription for this visit.</div></div>` : ''}${allergy ? `<div class="alert a-crit" style="margin-bottom:12px">${icon('alert')}<div class="ink"><strong>Allergy:</strong> ${esc(allergy)}</div></div>` : ''}
  <form data-form="rx" novalidate class="stack" style="gap:14px"><datalist id="drugs">${DRUGS.map(d => `<option value="${d}">`).join('')}</datalist>
  ${fieldHtml({ id: 'rx-dx', label: 'Diagnosis', req: true, value: r.dx, error: e.dx, attrs: 'maxlength="120" data-input="rxT" data-k="dx" placeholder="Working diagnosis"' })}
  ${fieldHtml({ id: 'rx-find', label: 'Consultation report (findings and plan)', area: true, value: r.findings, attrs: 'maxlength="900" data-input="rxT" data-k="findings" placeholder="Examination findings, tests reviewed, plan"' })}
  <div><div class="row between" style="margin-bottom:8px"><div class="lbl">Medicines</div><button type="button" class="btn sm" data-act="rx-add">${icon('plus', 'sm')} Add medicine</button></div><div class="stack" style="gap:8px">${r.items.map(row).join('')}</div>${e.items ? `<div class="err" style="color:var(--crit);font-size:12px;margin-top:6px">${icon('alert', 'sm')} ${esc(e.items)}</div>` : ''}</div>
  ${fieldHtml({ id: 'rx-adv', label: 'Advice for the patient', area: true, value: r.advice, attrs: 'maxlength="500" data-input="rxT" data-k="advice" placeholder="Diet, rest, warning signs, when to return"' })}
  <div class="vgrid">${fieldHtml({ id: 'rx-fu', label: 'Follow-up date (optional)', type: 'date', value: r.follow, attrs: `min="${minF}" data-change="rxFu"` })}<label class="check" style="align-self:end"><input type="checkbox" id="rx-meds" ${r.addMeds ? 'checked' : ''} data-change="rxMeds"><span>Add these medicines to the patient's daily list</span></label></div>
  <div id="rxFail"></div><div class="row"><button class="btn primary" id="rxGo">${icon('check', 'sm')} Issue prescription &amp; report</button></div></form></section>
  ${issued.length ? `<section class="card" style="margin-top:14px"><h2 style="margin-bottom:8px">Already issued for this visit</h2><div class="stack">${issued.map(x => rxCard(x)).join('')}</div></section>` : ''}`;
}
INP.rxT = el => { V.rx[el.dataset.k] = el.value; };
INP.rxF = el => { V.rx.items[+el.dataset.i][el.dataset.k] = el.value; if (el.dataset.k === 'drug') { const al = DB.patients[DB.cases[V.rx.caseId].patientId].allergies; if (!noAllergy(al)) { const bad = al.toLowerCase().split(/[,;/ ]+/).some(w => w.length > 3 && el.value.toLowerCase().includes(w)); const row = el.closest('.mrow'), old = row.querySelector('.alert'); if (bad && !old) row.insertAdjacentHTML('beforeend', `<div class="alert a-crit" style="grid-column:1/-1" role="alert">${icon('alert')}<div class="ink"><strong>Allergy warning:</strong> allergic to ${esc(al)}.</div></div>`); if (!bad && old) old.remove(); } } };
CHG.rxS = el => { V.rx.items[+el.dataset.i].freq = el.value; };
CHG.rxFu = el => { V.rx.follow = el.value; }; CHG.rxMeds = el => { V.rx.addMeds = el.checked; };
ACT['rx-add'] = () => { V.rx.items.push(newRow()); paint(false); const l = $$('.mrow input[list]'); l[l.length - 1] && l[l.length - 1].focus(); };
ACT['rx-del'] = el => { V.rx.items.splice(+el.dataset.i, 1); paint(false); };
ACT['rx-another'] = () => { V.rx = null; paint(false); };
FRM.rx = async () => {
  const c = DB.cases[S.param], p = DB.patients[c.patientId], r = V.rx, e = {}; r.err = e;
  if (r.dx.trim().length < 3) e.dx = 'Write the diagnosis, at least a few letters, so the patient and future doctors understand this visit.';
  const items = r.items.filter(m => m.drug.trim() || m.dose.trim() || m.days);
  items.forEach(m => { const i = r.items.indexOf(m); if (!m.drug.trim() || !m.dose.trim() || !(+m.days >= 1)) e['d' + i] = 'Fill in the medicine, dose and number of days, or remove this row.'; });
  if (!items.length && !r.advice.trim()) e.items = 'Add at least one medicine, or write advice if no medicine is needed.';
  if (Object.keys(e).length) { paint(false); const f = $('#main [aria-invalid="true"], #main .err'); f && f.scrollIntoView({ block: 'center' }); return; }
  await busy($('#rxGo'), async () => { try { await api(() => {
    const id = uid('px'), d = DOCTORS[c.doctorId];
    const px = DB.prescriptions[id] = { id, patientId: p.id, doctorId: d.id, hospitalId: d.hospitalId, caseId: c.id, at: Date.now(), diagnosis: r.dx.trim(), findings: r.findings.trim(), items: items.map(m => ({ drug: m.drug.trim(), dose: m.dose.trim(), freq: m.freq, days: +m.days })), advice: r.advice.trim(), followUp: r.follow ? new Date(r.follow + 'T10:00').getTime() : null, reportId: null };
    rxToReport(px);
    if (r.addMeds) px.items.forEach(m => { const mid = uid('md'); DB.meds[mid] = { id: mid, patientId: p.id, name: m.drug, dose: m.dose, when: m.freq, label: px.diagnosis, log: [0, 0, 0, 0, 0, 0, 0], takenToday: false }; });
    if (px.followUp) { let at = px.followUp; for (let i = 0; i < 18 && list('appointments').some(a => a.status !== 'cancelled' && a.at === at && a.doctorId === d.id); i++) at += 30 * 6e4; const aid = uid('ap'); DB.appointments[aid] = { id: aid, patientId: p.id, doctorId: d.id, hospitalId: d.hospitalId, at, type: 'Follow-up', reason: 'Follow-up: ' + px.diagnosis, status: 'confirmed', caseId: null }; }
    let n = noteOf(c); if (!n) { const nid = uid('n'); n = DB.doctorNotes[nid] = { id: nid, caseId: c.id, doctorId: d.id }; } n.diagnosis = px.diagnosis; n.text = [px.findings, px.advice].filter(Boolean).join(' ') || n.text || ''; n.at = Date.now();
    logAudit(d.name, 'doctor', 'prescribed', `${d.name} issued a prescription and report: ${px.diagnosis}`, p.id);
    r.done = id; r.sumMeds = r.addMeds && px.items.length; r.sumFollow = !!px.followUp;
  }, 800); toast('Prescription issued to ' + p.name); renderChrome(); paint(false); } catch (err) { $('#rxFail').innerHTML = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>Not issued</strong><br>${esc(err.message)}<br><button type="button" class="btn sm" style="margin-top:8px" onclick="document.querySelector('[data-form=rx]').requestSubmit()">${icon('refresh', 'sm')} Retry</button></div></div>`; } });
};
FRM_ROLE.rx = 'doctor';

/* ----- prescription register ----- */
V.dp = { q: '' };
VIEW['doctor/prescriptions'] = () => {
  const q = V.dp.q.trim().toLowerCase(), all = list('prescriptions').filter(x => x.doctorId === S.doc).sort((a, b) => b.at - a.at), rows = all.filter(x => !q || (DB.patients[x.patientId].name + ' ' + x.diagnosis + ' ' + x.items.map(i => i.drug).join(' ')).toLowerCase().includes(q));
  return pageHead('Prescriptions', 'Everything you have prescribed. Open one to read or copy it.', '')
    + `<div class="grid g3" style="margin-bottom:16px">${kpi('Issued', all.length, 'prescriptions in total', 'rx')}${kpi('Patients', new Set(all.map(x => x.patientId)).size, 'treated with a prescription', 'users')}${kpi('Last 30 days', all.filter(x => x.at > Date.now() - 30 * D).length, 'recent prescriptions', 'clock')}</div>
    <div class="toolbar"><div class="search"><label class="sr" for="dpQ">Search prescriptions</label>${icon('search', 'sm')}<input id="dpQ" class="input" type="search" placeholder="Patient, diagnosis or medicine" value="${esc(V.dp.q)}" data-input="dpQ"></div></div>
    <div id="dpList">${dpRows(rows)}</div>`;
};
const dpRows = rows => rows.length ? `<div class="grid g3">${rows.map(x => rxCard(x, true)).join('')}</div>` : empty('No prescriptions', 'Open a patient from your queue and use the Prescribe tab.', '<a class="btn primary" href="#doctor-queue">Open patient queue</a>', 'rx');
INP.dpQ = el => { V.dp.q = el.value; const q = el.value.trim().toLowerCase(); $('#dpList').innerHTML = dpRows(list('prescriptions').filter(x => x.doctorId === S.doc && (!q || (DB.patients[x.patientId].name + ' ' + x.diagnosis + ' ' + x.items.map(i => i.drug).join(' ')).toLowerCase().includes(q))).sort((a, b) => b.at - a.at)); };
