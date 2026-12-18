// Role-scoped data for the web app. Every collection is built on the server from the same access rules as the API:
// a role only receives what it is allowed to see. Shapes follow the front end's data model (ids are strings, times are ms).
import { q, J } from './db.js';
import { LIVE } from './access.js';
import { getSummary, turnsOf } from './intake.js';
import { latestSubmitted, draftOf, vitalsHistory } from './vitals.js';
import { flagsOf } from './flags.js';
import { reportsOfVisit, listReports } from './reports.js';
import { profileForStaff, getProfile } from './profile.js';
import { getBriefing, refreshIfInputsChanged, historyFor, flags as vitalFlags } from './briefing.js';
import { prescriptionsOf, prescriptionsForPatient } from './prescriptions.js';
import { listMeds } from './meds.js';
import { myAppointments, hospitalAppointments, doctorAppointments, takenSlots } from './appointments.js';
import { staffPeople } from './staff.js';
import { adminHospitals } from './directory.js';
import { sttProvider } from './speech.js';
import { photoUrl, patientPhotoUrl } from './photos.js';
import { authorizedPreviousVisits } from './access.js';
import { llmMode, llmProvider, botMode } from './llm.js';

const S = (n) => (n == null ? null : String(n));
const ms = (iso) => (iso ? Date.parse(iso) : null);
const HOSP_STATUS = { awaiting_checkin: 'shared', awaiting_vitals: 'checked_in', briefing_pending: 'ai_processing', briefing_failed: 'ai_failed', ready_for_doctor: 'ready_for_doctor', in_consult: 'ready_for_doctor', completed: 'reviewed' };
const slotText = (v) => (v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v));

export function directoryData() {
  const hospitals = {}, doctors = {};
  for (const h of q.all('SELECT h.id,h.name,h.city,i.phone,i.hours,i.address,i.tags FROM hospitals h LEFT JOIN hospital_info i ON i.hospital_id=h.id ORDER BY h.name'))
    hospitals[h.id] = { id: S(h.id), name: h.name, city: h.city || '', area: h.address || '', phone: h.phone || '', hours: h.hours || '', tags: J(h.tags) || [] };
  for (const d of q.all("SELECT u.id,u.name,u.hospital_id,i.specialty FROM users u LEFT JOIN user_info i ON i.user_id=u.id WHERE u.role='doctor' AND u.status='active' ORDER BY u.name"))
    doctors[d.id] = { id: S(d.id), name: d.name, spec: d.specialty || 'General Physician', hospitalId: S(d.hospital_id), photoUrl: photoUrl(d.id) };
  return { hospitals, doctors };
}

const vitalsOut = (visitId, v) => v && ({ id: 'vv' + visitId, caseId: S(visitId), patientId: S(q.get('SELECT patient_id p FROM visits WHERE id=?', visitId)?.p), at: ms(v.measuredAt), revision: v.revision, notes: v.notes || '', nurseId: S(v.nurseId),
  vitals: { heightCm: v.values.heightCm, weightKg: v.values.weightKg, sys: v.values.systolic, dia: v.values.diastolic, pulse: v.values.pulse, temp: v.values.tempC, spo2: v.values.spo2 ?? '', sugar: v.values.glucoseMgDl, sugarType: v.values.glucoseType || 'Random',
    bmi: v.values.heightCm && v.values.weightKg ? +(v.values.weightKg / ((v.values.heightCm / 100) ** 2)).toFixed(1) : null } });

// A conversation's summary in the shape the screens use. Unknown / not asked stay separate from denied.
function summaryOut(visit) {
  const s = getSummary(visit.id); if (!s) return null;
  const it = s.content?.items || {};
  const one = (k) => (it[k]?.status === 'answered' ? slotText(it[k].value) : it[k]?.status === 'denied' ? 'None reported' : 'Not asked');
  const sym = it.symptoms?.status === 'answered' ? (Array.isArray(it.symptoms.value) ? it.symptoms.value : [String(it.symptoms.value)]) : [];
  return { status: s.status, error: s.error, generatedAt: ms(s.generatedAt), provider: s.provider, items: it, missing: s.content?.missing || [], denied: s.content?.denied || [], note: s.content?.note || '',
    chiefComplaint: one('complaint'), duration: one('duration'), symptoms: sym, history: one('history'), medications: one('medications'), allergies: one('allergies'), redFlags: flagsOf(visit.id).map((f) => f.flag) };
}
const convOut = (v, withSummary = true) => {
  const sm = withSummary ? summaryOut(v) : null;
  return { id: S(v.id), patientId: S(v.patient_id), mode: v.mode, startedAt: ms(v.created_at), endedAt: sm ? ms(sm.generatedAt) || ms(v.created_at) : null, status: v.status === 'intake' ? 'active' : 'completed', title: v.title || 'Conversation',
    tags: sm?.symptoms || [], summary: sm && sm.status === 'ready' ? sm : null, summaryStatus: sm?.status || null, summaryError: sm?.error || null, kind: v.intake_kind };
};
const turnsOut = (v) => turnsOf(v.id).map((t) => ({ id: `t${v.id}-${t.seq}`, conversationId: S(v.id), seq: t.seq, role: t.role === 'patient' ? 'me' : 'bot', text: t.text, at: ms(t.created_at), via: v.mode }));

const grantRow = (visitId) => q.get('SELECT * FROM grants WHERE visit_id=? ORDER BY id DESC', visitId);
const grantLive = (g) => !!g && g.active === 1 && (!g.expires_at || g.expires_at > new Date().toISOString());
const expLabel = (g) => (g.expires_at ? 'Until ' + new Date(g.expires_at).toISOString().slice(0, 10) : 'Until revoked');

function caseOut(v, role) {
  const g = grantRow(v.id), live = grantLive(g);
  const b = ['briefing_pending', 'briefing_failed', 'ready_for_doctor', 'in_consult', 'completed'].includes(v.status) ? q.get('SELECT version,status FROM briefings WHERE visit_id=? ORDER BY version DESC', v.id) : null;
  let status = HOSP_STATUS[v.status] || 'shared'; if (v.status === 'awaiting_checkin' && !live) status = 'revoked';
  const reportIds = q.all('SELECT report_id FROM visit_reports WHERE visit_id=?', v.id).map((r) => S(r.report_id));
  return { id: S(v.id), patientId: S(v.patient_id), hospitalId: S(v.hospital_id), doctorId: S(v.doctor_id), nurseId: S(v.nurse_id), status, rawStatus: v.status, inConsult: v.status === 'in_consult', reportIds,
    conversationIds: v.intake_kind === 'chat' ? [S(role === 'patient' ? (v.source_visit_id ?? v.id) : v.id)] : [], concern: v.concern || '', sharedAt: ms(v.shared_at || v.created_at), token: v.token, grantId: S(g?.id), accessLive: live,
    checkedInAt: ms(v.arrived_at), reviewedAt: ms(v.completed_at), revokedAt: g && !live ? ms(g.revoked_at || g.expires_at) : null, visitId: latestSubmitted(v.id) ? 'vv' + v.id : null,
    aiReportId: b && b.status !== 'failed' ? 'b' + v.id : null, jobId: ['briefing_pending', 'briefing_failed'].includes(v.status) ? 'j' + v.id : null, briefingVersion: b?.version ?? null, intakeKind: v.intake_kind };
}

// Briefing in the shape the doctor workspace uses. No risk score is produced: flags are plain comparisons with typical ranges.
function briefOut(v, br) {
  if (!br || br.status === 'failed' || br.status === 'processing') return null;
  const c = br.content || {}; const fl = [];
  for (const r of c.redFlags || []) fl.push({ sev: 'crit', text: `${r} mentioned in the conversation`, src: 'Conversation' });
  for (const f of c.vitals?.flags || []) fl.push({ sev: 'warn', text: `${f.label}: ${f.value} ${f.unit || ''}`.trim(), src: 'Vitals' });
  const recs = []; let n = 0; const R = (t) => recs.push({ id: `r${v.id}-${++n}`, text: t });
  const hit = (k) => (c.vitals?.flags || []).some((f) => f.key === k);
  if (hit('systolic') || hit('diastolic')) R('Repeat blood pressure after five minutes of rest');
  if (hit('spo2')) R('Reassess breathing and repeat oxygen saturation');
  if (hit('tempC')) R('Look for symptoms or signs of infection');
  if (hit('pulse')) R('Check pulse rhythm and rate');
  if (hit('glucoseMgDl')) R('Review recent glucose readings and medicines');
  if ((c.missingInformation || []).length) R('Ask about what the patient was not asked: ' + c.missingInformation.join(', '));
  if (!recs.length) R('No measurement is outside the typical range. Continue with the routine consultation.');
  return { id: 'b' + v.id, caseId: S(v.id), patientId: S(v.patient_id), generatedAt: ms(br.generatedAt), version: br.version, stale: br.status === 'stale', provider: br.provider, headline: c.headline, summary: c.narrative || c.headline, flags: fl, recs,
    missing: c.missingInformation || [], history: c.historyHighlights || [], dropped: c.droppedSources || [], reportRefs: c.reportReferences || [], disclaimer: c.disclaimer, bmi: c.bmi,
    sources: { reports: (c.reportReferences || []).length, conversations: v.intake_kind === 'chat' ? 1 : 0, visits: 1 + (c.historyHighlights || []).length } };
}

function rxOut(p) {
  return { id: S(p.id), patientId: S(p.patientId), doctorId: S(p.doctorId), hospitalId: S(p.hospitalId), caseId: S(p.visitId), at: ms(p.createdAt), diagnosis: p.diagnosis, findings: p.findings || '', advice: p.advice || '', followUp: ms(p.followUp),
    reportId: 'rx' + p.id, doctorName: p.doctor, hospitalName: p.hospital, items: p.items.map((i) => ({ drug: i.drug, dose: i.dose, freq: i.freq, days: i.days })) };
}
const rxReport = (px) => ({ id: 'rx' + px.id, patientId: px.patientId, source: 'hospital', title: 'Prescription — ' + px.diagnosis, type: 'Prescription', provider: `${px.doctorName}, ${px.hospitalName}`, date: px.at, uploadedAt: px.at, fileType: 'application/pdf', size: 90000, fileName: `prescription_${px.id}.pdf`, body: { kind: 'rx', px: px.id } });
const reportOut = (r, pid) => ({ id: S(r.id), patientId: S(pid), source: 'patient', title: r.title || r.name, type: r.category || 'Other', provider: r.provider || 'Self uploaded', date: ms(r.date || r.uploadedAt), uploadedAt: ms(r.uploadedAt), fileType: r.mime, fileName: r.name, size: r.size, body: null });

const apptOut = (a) => ({ id: S(a.id), patientId: S(a.patientId), doctorId: S(a.doctorId), hospitalId: S(a.hospitalId), at: ms(a.startsAt), type: a.type, reason: a.reason, status: a.status, caseId: S(a.visitId), response: a.response || '', patientName: a.patientName });

function inquiriesOut(rows) {
  return rows.map((i) => { const msgs = q.all('SELECT m.id,m.sender_role role,m.text,m.created_at at,u.name by_ FROM inquiry_messages m JOIN users u ON u.id=m.sender_id WHERE m.inquiry_id=? ORDER BY m.id', i.id);
    const first = msgs[0]; return { id: S(i.id), patientId: S(i.patientId ?? q.get('SELECT patient_id p FROM inquiries WHERE id=?', i.id).p), hospitalId: S(i.hospitalId), doctorId: null, topic: i.subject, message: first?.text || '', at: ms(first?.at || i.createdAt), status: i.status,
      replies: msgs.slice(1).map((m) => ({ by: m.by_, role: m.role, text: m.text, at: ms(m.at) })), patientUnread: !!i.patientUnread, staffUnread: !!i.staffUnread, patientName: i.patientName }; });
}
const INQ = `SELECT i.id, i.subject, i.status, i.created_at createdAt, i.patient_id patientId, i.patient_unread patientUnread, i.staff_unread staffUnread, i.hospital_id hospitalId, p.name patientName FROM inquiries i JOIN patients p ON p.id=i.patient_id`;

// --- access history ---
const VERB = { 'share.grant': 'granted', 'share.revoke': 'revoked', 'visit.view': 'viewed', 'report.download': 'viewed', 'report.upload': 'uploaded', 'report.delete': 'deleted', 'intake.summary_ready': 'saved', 'appointment.request': 'booked', 'appointment.cancel': 'cancelled', 'appointment.reschedule': 'rescheduled', 'inquiry.start': 'messaged', 'profile.update': 'updated', 'prescription.add': 'prescribed', 'reception.checkin': 'checked in', 'vitals.submit': 'measured' };
function auditOut(rows, { forAdmin = false } = {}) {
  return rows.map((a) => { const d = J(a.detail) || {};
    const hosp = a.hospital || (d.hospitalId ? q.get('SELECT name FROM hospitals WHERE id=?', d.hospitalId)?.name : '') || ''; const who = forAdmin && a.role === 'patient' ? 'Patient #' + a.patientId : a.who || 'System';
    const text = { 'share.grant': `Shared ${d.reports ?? 0} report(s) with ${hosp || 'a hospital'}`, 'share.revoke': `Access ended${hosp ? ' for ' + hosp : ''}`, 'visit.view': `${hosp || 'Hospital staff'} opened the shared records`, 'report.download': 'Opened a shared report', 'report.upload': 'Uploaded a report',
      'intake.summary_ready': 'Saved a ZeptAI conversation and summary', 'appointment.request': 'Requested an appointment', 'appointment.cancel': 'Cancelled an appointment', 'inquiry.start': 'Sent a message to a hospital', 'profile.update': 'Updated the profile', 'prescription.add': 'Issued a prescription', 'reception.checkin': 'Checked the patient in', 'vitals.submit': 'Recorded vitals',
      'staff.approve': 'Approved a staff account', 'staff.reject': 'Rejected a staff account', 'staff.request': 'Requested a staff account', 'hospital.add': 'Added a hospital', 'hospital.update': 'Updated a hospital', 'login': 'Signed in', 'consult.start': 'Started a consultation', 'consult.complete': 'Completed a consultation', 'note.add': 'Added a clinical note', 'briefing.ready': 'Briefing saved' }[a.action] || a.action;
    return { id: 'a' + a.id, at: ms(a.at), who, role: a.role || 'system', action: VERB[a.action] || a.action.replace('.', ' '), raw: a.action, detail: text, pid: S(a.patientId), caseId: S(a.visit_id) }; });
}
const AUD = `SELECT a.id,a.at,a.action,a.detail,a.visit_id,u.name who,u.role role,h.name hospital,v.patient_id patientId FROM audit a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN hospitals h ON h.id=u.hospital_id LEFT JOIN visits v ON v.id=a.visit_id`;

function patientMin(p) { return { photoUrl: patientPhotoUrl(p.id), id: S(p.id), name: p.name, age: p.age ?? '', sex: p.sex || '', blood: '', heightCm: '', weightKg: '', allergies: '', conditions: '', medications: '', phone: '', email: '', emergencyName: '', emergencyPhone: '' }; }

// ---------------------------------------------------------------- bundle per role
export async function bundleFor(user) {
  const dir = directoryData();
  const out = { me: { id: S(user.id), role: user.role, name: user.name, email: user.email, hospitalId: S(user.hospitalId), photoUrl: photoUrl(user.id) }, mode: llmMode(), provider: llmProvider(), bot: botMode(), stt: sttProvider(), now: Date.now(), ...dir,
    patients: {}, reports: {}, conversations: {}, turns: {}, accessGrants: {}, cases: {}, visits: {}, aiReports: {}, doctorNotes: {}, prescriptions: {}, appointments: {}, inquiries: {}, meds: {}, audit: [], nurses: {}, accounts: {}, taken: {} };
  const put = (k, o) => { out[k][o.id] = o; };
  for (const d of Object.values(dir.doctors)) out.taken[d.id] = takenSlots(Number(d.id));

  if (user.role === 'patient') {
    out.me.patientId = S(user.patientId);
    const prof = getProfile(user); out.patients[prof.id] = { ...prof, id: S(prof.id) };
    const rx = prescriptionsForPatient(user.patientId).map(rxOut);
    for (const r of listReports(user.patientId)) put('reports', reportOut(r, user.patientId));
    for (const px of rx) { put('prescriptions', px); put('reports', rxReport(px)); }
    const all = q.all('SELECT * FROM visits WHERE patient_id=? ORDER BY id', user.patientId);
    for (const v of all) {
      if (v.intake_kind === 'chat' && v.source_visit_id == null) { put('conversations', convOut(v)); for (const t of turnsOut(v)) out.turns[t.id] = t; }
      if (v.hospital_id != null) {
        put('cases', caseOut(v, 'patient'));
        const g = grantRow(v.id); const c = out.cases[v.id];
        if (g) { const live = grantLive(g); put('accessGrants', { id: S(g.id), patientId: S(user.patientId), caseId: S(v.id), hospitalId: S(g.hospital_id), doctorId: S(g.doctor_id), reportIds: c.reportIds, conversationIds: c.conversationIds, status: live ? 'active' : (g.active ? 'expired' : 'revoked'), grantedAt: ms(g.created_at), revokedAt: live ? null : ms(g.revoked_at || g.expires_at), expires: expLabel(g) }); }
        const vt = latestSubmitted(v.id); if (vt) put('visits', vitalsOut(v.id, vt));
        const doc = q.get('SELECT n.* FROM doctor_notes n WHERE n.visit_id=? ORDER BY n.id', v.id); // the patient sees nothing of the notes
        void doc;
      }
    }
    for (const a of myAppointments(user)) put('appointments', apptOut(a));
    for (const i of inquiriesOut(q.all(INQ + ' WHERE i.patient_id=? ORDER BY i.updated_at DESC', user.patientId))) put('inquiries', i);
    for (const m of listMeds(user.patientId)) put('meds', { ...m, id: S(m.id), patientId: S(user.patientId) });
    out.audit = auditOut(q.all(AUD + ` WHERE (v.patient_id=? AND a.action IN('share.grant','share.revoke','visit.view','report.download','reception.checkin','vitals.submit')) OR (a.user_id=? AND a.action IN('report.upload','intake.summary_ready','appointment.request','appointment.cancel','appointment.reschedule','inquiry.start','profile.update')) ORDER BY a.id DESC LIMIT 200`, user.patientId, user.id));
    return out;
  }

  if (user.role === 'receptionist') {
    out.me.hospitalId = S(user.hospitalId);
    for (const n of q.all("SELECT id,name FROM users WHERE role='nurse' AND hospital_id=? AND status='active'", user.hospitalId)) out.nurses[n.id] = { id: S(n.id), name: n.name, hospitalId: S(user.hospitalId), photoUrl: photoUrl(n.id) };
    const rows = q.all(`SELECT v.* FROM visits v WHERE v.hospital_id=? AND v.status NOT IN('intake','intake_complete') ORDER BY v.id DESC LIMIT 300`, user.hospitalId);
    for (const v of rows) {
      const live = grantLive(grantRow(v.id)); const p = q.get('SELECT id,name,age,sex FROM patients WHERE id=?', v.patient_id);
      const c = caseOut(v, 'receptionist');
      if (!live) { // access revoked: nothing identifying, nothing clinical
        if (['completed'].includes(v.status)) continue;
        put('cases', { ...c, patientId: 'x' + v.id, concern: '', reportIds: [], conversationIds: [], status: v.status === 'awaiting_checkin' ? 'revoked' : c.status, revokedLocked: true });
        out.patients['x' + v.id] = { ...patientMin({ id: 'x' + v.id, name: 'Patient (access revoked)' }), id: 'x' + v.id }; continue;
      }
      c.reportIds = []; c.conversationIds = []; put('cases', c); out.patients[p.id] = patientMin(p);
    }
    for (const a of hospitalAppointments(user)) { put('appointments', apptOut(a)); out.patients[a.patientId] ||= patientMin({ id: a.patientId, name: a.patientName }); }
    for (const i of inquiriesOut(q.all(INQ + " WHERE i.hospital_id=? ORDER BY i.status='closed', i.updated_at DESC LIMIT 200", user.hospitalId))) { put('inquiries', i); out.patients[i.patientId] ||= patientMin({ id: i.patientId, name: i.patientName }); }
    out.audit = auditOut(q.all(AUD + ' WHERE u.hospital_id=? AND a.action IN(\'reception.checkin\',\'appointment.confirm\',\'appointment.decline\',\'inquiry.reply\') ORDER BY a.id DESC LIMIT 100', user.hospitalId));
    return out;
  }

  if (user.role === 'nurse') {
    const rows = q.all(`SELECT v.* FROM visits v WHERE v.nurse_id=? AND v.hospital_id=? AND v.status IN('awaiting_vitals','briefing_pending','briefing_failed','ready_for_doctor','in_consult','completed') AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND ${LIVE}) ORDER BY v.arrived_at DESC LIMIT 200`, user.id, user.hospitalId);
    for (const v of rows) {
      const p = q.get('SELECT id,name,age,sex FROM patients WHERE id=?', v.patient_id); out.patients[p.id] = patientMin(p);
      const c = caseOut(v, 'nurse'); c.reportIds = []; put('cases', c); // the nurse sees the initial summary, not the patient's files
      if (v.intake_kind === 'chat') put('conversations', convOut(v));
      const vt = latestSubmitted(v.id); if (vt) put('visits', vitalsOut(v.id, vt));
      const dr = draftOf(v.id); if (dr) c.draft = { values: dr.values, measuredAt: ms(dr.measuredAt), notes: dr.notes || '' };
      c.revisions = vitalsHistory(v.id).length; c.flagCount = flagsOf(v.id).length; c.flagLabels = flagsOf(v.id).map((f) => f.flag);
      if (v.status === 'briefing_failed') { const b = getBriefing(v.id); c.jobError = b?.error || 'The briefing could not be generated.'; }
    }
    return out;
  }

  if (user.role === 'doctor') {
    out.me.doctorId = S(user.id);
    out.accounts[user.id] = { id: S(user.id), name: user.name, role: 'doctor', hospitalId: S(user.hospitalId), doctorId: S(user.id) };
    const rows = q.all(`SELECT v.* FROM visits v WHERE v.doctor_id=? AND v.hospital_id=? AND v.status IN('awaiting_vitals','briefing_pending','briefing_failed','ready_for_doctor','in_consult','completed') AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND ${LIVE}) ORDER BY v.id DESC LIMIT 200`, user.id, user.hospitalId);
    const seenPrev = new Set();
    for (const v of rows) {
      if (['awaiting_vitals', 'briefing_pending', 'briefing_failed'].includes(v.status)) { // not ready: the doctor sees that the patient is coming, no clinical content
        const p0 = q.get('SELECT id,name,age,sex FROM patients WHERE id=?', v.patient_id); out.patients[p0.id] = patientMin(p0); const c0 = caseOut(v, 'doctor'); c0.reportIds = []; put('cases', c0); continue;
      }
      let br = getBriefing(v.id);
      if (['ready_for_doctor', 'in_consult'].includes(v.status)) { br = await refreshIfInputsChanged(v); }
      const fresh = q.get('SELECT * FROM visits WHERE id=?', v.id);
      const p = q.get('SELECT id,name,age,sex FROM patients WHERE id=?', v.patient_id); const prof = profileForStaff(v.patient_id);
      out.patients[p.id] = { ...patientMin(p), ...Object.fromEntries(Object.entries(prof || {}).filter(([, x]) => x != null && x !== '')), id: S(p.id), name: p.name, age: p.age ?? prof?.age ?? '', sex: p.sex || prof?.sex || '', blood: prof?.blood || 'Not recorded', allergies: prof?.allergies || 'Not recorded', conditions: prof?.conditions || 'Not recorded', medications: prof?.medications || 'None recorded' };
      const c = caseOut(fresh, 'doctor'); put('cases', c);
      if (v.intake_kind === 'chat') { put('conversations', convOut(fresh)); for (const t of turnsOut(fresh)) out.turns[t.id] = t; }
      const vt = latestSubmitted(v.id); if (vt) put('visits', vitalsOut(v.id, vt));
      const b = briefOut(fresh, br); if (b) put('aiReports', b); else if (br?.status === 'failed') c.jobError = br.error;
      c.flagLabels = flagsOf(v.id).map((f) => f.flag);
      for (const r of reportsOfVisit(v.id)) { const ro = reportOut({ ...r, mime: r.mime }, v.patient_id); ro.caseId = S(v.id); put('reports', ro); }
      for (const n of q.all('SELECT * FROM doctor_notes WHERE visit_id=? AND doctor_id=? ORDER BY id', v.id, user.id)) put('doctorNotes', { id: S(n.id), caseId: S(v.id), doctorId: S(user.id), at: ms(n.updated_at), diagnosis: n.diagnosis || '', text: n.text });
      for (const px of prescriptionsOf(v.id).map(rxOut)) { put('prescriptions', px); put('reports', rxReport(px)); }
      // earlier visits of the SAME patient (by id), only where the patient's share to this hospital is still live
      for (const pv of authorizedPreviousVisits(fresh, user.hospitalId)) {
        if (seenPrev.has(pv.id) || out.cases[pv.id]) continue; seenPrev.add(pv.id);
        const pc = caseOut(pv, 'doctor'); pc.history = true; put('cases', pc);
        if (pv.intake_kind === 'chat') { put('conversations', convOut(pv)); for (const t of turnsOut(pv)) out.turns[t.id] = t; }
        const pvt = latestSubmitted(pv.id); if (pvt) put('visits', vitalsOut(pv.id, pvt));
        for (const n of q.all('SELECT * FROM doctor_notes WHERE visit_id=? ORDER BY id', pv.id)) put('doctorNotes', { id: S(n.id), caseId: S(pv.id), doctorId: S(n.doctor_id), at: ms(n.updated_at), diagnosis: n.diagnosis || '', text: n.text });
        for (const r of reportsOfVisit(pv.id)) { const ro = reportOut(r, pv.patient_id); ro.caseId = S(pv.id); put('reports', ro); }
        for (const px of prescriptionsOf(pv.id).map(rxOut)) { put('prescriptions', px); put('reports', rxReport(px)); }
      }
    }
    for (const a of doctorAppointments(user)) { put('appointments', apptOut(a)); out.patients[a.patientId] ||= patientMin({ id: a.patientId, name: a.patientName }); }
    return out;
  }

  // administrator: operations only. No patient names, no clinical content.
  const people = staffPeople();
  for (const u of people) out.accounts[u.id] = { id: S(u.id), name: u.name, email: u.email, role: u.role, status: u.status, hospitalId: S(u.hospitalId), spec: u.specialty || '', createdAt: ms(u.createdAt), photoUrl: photoUrl(u.id) };
  out.adminHospitals = adminHospitals().map((h) => ({ ...h, id: S(h.id) }));
  out.patientCount = q.get("SELECT COUNT(*) n FROM users WHERE role='patient'").n;
  for (const v of q.all(`SELECT v.id,v.status,v.created_at,v.hospital_id,v.doctor_id,v.nurse_id,v.token,v.patient_id,v.shared_at,v.arrived_at,v.completed_at FROM visits v WHERE v.hospital_id IS NOT NULL AND v.status NOT IN('intake','intake_complete') ORDER BY v.id DESC LIMIT 300`)) {
    const g = grantRow(v.id); put('cases', { id: S(v.id), patientId: 'Patient #' + v.patient_id, hospitalId: S(v.hospital_id), doctorId: S(v.doctor_id), nurseId: S(v.nurse_id), status: v.status === 'awaiting_checkin' && !grantLive(g) ? 'revoked' : (HOSP_STATUS[v.status] || 'shared'), token: v.token, sharedAt: ms(v.shared_at || v.created_at), checkedInAt: ms(v.arrived_at), reviewedAt: ms(v.completed_at), accessLive: grantLive(g), reportIds: [], conversationIds: [] });
  }
  out.audit = auditOut(q.all(AUD + ' ORDER BY a.id DESC LIMIT 300'), { forAdmin: true });
  return out;
}
