'use strict';
/* ===== Student 1: Patient dashboard ===== */
const meP = () => DB.patients[ME.patient];
const myReports = () => list('reports').filter(r => r.patientId === ME.patient);
const myGrants = () => list('accessGrants').filter(g => g.patientId === ME.patient);
const myConvs = () => list('conversations').filter(c => c.patientId === ME.patient).sort((a, b) => b.startedAt - a.startedAt);
const myCases = () => list('cases').filter(c => c.patientId === ME.patient).sort((a, b) => b.sharedAt - a.sharedAt);
const logAudit = (who, role, action, detail, pid) => DB.audit.unshift({ id: uid('a'), at: Date.now(), who, role, action, detail, pid });
const myAudit = () => DB.audit.filter(a => a.pid === ME.patient).sort((a, b) => b.at - a.at);
const accessRevoked = c => !!(DB.accessGrants[c.grantId] && DB.accessGrants[c.grantId].status === 'revoked');
const STEP_LABELS = ['Shared', 'Checked in', 'Vitals recorded', 'AI brief', 'Ready for doctor', 'Reviewed'];
function stepper(status) {
  const eff = status === 'ai_failed' ? 'ai_processing' : status === 'revoked' ? 'shared' : status;
  const idx = PIPE.indexOf(eff), bad = status === 'ai_failed' ? 3 : status === 'revoked' ? 0 : -1;
  return `<ol class="stepper" aria-label="Case progress">${STEP_LABELS.map((l, i) => {
    const done = i < idx || (status === 'reviewed' && i === idx), cur = i === idx && !done && bad !== i;
    return `<li class="${done ? 'done' : ''} ${cur ? 'cur' : ''} ${bad === i ? 'bad' : ''}"><span class="dot">${done ? icon('check', 'sm') : bad === i ? icon('alert', 'sm') : (i + 1)}</span>${l}${cur ? '<span class="sr"> (current step)</span>' : ''}</li>`;
  }).join('')}</ol>`;
}
function accessCard(g, compact) {
  const c = DB.cases[g.caseId], d = DOCTORS[g.doctorId], act = g.status === 'active';
  const reps = g.reportIds.map(i => DB.reports[i]).filter(Boolean), convs = g.conversationIds.map(i => DB.conversations[i]).filter(Boolean);
  return `<article class="card flat" aria-label="Access for ${esc(d.name)}"><div class="row nw" style="align-items:flex-start">${avatar(d.name)}<div style="flex:1;min-width:0"><div class="row between"><div><strong>${esc(d.name)}</strong> <span class="muted">· ${esc(d.spec)}</span><div class="sub faint" style="font-size:12px">${esc(HOSPITALS[g.hospitalId].name)}</div></div>${act ? badge('good', 'Access active', 'eye') : badge('neu', 'Revoked ' + fmtS(g.revokedAt), 'lock')}</div>
  ${compact ? '' : `<div class="chips" style="margin:10px 0 4px">${reps.map(r => `<button class="chip" data-act="open-report" data-id="${r.id}">${icon('file', 'sm')} ${esc(r.title)}</button>`).join('')}${convs.map(x => `<span class="tag">${icon('chat', 'sm')} ${esc(x.title.slice(0, 40))}</span>`).join('')}</div>`}
  <div class="faint" style="font-size:12px;margin:6px 0">${plural(reps.length, 'report')}, ${plural(convs.length, 'conversation')} · shared ${ago(g.grantedAt)} · ${act ? 'expires: ' + esc(g.expires) : ''}</div>
  <div class="row">${c ? statusBadge(c.status) : ''}${act ? `<button class="btn danger sm" data-act="revoke" data-id="${g.id}">${icon('lock', 'sm')} Revoke access</button>` : ''}</div></div></div></article>`;
}

ACT.goto = el => go('patient', el.dataset.page);
ACT['open-report'] = el => { DB.reads[el.dataset.id] = true; openReport(el.dataset.id, { patientView: true }); renderChrome(); };

/* ---------- Reports library ---------- */
V.rep = { q: '', type: 'All', src: 'All', sort: 'new' };
function repRows() {
  const f = V.rep; let rs = myReports();
  if (f.q) rs = rs.filter(r => (r.title + ' ' + r.provider + ' ' + r.type).toLowerCase().includes(f.q.toLowerCase()));
  if (f.type !== 'All') rs = rs.filter(r => r.type === f.type);
  if (f.src === 'Mine') rs = rs.filter(r => r.source === 'patient'); if (f.src === 'Received') rs = rs.filter(r => r.source === 'hospital');
  rs.sort((a, b) => f.sort === 'new' ? b.date - a.date : f.sort === 'old' ? a.date - b.date : a.title.localeCompare(b.title));
  if (!rs.length) return empty(myReports().length ? 'No reports match' : 'No reports yet', myReports().length ? 'Try a different search or clear the filters.' : 'Upload a PDF, JPG or PNG to start your library.', myReports().length ? '<button class="btn" data-act="rep-clear">Clear filters</button>' : '<button class="btn primary" data-act="upload">Upload report</button>', 'file');
  const grants = myGrants().filter(g => g.status === 'active');
  return `<div class="tw"><table><caption class="sr">Your reports</caption><thead><tr><th scope="col">Report</th><th scope="col">Type</th><th scope="col">Date</th><th scope="col">Source</th><th scope="col">Shared with</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>${rs.map(r => { const sh = grants.filter(g => g.reportIds.includes(r.id)); return `<tr tabindex="0" data-act="open-report" data-id="${r.id}" aria-label="Open ${esc(r.title)}"><td><div class="cell-p">${repThumb(r)}<div><strong>${hl(r.title, f.q)}</strong>${r.source === 'hospital' && !DB.reads[r.id] ? ' ' + badge('info', 'New') : ''}<div class="sub">${hl(r.provider, f.q)} · ${esc(r.fileName)}</div></div></div></td><td><span class="badge" style="background:color-mix(in srgb,${catColor(r.type)} 14%,transparent);color:${catColor(r.type)}">${icon(typeIcon(r.type), 'sm')}${esc(r.type)}</span></td><td class="num">${fmtD(r.date)}</td><td>${r.source === 'hospital' ? badge('info', 'Received', 'inbox') : 'My upload'}</td><td>${sh.length ? badge('warn', plural(sh.length, 'recipient'), 'eye') : '<span class="faint">Private</span>'}</td><td><button class="btn sm" data-act="share-new" data-rep="${r.id}" aria-label="Share ${esc(r.title)}">${icon('share', 'sm')} Share</button></td></tr>`; }).join('')}</tbody></table></div>`;
}
VIEW['patient/reports'] = () => {
  const f = V.rep;
  return pageHead('Reports', 'Every report in one library. Share a report or take back access at any time.', `<button class="btn primary" data-act="upload">${icon('upload', 'sm')} Upload report</button>`)
    + `<div class="chips cats" role="group" aria-label="Report categories">${['All', ...REPORT_CATS].map(t => { const n = t === 'All' ? myReports().length : myReports().filter(r => r.type === t).length; return `<button class="chip" aria-pressed="${f.type === t}" data-act="rep-type" data-v="${t}">${t !== 'All' ? icon(typeIcon(t), 'sm') : ''}${t}${n ? ` <small>${n}</small>` : ''}</button>`; }).join('')}</div>
    <div class="toolbar"><div class="search"><label class="sr" for="repQ">Search reports</label>${icon('search', 'sm')}<input id="repQ" class="input" type="search" placeholder="Search title or provider" value="${esc(f.q)}" data-input="repQ"></div>
    <div class="seg" role="group" aria-label="Filter by source">${['All', 'Mine', 'Received'].map(t => `<button aria-pressed="${f.src === t}" data-act="rep-src" data-v="${t}">${t === 'Mine' ? 'My uploads' : t}</button>`).join('')}</div>
    <div class="field" style="min-width:140px"><label class="sr" for="repSort">Sort</label><select id="repSort" class="input" data-change="repSort"><option value="new" ${f.sort === 'new' ? 'selected' : ''}>Newest first</option><option value="old" ${f.sort === 'old' ? 'selected' : ''}>Oldest first</option><option value="az" ${f.sort === 'az' ? 'selected' : ''}>Title A–Z</option></select></div></div>
    <div id="repList">${repRows()}</div>`;
};
const repRefresh = () => { const l = $('#repList'); if (l) l.innerHTML = repRows(); $$('.chips .chip').forEach(b => b.setAttribute('aria-pressed', V.rep.type === b.dataset.v)); $$('.seg [data-act="rep-src"]').forEach(b => b.setAttribute('aria-pressed', V.rep.src === b.dataset.v)); };
INP.repQ = el => { V.rep.q = el.value; repRefresh(); };
CHG.repSort = el => { V.rep.sort = el.value; repRefresh(); };
ACT['rep-type'] = el => { V.rep.type = el.dataset.v; repRefresh(); };
ACT['rep-src'] = el => { V.rep.src = el.dataset.v; repRefresh(); };
ACT['rep-clear'] = () => { V.rep = { q: '', type: 'All', src: 'All', sort: V.rep.sort }; paint(false); };

/* ---------- Upload report (Firebase Storage + Firestore metadata) ---------- */
const upErr = (k, m) => { const e = $('#up-' + k + '-m'); if (e) e.innerHTML = m ? `<div class="err">${icon('alert', 'sm')}<span>${esc(m)}</span></div>` : ''; const i = $('#up-' + k); if (i) i.setAttribute('aria-invalid', m ? 'true' : 'false'); };
ACT.upload = () => {
  V.up = { file: null, dataUrl: null }; V.upTypeSet = false;
  const today = new Date().toISOString().slice(0, 10);
  openOverlay(dlg('Upload a report', `<form id="upForm" data-form="upload" novalidate class="stack" style="gap:12px">
    <div><div class="lbl" style="margin-bottom:4px">File</div><div id="upBox">${dropHtml()}</div><div id="up-file-m"></div></div>
    <div class="split">${fieldHtml({ id: 'up-title', label: 'Report title', req: true, attrs: 'maxlength="80" data-input="upTitle" placeholder="For example, Lipid profile"' })}
    ${fieldHtml({ id: 'up-type', label: 'Type', opts: REPORT_CATS, hint: 'Sorted for you from the title and file name. Change it if it is wrong.', attrs: 'data-change="upType"' })}</div>
    <div class="split">${fieldHtml({ id: 'up-provider', label: 'Lab or doctor', attrs: 'placeholder="Where it came from"' })}${fieldHtml({ id: 'up-date', label: 'Report date', type: 'date', value: today, req: true, attrs: `max="${today}"` })}</div>
    ${fieldHtml({ id: 'up-notes', label: 'Notes (optional)', area: true, attrs: 'maxlength="300"' })}
    <div id="upProg" hidden><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i style="width:0"></i></div><p class="faint" style="font-size:12px;margin-top:4px">Uploading to secure storage…</p></div><div id="upFail"></div></form>`,
    `<button class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit" form="upForm" id="upGo">${icon('upload', 'sm')} Upload report</button>`));
};
const dropHtml = () => { const f = V.up && V.up.file; return f ? `<div class="row between card flat" style="padding:10px 12px"><div class="row nw">${icon(f.type && f.type.startsWith('image') ? 'image' : 'file')}<div><strong>${esc(f.name)}</strong><div class="faint" style="font-size:12px">${sizeStr(f.size)}</div></div></div><button type="button" class="btn ghost sm" data-act="up-clear">Remove</button></div>` : `<label class="drop" for="upFile">${icon('upload', 'lg')}<strong>Drop a file here or choose one</strong><span class="faint" style="font-size:12px">PDF, JPG or PNG · up to 10 MB</span><input type="file" id="upFile" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" data-change="upFile" class="sr"></label>`; };
CHG.upFile = el => el.files[0] && pickFile(el.files[0]);
ACT['up-clear'] = () => { V.up.file = null; V.up.dataUrl = null; $('#upBox').innerHTML = dropHtml(); upErr('file', ''); };
function pickFile(f) {
  if (!V.up) return;
  if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) return upErr('file', 'This file type is not supported. Choose a PDF, JPG or PNG.');
  if (f.size > 10 * 1048576) return upErr('file', `This file is ${(f.size / 1048576).toFixed(1)} MB and the limit is 10 MB. Export a smaller scan or compress the PDF, then choose it again.`);
  upErr('file', ''); V.up.file = f; $('#upBox').innerHTML = dropHtml(); { const t = $('#up-type'); if (t && !V.upTypeSet) t.value = guessCat(($('#up-title') || {}).value + ' ' + f.name); }
  const t = $('#up-title'); if (t && !t.value) t.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  if (/^image\//.test(f.type)) { const fr = new FileReader(); fr.onload = () => { V.up.dataUrl = fr.result; }; fr.readAsDataURL(f); }
}
FRM.upload = async (form, e) => {
  const v = id => $('#up-' + id).value.trim(); let bad = false;
  upErr('file', ''); upErr('title', ''); upErr('date', '');
  if (!V.up.file) { upErr('file', 'Choose a PDF, JPG or PNG file to upload.'); bad = true; }
  if (!v('title')) { upErr('title', 'Enter a title so you can find this report later.'); bad = true; }
  if (!v('date') || new Date(v('date')).getTime() > Date.now() + D) { upErr('date', 'Enter the date printed on the report. It cannot be in the future.'); bad = true; }
  if (bad) { const f = $('#upForm [aria-invalid="true"]'); f && f.focus(); return; }
  $('#upFail').innerHTML = ''; $('#upProg').hidden = false; const bar = $('#upProg .prog'); let pct = 0;
  const set = n => { pct = n; bar.firstElementChild.style.width = n + '%'; bar.setAttribute('aria-valuenow', n); };
  const go_ = $('#upGo'); go_.disabled = true;
  for (const n of [18, 41, 66]) { set(n); await sleep(260); }
  try {
    await api(() => {
      const id = uid('r'), f = V.up.file, isImg = /^image\//.test(f.type);
      DB.reports[id] = { id, patientId: ME.patient, title: v('title'), type: v('type'), provider: v('provider') || 'Self uploaded', date: new Date(v('date')).getTime(), uploadedAt: Date.now(), source: 'patient', fileName: f.name, fileType: isImg ? f.type : 'application/pdf', size: f.size, notes: v('notes'), upload: true, dataUrl: isImg ? V.up.dataUrl : null };
      logAudit(meP().name, 'patient', 'uploaded', `Uploaded report “${v('title')}”`, ME.patient);
    }, 500);
    set(100); await sleep(250); closeOverlay(); toast('Report uploaded and added to your library'); V.rep.q = ''; V.rep.type = 'All'; V.rep.src = 'All'; renderChrome(); paint(false);
  } catch (err) { set(0); $('#upProg').hidden = true; go_.disabled = false; $('#upFail').innerHTML = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>Upload failed</strong><br>${esc(err.message)}<br><button type="button" class="btn sm" style="margin-top:8px" onclick="document.getElementById('upForm').requestSubmit()">${icon('refresh', 'sm')} Retry upload</button></div></div>`; }
};

/* ---------- Share wizard (creates grant + shared case for the receptionist) ---------- */
ACT['share-new'] = el => {
  V.sh = { step: 1, hosp: el.dataset.doc ? DOCTORS[el.dataset.doc].hospitalId : 'All', doc: el.dataset.doc || 'd1', reps: new Set(el.dataset.rep ? [el.dataset.rep] : []), convs: new Set(el.dataset.conv ? [el.dataset.conv] : []), concern: '', expires: 'Until I revoke', err: '' };
  if (el.dataset.rep) V.sh.step = 1; renderShare(true);
};
function renderShare(open) {
  const s = V.sh, d = DOCTORS[s.doc], reps = myReports().sort((a, b) => b.date - a.date), convs = myConvs().filter(c => c.status === 'completed');
  const stepsInd = `<div class="step-ind">Step <b>${s.step}</b> of 3 · ${['Who and why', 'What to share', 'Review'][s.step - 1]}</div>`;
  let body, foot;
  if (s.step === 1) {
    body = `${stepsInd}<div class="field"><label for="shHosp">Hospital</label><select id="shHosp" class="input" data-change="shHosp"><option value="All">All hospitals</option>${Object.values(HOSPITALS).map(h => `<option value="${h.id}" ${s.hosp === h.id ? 'selected' : ''}>${esc(h.name)} · ${esc(h.city)}</option>`).join('')}</select></div><fieldset style="border:0;padding:0;margin:0;max-height:240px;overflow:auto" class="tlist"><legend class="lbl" style="margin-bottom:6px">Share with</legend>${Object.values(DOCTORS).filter(x => !s.hosp || s.hosp === 'All' || x.hospitalId === s.hosp).map(x => `<label class="opt"><input type="radio" name="shDoc" value="${x.id}" data-change="shDoc" ${s.doc === x.id ? 'checked' : ''}>${avatar(x.name, 'sm')}<span class="grow"><strong>${esc(x.name)}</strong> <span class="muted">· ${esc(x.spec)}</span><br><span class="faint" style="font-size:12px">${esc(HOSPITALS[x.hospitalId].name)}</span></span></label>`).join('')}</fieldset>
    ${fieldHtml({ id: 'shConcern', label: 'Reason for the visit', area: true, value: s.concern, hint: 'The reception team and doctor will see this note.', attrs: 'data-input="shConcern" maxlength="200" placeholder="For example, tired for two weeks and short of breath on stairs"' })}`;
    foot = `<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="sh-next">Next ${icon('chevR', 'sm')}</button>`;
  } else if (s.step === 2) {
    body = `${stepsInd}${s.err ? `<div class="alert a-crit" role="alert">${icon('alert')}<div>${esc(s.err)}</div></div>` : ''}<div><div class="lbl" style="margin-bottom:6px">Reports</div><div class="tlist">${reps.map(r => `<label class="opt"><input type="checkbox" data-change="shRep" value="${r.id}" ${s.reps.has(r.id) ? 'checked' : ''}><span class="grow"><strong>${esc(r.title)}</strong><br><span class="faint" style="font-size:12px">${esc(r.type)} · ${esc(r.provider)} · ${fmtS(r.date)}</span></span></label>`).join('') || '<p class="muted">No reports to share yet.</p>'}</div></div>
    <div><div class="lbl" style="margin-bottom:6px">Conversations</div><div class="tlist">${convs.map(c => `<label class="opt"><input type="checkbox" data-change="shConv" value="${c.id}" ${s.convs.has(c.id) ? 'checked' : ''}><span class="grow"><strong>${esc(c.title)}</strong><br><span class="faint" style="font-size:12px">${fmtDT(c.startedAt)} · AI summary and full transcript</span></span></label>`).join('') || '<p class="muted">No completed conversations.</p>'}</div></div>`;
    foot = `<button class="btn" data-act="sh-back">${icon('chevL', 'sm')} Back</button><button class="btn primary" data-act="sh-next">Review ${icon('chevR', 'sm')}</button>`;
  } else if (s.step === 3) {
    body = `${stepsInd}<div class="card flat"><dl class="kv"><dt>Recipient</dt><dd><strong>${esc(d.name)}</strong>, ${esc(d.spec)}<br>${esc(HOSPITALS[d.hospitalId].name)}</dd><dt>Reason</dt><dd>${esc(s.concern || 'Not provided')}</dd><dt>Reports</dt><dd>${[...s.reps].map(i => esc(DB.reports[i].title)).join('<br>') || 'None'}</dd><dt>Conversations</dt><dd>${[...s.convs].map(i => esc(DB.conversations[i].title)).join('<br>') || 'None'}</dd></dl></div>
    ${fieldHtml({ id: 'shExp', label: 'Access lasts', opts: ['Until I revoke', '7 days', '30 days'], value: s.expires, attrs: 'data-change="shExp"' })}
    <div class="alert a-info">${icon('shield')}<div class="ink">They only see what you picked here. You can revoke at any time from Access &amp; revocation, and the change is recorded in your access history.</div></div><div id="shFail"></div>`;
    foot = `<button class="btn" data-act="sh-back">${icon('chevL', 'sm')} Back</button><button class="btn primary" data-act="sh-go" id="shGo">${icon('share', 'sm')} Share with ${esc(d.name.split(' ')[1] ? d.name : d.name)}</button>`;
  } else {
    body = `<div class="alert a-good">${icon('check')}<div class="ink"><strong>Shared.</strong> ${esc(d.name)}'s reception team at ${esc(HOSPITALS[d.hospitalId].name)} now has this case in their queue. You will see its progress on your overview.</div></div>${stepper('shared')}`;
    foot = `<button class="btn" data-act="close">Done</button><button class="btn primary" data-act="sh-track">Track case</button>`;
  }
  const html = dlg(s.step === 4 ? 'Records shared' : 'Share your records', body, foot);
  if (open) openOverlay(html, { cls: 'wide' }); else $('#overlay .dlg').innerHTML = html;
  const f = $('#overlay .body input:checked, #overlay .body textarea'); if (!open && f && s.step === 1) f.focus();
}
CHG.shHosp = el => { V.sh.hosp = el.value; const f = Object.values(DOCTORS).find(d => el.value === 'All' || d.hospitalId === el.value); if (f && el.value !== 'All' && DOCTORS[V.sh.doc].hospitalId !== el.value) V.sh.doc = f.id; renderShare(); const x = $('#shHosp'); x && x.focus(); };
CHG.shDoc = el => { V.sh.doc = el.value; }; INP.shConcern = el => { V.sh.concern = el.value; }; CHG.shExp = el => { V.sh.expires = el.value; };
CHG.shRep = el => { el.checked ? V.sh.reps.add(el.value) : V.sh.reps.delete(el.value); }; CHG.shConv = el => { el.checked ? V.sh.convs.add(el.value) : V.sh.convs.delete(el.value); };
ACT['sh-back'] = () => { V.sh.step--; V.sh.err = ''; renderShare(); };
ACT['sh-next'] = () => { const s = V.sh; if (s.step === 2 && !s.reps.size && !s.convs.size) { s.err = 'Choose at least one report or conversation to share.'; renderShare(); return; } s.err = ''; s.step++; renderShare(); };
ACT['sh-track'] = () => { closeOverlay(); go('patient', 'overview'); };
ACT['sh-go'] = async el => {
  const s = V.sh, d = DOCTORS[s.doc];
  await busy(el, async () => {
    try {
      await api(() => {
        const cid = uid('c'), gid = uid('g'), days = s.expires === '7 days' ? 7 : s.expires === '30 days' ? 30 : 0;
        DB.cases[cid] = { id: cid, patientId: ME.patient, hospitalId: d.hospitalId, doctorId: d.id, status: 'shared', reportIds: [...s.reps], conversationIds: [...s.convs], concern: s.concern, sharedAt: Date.now(), token: null, grantId: gid, visitId: null, aiReportId: null, jobId: null };
        DB.accessGrants[gid] = { id: gid, patientId: ME.patient, caseId: cid, hospitalId: d.hospitalId, doctorId: d.id, reportIds: [...s.reps], conversationIds: [...s.convs], status: 'active', grantedAt: Date.now(), revokedAt: null, expires: s.expires };
        logAudit(meP().name, 'patient', 'granted', `Shared ${plural(s.reps.size, 'report')} and ${plural(s.convs.size, 'conversation')} with ${d.name}, ${HOSPITALS[d.hospitalId].name}`, ME.patient);
      }, 900);
      s.step = 4; renderShare(); renderChrome(); if (S.page !== 'overview' || S.role !== 'patient') paint(false);
    } catch (err) { $('#shFail').innerHTML = `<div class="alert a-crit" role="alert">${icon('alert')}<div><strong>Sharing failed</strong><br>${esc(err.message)}</div></div>`; }
  });
};

/* ---------- Sharing & access ---------- */
ACT.revoke = el => {
  const g = DB.accessGrants[el.dataset.id], d = DOCTORS[g.doctorId];
  confirmDlg({ title: 'Revoke access?', danger: true, ok: 'Revoke access', body: `${esc(d.name)} at ${esc(HOSPITALS[g.hospitalId].name)} will immediately lose access to ${plural(g.reportIds.length, 'report')} and ${plural(g.conversationIds.length, 'conversation')}. Vitals and notes the hospital already recorded stay in their medical record.`,
    onOk: async () => { await api(() => { g.status = 'revoked'; g.revokedAt = Date.now(); const c = DB.cases[g.caseId]; if (c && c.status === 'shared') c.status = 'revoked'; if (c) c.revokedAt = g.revokedAt; logAudit(meP().name, 'patient', 'revoked', `Revoked access for ${d.name}, ${HOSPITALS[g.hospitalId].name}`, ME.patient); }, 600); toast('Access revoked. They can no longer see these records.'); renderChrome(); paint(false); } });
};

/* ---------- Conversations (placeholder for the ZeptAI bot) ---------- */
const VOICE_SAMPLES = ['I have had a sore throat and a mild fever since yesterday.', 'It started suddenly yesterday evening.', 'About five out of ten.', 'Some cough and body ache, no breathlessness.', 'I take an iron tablet daily. I am allergic to penicillin.', 'That is all for now.'];
const turnsOf = id => list('turns').filter(t => t.conversationId === id).sort((a, b) => a.at - b.at);
function transcriptHtml(id, q = '', who = 'Patient') {
  return turnsOf(id).map(t => `<div class="msg ${t.role}"><div class="who">${t.role === 'bot' ? 'ZeptAI' : who}${t.via === 'voice' && t.role === 'me' ? ' ' + icon('mic', 'sm') : ''}</div>${hl(t.text, q)}</div>`).join('');
}
function addTurn(cid, role, text) { const id = uid('t'); DB.turns[id] = { id, conversationId: cid, role, text, at: Date.now(), via: V.chat ? V.chat.mode : 'text' }; return DB.turns[id]; }
VIEW['patient/conversations'] = () => {
  const convs = myConvs();
  return pageHead('Conversations', 'Tell ZeptAI what is going on. It prepares a summary your doctor can read in seconds.')
    + `<div class="grid g-main"><section class="card" id="chatCard">${chatHtml()}</section><section class="card" style="align-self:start"><h2 style="margin-bottom:8px">History</h2><div class="list">${convs.map(c => `<button class="li-btn" data-act="open-conv" data-id="${c.id}"><span class="avatar sm">${icon(c.mode === 'voice' ? 'mic' : 'chat', 'sm')}</span><span class="grow"><span class="t">${esc(c.title)}</span><br><span class="sub faint" style="font-size:12px">${fmtDT(c.startedAt)} · ${c.mode === 'voice' ? 'Voice' : 'Text'}${c.status !== 'completed' ? ' · in progress' : ''}</span></span>${icon('chevR', 'sm')}</button>`).join('') || '<p class="muted">No conversations yet.</p>'}</div></section></div>`;
};
HOOK['patient/conversations'] = () => { const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; };
V.mode = 'text';
function chatHtml() {
  const c = V.chat;
  if (!c) return `<h2 style="margin-bottom:4px">Start a conversation</h2><p class="muted" style="margin-bottom:12px">Choose how you want to talk. You can switch any time.</p>
    <div class="seg" role="group" aria-label="Conversation mode"><button data-act="mode" data-v="text" aria-pressed="${V.mode === 'text'}">${icon('chat', 'sm')} Text</button><button data-act="mode" data-v="voice" aria-pressed="${V.mode === 'voice'}">${icon('mic', 'sm')} Voice</button></div>
    <div class="alert a-ai" style="margin:14px 0">${icon('sparkle')}<div class="ink">This is a placeholder. The real ZeptAI bot and ElevenLabs voice connect here later, and everything below is saved in the same structure.</div></div>
    <button class="btn primary" data-act="start-chat-go">${icon(V.mode === 'voice' ? 'mic' : 'chat', 'sm')} Start ${V.mode} conversation</button>`;
  if (c.done) { const cv = DB.conversations[c.id], sm = cv.summary; return `<div class="ch"><h2 class="grow">Summary for your doctor</h2>${badge('good', 'Saved', 'check')}</div>
    <dl class="kv" style="margin:10px 0"><dt>Main problem</dt><dd>${esc(sm.chiefComplaint)}</dd><dt>Duration</dt><dd>${esc(sm.duration)}</dd><dt>Severity</dt><dd>${esc(sm.severity)} / 10</dd><dt>Symptoms</dt><dd>${sm.symptoms.map(x => `<span class="tag">${esc(x)}</span>`).join(' ') || '—'}</dd><dt>Medicines</dt><dd>${esc(sm.medications)}</dd></dl>
    ${sm.redFlags.length ? `<div class="alert a-warn">${icon('flag')}<div class="ink"><strong>Flagged for your doctor:</strong> ${sm.redFlags.map(esc).join(', ')}. If this feels like an emergency, call your local emergency number now.</div></div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn primary" data-act="share-new" data-conv="${c.id}">${icon('share', 'sm')} Include in a shared case</button><button class="btn" data-act="chat-new">New conversation</button></div>`; }
  const turns = turnsOf(c.id), pat = turns.filter(t => t.role === 'me').length, step = Math.min(pat, 5);
  return `<div class="ch"><h2 class="grow">${c.mode === 'voice' ? 'Voice' : 'Text'} conversation</h2><div class="seg" role="group" aria-label="Mode"><button data-act="chat-mode" data-v="text" aria-pressed="${c.mode === 'text'}">${icon('chat', 'sm')}</button><button data-act="chat-mode" data-v="voice" aria-pressed="${c.mode === 'voice'}">${icon('mic', 'sm')}</button></div></div>
  <div class="msgs" id="msgs" role="log" aria-live="polite" style="margin:10px 0">${turns.map(t => `<div class="msg ${t.role}"><div class="who">${t.role === 'bot' ? 'ZeptAI' : 'You'}${t.via === 'voice' && t.role === 'me' ? ' ' + icon('mic', 'sm') : ''}</div>${esc(t.text)}${t.failed ? `<div style="margin-top:4px">${badge('crit', 'Not saved', 'alert')} <button class="btn sm" data-act="turn-retry" data-id="${t.id}">Retry</button></div>` : ''}</div>`).join('')}${c.typing ? '<div class="msg bot"><span class="typing" aria-label="ZeptAI is typing"><i></i><i></i><i></i></span></div>' : ''}</div>
  ${c.mode === 'voice' ? `<div class="stack" style="align-items:center;gap:8px"><div class="wave" style="${c.listening ? '' : 'visibility:hidden'}" aria-hidden="true">${'<i></i>'.repeat(14).replace(/<i><\/i>/g, (m, i) => `<i style="animation-delay:${(Math.random() * .6).toFixed(2)}s"></i>`)}</div><button class="btn primary" data-act="speak" ${c.listening || c.typing ? 'disabled' : ''} aria-label="Tap to speak">${icon('mic')} ${c.listening ? 'Listening…' : 'Tap to speak'}</button><p class="faint" style="font-size:12px;text-align:center">Voice demo: no microphone is used. A sample answer is entered for you.</p></div>`
    : `<form data-form="chat" class="row nw" style="align-items:flex-end"><div class="field" style="flex:1"><label class="sr" for="chatIn">Your message</label><input id="chatIn" class="input" autocomplete="off" placeholder="Type your answer" ${c.typing ? 'disabled' : ''}></div><button class="btn primary" ${c.typing ? 'disabled' : ''}>${icon('send', 'sm')} Send</button></form>
    <div class="chips" style="margin-top:8px" aria-label="Quick replies"><span class="faint" style="font-size:12px;align-self:center">Quick reply:</span>${[VOICE_SAMPLES[step]].map(x => `<button class="chip" data-act="quick" data-v="${esc(x)}">${esc(x.length > 46 ? x.slice(0, 44) + '…' : x)}</button>`).join('')}</div>`}
  <div class="row between" style="margin-top:12px"><span class="faint" style="font-size:12px">Everything is saved as you go.</span><button class="btn" data-act="chat-end" ${pat < 2 ? 'disabled' : ''}>${icon('check', 'sm')} End and summarise</button></div>`;
}
const chatRefresh = () => { const c = $('#chatCard'); if (!c) return; c.innerHTML = chatHtml(); const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; const i = $('#chatIn'); if (i && !V.chat.typing) i.focus(); };
ACT.mode = el => { V.mode = el.dataset.v; chatRefresh(); };
ACT['start-chat'] = () => { go('patient', 'conversations'); };
ACT['start-chat-go'] = () => {
  const id = uid('cv'); DB.conversations[id] = { id, patientId: ME.patient, mode: V.mode, startedAt: Date.now(), endedAt: null, status: 'active', title: 'New conversation', tags: [], summary: null };
  V.chat = { id, mode: V.mode, typing: false, listening: false, done: false }; addTurn(id, 'bot', BOT_FLOW[0].q); chatRefresh();
};
ACT['chat-new'] = () => { V.chat = null; chatRefresh(); };
ACT['chat-mode'] = el => { V.chat.mode = el.dataset.v; DB.conversations[V.chat.id].mode = el.dataset.v; chatRefresh(); };
async function sendMsg(text, via) {
  const c = V.chat; if (!c || c.typing || !text.trim()) return;
  const turn = addTurn(c.id, 'me', text.trim()); turn.via = via || c.mode; c.typing = true; chatRefresh();
  api(() => 0, 350).catch(() => { turn.failed = true; if (V.chat) chatRefresh(); });
  await sleep(1000); const n = turnsOf(c.id).filter(t => t.role === 'me').length;
  addTurn(c.id, 'bot', BOT_FLOW[Math.min(n, 5)].q); c.typing = false; if (V.chat === c && S.page === 'conversations') chatRefresh();
}
FRM.chat = f => { const i = $('#chatIn'); const t = i.value; i.value = ''; sendMsg(t, 'text'); };
ACT.quick = el => sendMsg(el.dataset.v, 'text');
ACT.speak = async () => { const c = V.chat; c.listening = true; chatRefresh(); await sleep(1500); c.listening = false; const n = turnsOf(c.id).filter(t => t.role === 'me').length; await sendMsg(VOICE_SAMPLES[Math.min(n, 5)], 'voice'); };
ACT['turn-retry'] = async el => { const t = DB.turns[el.dataset.id]; try { await api(() => { t.failed = false; }, 400); toast('Message saved'); } catch (e) { toast(e.message, 'crit'); } chatRefresh(); };
ACT['chat-end'] = async el => {
  const c = V.chat, ts = turnsOf(c.id).filter(t => t.role === 'me').map(t => t.text), all = ts.join(' ').toLowerCase();
  await busy(el, async () => { try { await api(() => {
    const tags = TAGWORDS.filter(([, re]) => re.test(all)).map(x => x[0]), red = RED.filter(([re]) => re.test(all)).map(x => x[1]), sev = (ts[2] || '').match(/\b(10|[1-9])\b/);
    const word = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }[((ts[2] || '').toLowerCase().match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/) || [])[1]];
    const cv = DB.conversations[c.id]; cv.status = 'completed'; cv.endedAt = Date.now(); cv.title = ts[0].length > 70 ? ts[0].slice(0, 68) + '…' : ts[0]; cv.tags = tags;
    cv.summary = { chiefComplaint: ts[0], duration: ts[1] || 'Not stated', severity: sev ? sev[1] : word || '—', symptoms: tags, medications: ts[4] || 'Not stated', redFlags: red };
    c.done = true; logAudit(meP().name, 'patient', 'saved', 'Saved a ZeptAI conversation and summary', ME.patient);
  }, 800); } catch (e) { toast(e.message, 'crit'); return; } }); chatRefresh(); renderChrome();
};
ACT['open-conv'] = el => {
  const c = DB.conversations[el.dataset.id], sm = c.summary;
  openOverlay(dlg(esc(c.title), `<div class="row">${badge('neu', c.mode === 'voice' ? 'Voice' : 'Text', c.mode === 'voice' ? 'mic' : 'chat')}<span class="muted">${fmtDT(c.startedAt)}</span></div>
    ${sm ? `<div class="card flat"><h3 style="margin-bottom:6px">AI summary</h3><dl class="kv"><dt>Duration</dt><dd>${esc(sm.duration)}</dd><dt>Severity</dt><dd>${esc(sm.severity)} / 10</dd><dt>Symptoms</dt><dd>${sm.symptoms.map(x => `<span class="tag">${esc(x)}</span>`).join(' ') || '—'}</dd><dt>Medicines</dt><dd>${esc(sm.medications)}</dd></dl>${sm.redFlags.length ? `<div class="alert a-warn" style="margin-top:8px">${icon('flag')}<div class="ink">${sm.redFlags.map(esc).join(', ')}</div></div>` : ''}</div>` : '<p class="muted">This conversation has no summary yet.</p>'}
    <h3>Transcript</h3><div class="msgs" style="max-height:none">${transcriptHtml(c.id, '', 'You')}</div>`,
    `<button class="btn" data-act="close">Close</button>${c.status === 'completed' ? `<button class="btn primary" data-act="share-new" data-conv="${c.id}">${icon('share', 'sm')} Share this conversation</button>` : ''}`), { drawer: true });
};

/* ---------- Profile ---------- */
V.pf = { edit: false, err: {} };
const PF = [['name', 'Full name', 'text', true], ['age', 'Age', 'number', true], ['sex', 'Sex', 'sel'], ['phone', 'Phone', 'tel', true], ['email', 'Email', 'email', true], ['blood', 'Blood group', 'sel'], ['heightCm', 'Height', 'number', false, 'cm'], ['weightKg', 'Weight', 'number', false, 'kg'], ['allergies', 'Allergies', 'text'], ['conditions', 'Existing conditions', 'text'], ['medications', 'Current medicines', 'text'], ['emergencyName', 'Emergency contact', 'text'], ['emergencyPhone', 'Emergency phone', 'tel']];
VIEW['patient/profile'] = () => {
  const p = meP(), d_ = V.pf.edit && V.pf.draft ? V.pf.draft : p, e = V.pf.edit, er = V.pf.err, filled = PF.filter(([k]) => String(p[k] ?? '').trim()).length, pct = Math.round(filled / PF.length * 100), b = bmiOf(p.heightCm, p.weightKg);
  const sel = { sex: ['Female', 'Male', 'Other'], blood: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] };
  return pageHead('Profile', 'Doctors only see these details through a case you share.', e ? '' : `<button class="btn primary" data-act="pf-edit">${icon('edit', 'sm')} Edit profile</button>`)
    + `<div class="grid g-main"><section class="card">${e ? `<form data-form="profile" novalidate><div class="grid g2">${PF.map(([k, l, t, req, u]) => fieldHtml({ id: 'pf-' + k, label: l, type: t === 'sel' ? 'text' : t, value: d_[k], req, unit: u, error: er[k], opts: sel[k], attrs: t === 'number' ? 'inputmode="decimal"' : '' })).join('')}</div><div class="row" style="margin-top:16px"><button class="btn primary" type="submit" id="pfSave">Save changes</button><button type="button" class="btn" data-act="pf-cancel">Cancel</button></div></form>`
    : `<div class="row nw" style="margin-bottom:14px">${avatar(p.name, 'lg')}<div><h2 style="font-size:18px">${esc(p.name)}</h2><span class="muted">${p.age} years · ${esc(p.sex)} · Blood group ${esc(p.blood)}</span></div></div><dl class="kv" style="gap:9px 18px">${PF.slice(3).map(([k, l, , , u]) => `<dt>${l}</dt><dd>${esc(p[k] || '—')}${u && p[k] ? ' ' + u : ''}</dd>`).join('')}<dt>BMI</dt><dd class="mono">${b || '—'}${b ? ` <span class="faint">(${b < 18.5 ? 'low' : b < 25 ? 'normal' : b < 30 ? 'above normal' : 'high'})</span>` : ''}</dd></dl>`}</section>
    <div class="stack"><section class="card"><h2 style="margin-bottom:8px">Profile completeness</h2><div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Profile completeness"><i style="width:${pct}%"></i></div><p class="muted" style="margin-top:6px">${pct}% complete. ${pct < 100 ? 'Add the missing fields so doctors have the full picture.' : 'Everything is filled in.'}</p></section>
    <section class="card"><h2 style="margin-bottom:8px">Privacy</h2><p class="muted">Hospitals can't browse your profile. A doctor sees it only while you have an active share, and not after you revoke.</p></section></div></div>`;
};
ACT['pf-edit'] = () => { V.pf = { edit: true, err: {} }; paint(false); }; ACT['pf-cancel'] = () => { V.pf = { edit: false, err: {} }; paint(false); };
FRM.profile = async (f) => {
  const g = k => $('#pf-' + k).value.trim(), er = {};
  if (!g('name')) er.name = 'Enter your full name.';
  if (!(+g('age') >= 0 && +g('age') <= 120) || !g('age')) er.age = 'Enter an age between 0 and 120.';
  if (!/^[+\d][\d\s-]{7,16}$/.test(g('phone'))) er.phone = 'Enter a phone number with 8–15 digits, for example +91 98450 11223.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g('email'))) er.email = 'Enter an email like name@example.com.';
  if (g('heightCm') && !(+g('heightCm') >= 50 && +g('heightCm') <= 250)) er.heightCm = 'Height must be between 50 and 250 cm.';
  if (g('weightKg') && !(+g('weightKg') >= 2 && +g('weightKg') <= 350)) er.weightKg = 'Weight must be between 2 and 350 kg.';
  if (Object.keys(er).length) { V.pf.err = er; const draft = {}; PF.forEach(([k]) => draft[k] = g(k)); V.pf.draft = draft; paint(false); const first = $('[aria-invalid="true"]'); first && first.focus(); return; }
  await busy($('#pfSave'), async () => { try { await api(() => { PF.forEach(([k, , t]) => meP()[k] = t === 'number' ? +g(k) || '' : g(k)); }, 700); V.pf = { edit: false, err: {} }; toast('Profile saved'); paint(false); renderChrome(); } catch (e) { toast(e.message, 'crit'); } });
};

INP.upTitle = el => { const t = $('#up-type'); if (t && !V.upTypeSet) { const g = guessCat(el.value + ' ' + (V.up && V.up.file ? V.up.file.name : '')); t.value = g; } };
CHG.upType = () => { V.upTypeSet = true; };
