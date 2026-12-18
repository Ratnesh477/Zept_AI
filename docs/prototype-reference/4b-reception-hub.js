'use strict';
/* ===== Reception: appointment requests, doctors of this hospital, patient messages ===== */
const hospAppts = () => list('appointments').filter(a => a.hospitalId === S.rec);
const recName = () => ME.receptionist || (S.user && S.user.name) || 'Reception';
function hubTiles() {
  const reqs = hospAppts().filter(a => a.status === 'requested').length, msgs = list('inquiries').filter(i => i.hospitalId === S.rec && i.status === 'open').length, ds = docsOf(S.rec);
  const T = (ic, c, k, v, d, page) => `<button class="tile" style="text-align:left;cursor:pointer" data-act="rec-go" data-page="${page}"><div class="k"><span class="dotic" style="background:${c}">${icon(ic, 'sm')}</span>${k}</div><div class="v countup">${v}</div><div class="d faint">${d}</div></button>`;
  return `<div class="grid g3" style="margin-bottom:18px">${T('calendar', 'var(--c1)', 'Appointment requests', reqs, reqs ? 'waiting for you to confirm' : 'all confirmed', 'appointments')}${T('mail', 'var(--c4)', 'Open patient messages', msgs, msgs ? 'patients are waiting for a reply' : 'inbox is clear', 'inquiries')}${T('stetho', 'var(--c2)', 'Doctors at this hospital', ds.length, ds.map(d => d.name.replace('Dr. ', '')).join(', '), 'doctors')}</div>`;
}
ACT['rec-go'] = el => go('receptionist', el.dataset.page);

/* ---------- Appointments ---------- */
V.ra = { tab: 'requests', doc: 'All' };
VIEW['receptionist/appointments'] = () => {
  const f = V.ra, all = hospAppts().filter(a => f.doc === 'All' || a.doctorId === f.doc), now = Date.now();
  const sets = { requests: all.filter(a => a.status === 'requested').sort((a, b) => a.at - b.at), today: all.filter(a => a.status === 'confirmed' && sameDay(a.at, now)).sort((a, b) => a.at - b.at), upcoming: all.filter(a => a.status === 'confirmed' && a.at > now && !sameDay(a.at, now)).sort((a, b) => a.at - b.at), history: all.filter(a => a.status === 'cancelled' || a.status === 'completed' || (a.status === 'confirmed' && a.at < now && !sameDay(a.at, now))).sort((a, b) => b.at - a.at).slice(0, 30) };
  const rows = sets[f.tab];
  return pageHead('Appointments', `Visits patients booked at ${esc(HOSPITALS[S.rec].name)}. Confirm new requests so patients know they are booked.`)
    + `<div class="toolbar"><div class="tabs" style="margin:0" role="tablist" aria-label="Appointment lists">${[['requests', 'Requests'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['history', 'History']].map(([k, l]) => `<button role="tab" aria-selected="${f.tab === k}" data-act="ra-tab" data-v="${k}">${l} <span class="faint">${sets[k].length}</span></button>`).join('')}</div>
    <div class="field" style="min-width:200px"><label class="sr" for="raDoc">Doctor</label><select id="raDoc" class="input" data-change="raDoc"><option value="All">All doctors</option>${docsOf(S.rec).map(d => `<option value="${d.id}" ${f.doc === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div></div>`
    + (rows.length ? `<div class="tw"><table><caption class="sr">Appointments</caption><thead><tr><th scope="col">When</th><th scope="col">Patient</th><th scope="col">Doctor</th><th scope="col">Type</th><th scope="col">Reason</th><th scope="col">Status</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>${rows.map(a => { const p = DB.patients[a.patientId], d = DOCTORS[a.doctorId], c = list('cases').find(x => x.patientId === a.patientId && x.hospitalId === S.rec && x.doctorId === a.doctorId && x.status !== 'revoked');
      return `<tr><td class="num"><strong>${dayLabel(a.at)}</strong><div class="sub">${fmtT(a.at)}</div></td><td><div class="cell-p">${avatar(p.name)}<div><strong>${esc(p.name)}</strong><div class="sub">${p.age}${p.sex[0]} · ${esc(p.phone || 'no phone')}</div></div></div></td><td>${esc(d.name)}<div class="sub">${esc(d.spec)}</div></td><td>${badge('neu', a.type, typeIc(a.type))}</td><td style="max-width:220px">${esc(a.reason)}${c ? `<div class="sub">${badge('good', 'Records shared', 'check')}</div>` : ''}</td><td>${apptBadge(a)}</td>
      <td><div class="row nw">${a.status === 'requested' ? `<button class="btn primary sm" data-act="ra-confirm" data-id="${a.id}">${icon('check', 'sm')} Confirm</button><button class="btn danger sm" data-act="ra-decline" data-id="${a.id}">Decline</button>` : a.status === 'confirmed' && a.at > now ? `<button class="btn sm" data-act="ra-decline" data-id="${a.id}">Cancel</button>` : ''}${c ? `<button class="btn sm" data-act="open-case" data-id="${c.id}">Open case</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>`
      : empty(f.tab === 'requests' ? 'No requests waiting' : 'Nothing here', f.tab === 'requests' ? 'When a patient books a visit, it shows up here to confirm.' : 'No appointments match.', '', 'calendar'));
};
ACT['ra-tab'] = el => { V.ra.tab = el.dataset.v; paint(false); };
CHG.raDoc = el => { V.ra.doc = el.value; paint(false); };
ACT['ra-confirm'] = async el => { const a = DB.appointments[el.dataset.id]; await busy(el, async () => { await api(() => { a.status = 'confirmed'; logAudit(recName(), 'receptionist', 'confirmed', `${HOSPITALS[a.hospitalId].name} confirmed an appointment with ${DOCTORS[a.doctorId].name} on ${fmtDT(a.at)}`, a.patientId); }, 500); toast(`Confirmed ${DB.patients[a.patientId].name}, ${fmtS(a.at)} at ${fmtT(a.at)}`); renderChrome(); paint(false); }); };
ACT['ra-decline'] = el => { const a = DB.appointments[el.dataset.id], p = DB.patients[a.patientId], was = a.status === 'confirmed';
  confirmDlg({ title: was ? 'Cancel this appointment?' : 'Decline this request?', danger: true, ok: was ? 'Cancel appointment' : 'Decline request', body: `${esc(p.name)}'s ${esc(a.type.toLowerCase())} visit with ${esc(DOCTORS[a.doctorId].name)} on ${fmtD(a.at)} at ${fmtT(a.at)} will be cancelled. The patient sees it as cancelled and can book another time.`,
    onOk: async () => { await api(() => { a.status = 'cancelled'; logAudit(recName(), 'receptionist', 'cancelled', `${HOSPITALS[a.hospitalId].name} cancelled an appointment with ${DOCTORS[a.doctorId].name} on ${fmtDT(a.at)}`, a.patientId); }, 500); toast('Appointment cancelled'); renderChrome(); paint(false); } }); };

/* ---------- Doctors of this hospital ---------- */
VIEW['receptionist/doctors'] = () => {
  const ds = docsOf(S.rec), h = HOSPITALS[S.rec];
  return pageHead('Doctors', `Everyone practising at ${esc(h.name)}. Cases and visits are routed to the doctor the patient chose.`)
    + (ds.length ? `<div class="grid g3">${ds.map(d => { const cs = list('cases').filter(c => c.doctorId === d.id && c.hospitalId === S.rec), today = hospAppts().filter(a => a.doctorId === d.id && a.status === 'confirmed' && sameDay(a.at, Date.now())), nx = today.filter(a => a.at > Date.now() - 30 * 6e4).sort((a, b) => a.at - b.at)[0];
      return `<article class="card"><div class="row nw">${avatar(d.name, 'lg')}<div style="min-width:0"><strong style="font-size:17px">${esc(d.name)}</strong><div class="muted">${esc(d.spec)}</div><div class="faint" style="font-size:12px">${icon('building', 'sm')} ${esc(h.name)}</div></div></div>
      <div class="grid g3" style="gap:8px;margin:14px 0"><div class="kpi" style="padding:10px"><span class="k">Today</span><span class="v" style="font-size:22px">${today.length}</span></div><div class="kpi" style="padding:10px"><span class="k">Waiting</span><span class="v" style="font-size:22px">${cs.filter(c => ['shared', 'checked_in', 'vitals_submitted', 'ai_processing'].includes(c.status)).length}</span></div><div class="kpi" style="padding:10px"><span class="k">Ready</span><span class="v" style="font-size:22px">${cs.filter(c => c.status === 'ready_for_doctor').length}</span></div></div>
      <div class="muted" style="font-size:13px;margin-bottom:12px">${nx ? `${icon('clock', 'sm')} Next: <strong>${fmtT(nx.at)}</strong> · ${esc(DB.patients[nx.patientId].name)}` : 'No more appointments today'}</div><button class="btn sm" data-act="rec-doc-queue" data-id="${d.id}">${icon('list', 'sm')} View this doctor's cases</button></article>`; }).join('')}</div>` : empty('No doctors yet', 'Doctors who join this hospital appear here after the administrator approves them.', '', 'stetho'));
};
ACT['rec-doc-queue'] = el => { V.rq.doc = el.dataset.id; go('receptionist', 'queue'); };

/* ---------- Patient messages ---------- */
V.ri = { f: 'open', sel: null };
VIEW['receptionist/inquiries'] = () => {
  const all = list('inquiries').filter(i => i.hospitalId === S.rec).sort((a, b) => b.at - a.at), f = V.ri.f, rows = all.filter(i => f === 'all' || (f === 'open' ? i.status === 'open' : i.status === 'answered'));
  const sel = DB.inquiries[V.ri.sel] && DB.inquiries[V.ri.sel].hospitalId === S.rec ? DB.inquiries[V.ri.sel] : rows[0];
  const th = i => { const p = DB.patients[i.patientId]; return `<article class="card"><div class="row nw" style="align-items:flex-start">${avatar(p.name, 'lg')}<div class="grow" style="flex:1;min-width:0"><div class="row between"><strong style="font-size:17px">${esc(p.name)}</strong>${i.status === 'answered' ? badge('good', 'Answered', 'check') : badge('warn', 'Needs reply', 'clock')}</div><div class="faint" style="font-size:12px">${esc(i.topic)} · ${ago(i.at)} · ${p.age}${p.sex[0]}${i.doctorId ? ' · for ' + esc(DOCTORS[i.doctorId].name) : ''}</div></div></div>
    <div class="thread" style="margin-top:14px"><div class="msg bot"><div class="who">${esc(p.name)}</div>${esc(i.message)}</div>${i.replies.map(r => `<div class="msg ${r.role === 'patient' ? 'bot' : 'me'}"><div class="who">${r.role === 'patient' ? esc(p.name) : esc(r.by)}</div>${esc(r.text)}</div>`).join('')}</div>
    <form data-form="inq-reply" data-id="${i.id}" novalidate style="margin-top:14px">${fieldHtml({ id: 'rp-text', label: 'Reply to ' + p.name.split(' ')[0], area: true, attrs: 'maxlength="500" placeholder="Write a reply. Do not include medical advice here."' })}<div class="row" style="margin-top:10px"><button class="btn primary" id="rpGo">${icon('send', 'sm')} Send reply</button><div class="chips">${['We have your request and will get back shortly.', 'Please call the front desk on ' + HOSPITALS[S.rec].phone + '.', 'Your appointment is confirmed.'].map(t => `<button type="button" class="chip" data-act="rp-quick" data-t="${esc(t)}">${esc(t.length > 30 ? t.slice(0, 28) + '…' : t)}</button>`).join('')}</div></div></form></article>`; };
  return pageHead('Patient messages', `Questions patients sent to ${esc(HOSPITALS[S.rec].name)} from Find care. Replies appear in their account.`)
    + `<div class="grid g-rev"><div><div class="tabs" role="tablist" aria-label="Message filter">${[['open', 'Needs reply'], ['answered', 'Answered'], ['all', 'All']].map(([k, l]) => `<button role="tab" aria-selected="${f === k}" data-act="ri-f" data-v="${k}">${l} <span class="faint">${all.filter(i => k === 'all' || (k === 'open' ? i.status === 'open' : i.status === 'answered')).length}</span></button>`).join('')}</div>
    <div class="list">${rows.length ? rows.map(i => { const p = DB.patients[i.patientId]; return `<button class="li-btn ${sel && sel.id === i.id ? 'hl' : ''}" data-act="ri-open" data-id="${i.id}">${avatar(p.name)}<span class="grow"><span class="t">${esc(p.name)}</span> <span class="faint">· ${esc(i.topic)}</span><br><span class="sub faint" style="font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(i.message)}</span></span>${i.status === 'open' ? '<span class="badge b-warn">New</span>' : ''}</button>`; }).join('') : empty('No messages', 'Nothing in this list.', '', 'mail')}</div></div>
    <div>${sel ? th(sel) : empty('Select a message', 'Pick a thread on the left to read and reply.', '', 'mail')}</div></div>`;
};
ACT['ri-f'] = el => { V.ri.f = el.dataset.v; V.ri.sel = null; paint(false); };
ACT['ri-open'] = el => { V.ri.sel = el.dataset.id; paint(false); };
ACT['rp-quick'] = el => { const t = $('#rp-text'); t.value = el.dataset.t; t.focus(); };
FRM['inq-reply'] = async f => {
  const i = DB.inquiries[f.dataset.id], t = $('#rp-text').value.trim();
  if (t.length < 3) { $('#rp-text-m').innerHTML = `<div class="err">${icon('alert', 'sm')}<span>Write a reply before sending, or pick a quick reply.</span></div>`; $('#rp-text').setAttribute('aria-invalid', 'true'); $('#rp-text').focus(); return; }
  await busy($('#rpGo'), async () => { try { await api(() => { i.replies.push({ by: recName(), role: 'receptionist', text: t, at: Date.now() }); i.status = 'answered'; i.patientUnread = true; logAudit(recName(), 'receptionist', 'replied', `${HOSPITALS[i.hospitalId].name} replied to a patient message`, i.patientId); }, 600); toast('Reply sent to ' + DB.patients[i.patientId].name); V.ri.sel = i.id; renderChrome(); paint(false); } catch (e) { toast(e.message, 'crit'); } });
};
FRM_ROLE['inq-reply'] = 'receptionist'; ['ra-confirm', 'ra-decline'].forEach(k => ACT_ROLE[k] = 'receptionist');
