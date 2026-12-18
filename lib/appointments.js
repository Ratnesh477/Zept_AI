import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
import { shareCase, getSummary } from './intake.js';
const reqText = (v, max, f) => { v = (v ?? '').toString().trim(); if (!v) throw new HttpError(422, `${f} is required`, { errors: { [f]: 'Required' } }); if (v.length > max) throw new HttpError(422, `${f} is too long`, { errors: { [f]: `At most ${max} characters` } }); return v; };
const SELECT = `SELECT a.id, a.starts_at startsAt, a.reason, a.status, a.type, a.visit_id visitId, a.response, a.created_at createdAt, a.patient_id patientId, p.name patientName,
  h.id hospitalId, h.name hospital, d.id doctorId, d.name doctor FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN users d ON d.id=a.doctor_id`;
function slot(startsAt) {
  const t = new Date(startsAt); if (!startsAt || Number.isNaN(+t)) throw new HttpError(422, 'Choose a date and time', { errors: { startsAt: 'Required' } });
  if (t.getTime() < Date.now() + 30 * 6e4) throw new HttpError(422, 'Choose a time at least 30 minutes from now', { errors: { startsAt: 'Pick a future time' } });
  if (t.getTime() > Date.now() + 180 * 864e5) throw new HttpError(422, 'Appointments can be booked up to 180 days ahead', { errors: { startsAt: 'Too far ahead' } });
  return t.toISOString();
}
const doctorOk = (hospitalId, doctorId) => { if (doctorId == null) return null; const d = q.get("SELECT id FROM users WHERE id=? AND role='doctor' AND hospital_id=?", Number(doctorId), hospitalId); if (!d) throw new HttpError(422, 'Choose a doctor from this hospital', { errors: { doctorId: 'Not at this hospital' } }); return d.id; };
const clash = (doctorId, startsAt, exceptId = 0) => doctorId && q.get("SELECT 1 x FROM appointments WHERE doctor_id=? AND status='confirmed' AND id<>? AND abs(strftime('%s',starts_at)-strftime('%s',?))<1800", doctorId, exceptId, startsAt);

export const myAppointments = (user) => q.all(SELECT + ' WHERE a.patient_id=? ORDER BY a.starts_at DESC', user.patientId);
export function book(user, b) {
  const hospitalId = Number(b.hospitalId); if (!q.get('SELECT 1 x FROM hospitals WHERE id=?', hospitalId)) throw new HttpError(422, 'Choose a hospital', { errors: { hospitalId: 'Required' } });
  const doctorId = doctorOk(hospitalId, b.doctorId || null), startsAt = slot(b.startsAt), reason = reqText(b.reason, 300, 'reason');
  const type = ['In-person', 'Video', 'Follow-up'].includes(b.type) ? b.type : 'In-person';
  if (doctorId && q.get("SELECT 1 x FROM appointments WHERE doctor_id=? AND status IN('requested','confirmed') AND abs(strftime('%s',starts_at)-strftime('%s',?))<1800", doctorId, startsAt)) throw new HttpError(409, 'That time was just taken. Choose another slot.');
  if (q.get("SELECT COUNT(*) n FROM appointments WHERE patient_id=? AND status IN('requested','confirmed') AND starts_at>?", user.patientId, now()).n >= 5) throw new HttpError(409, 'You already have 5 upcoming appointments');
  if (q.get("SELECT 1 x FROM appointments WHERE patient_id=? AND status IN('requested','confirmed') AND abs(strftime('%s',starts_at)-strftime('%s',?))<1800", user.patientId, startsAt)) throw new HttpError(409, 'You already have an appointment around that time');
  // Optional: the patient described the problem to ZeptAI BEFORE booking. Check it first so a bad id never leaves a half-made booking.
  let conv = null;
  if (b.conversationId != null && b.conversationId !== '') {
    if (!doctorId) throw new HttpError(422, 'Choose a doctor to share the summary with', { errors: { doctorId: 'Required' } });
    conv = q.get("SELECT * FROM visits WHERE id=? AND patient_id=? AND intake_kind='chat'", Number(b.conversationId), user.patientId);
    if (!conv) throw new HttpError(404, 'Conversation not found');
    const sm = getSummary(conv.id); if (!sm || sm.status !== 'ready') throw new HttpError(409, 'Finish the conversation and wait for its summary first');
  }
  const id = Number(q.run("INSERT INTO appointments(patient_id,hospital_id,doctor_id,starts_at,reason,status,type,created_at,updated_at) VALUES(?,?,?,?,?,'requested',?,?,?)", user.patientId, hospitalId, doctorId, startsAt, reason, type, now(), now()).lastInsertRowid);
  audit(user.id, 'appointment.request', null, { id });
  if (!conv) return { id };
  try { const sh = shareCase(user, { conversationId: conv.id, hospitalId, doctorId, concern: reason, expires: '30 days' }); q.run('UPDATE appointments SET visit_id=? WHERE id=?', sh.caseId, id); return { id, shared: true, caseId: sh.caseId }; }
  catch (e) { return { id, shared: false, shareError: e.message || 'The summary could not be shared. Share it from Conversations.' }; }
}
function mine(user, id) { const a = q.get('SELECT * FROM appointments WHERE id=? AND patient_id=?', id, user.patientId); if (!a) throw new HttpError(404, 'Appointment not found'); return a; }
export function cancelByPatient(user, id) {
  const a = mine(user, id); if (!['requested', 'confirmed'].includes(a.status)) throw new HttpError(409, 'This appointment is already closed');
  q.run("UPDATE appointments SET status='cancelled', updated_at=? WHERE id=?", now(), id); audit(user.id, 'appointment.cancel', null, { id }); return { ok: true };
}
export function reschedule(user, id, b) {
  const a = mine(user, id); if (!['requested', 'confirmed'].includes(a.status)) throw new HttpError(409, 'This appointment is already closed');
  const startsAt = slot(b.startsAt);
  if (a.doctor_id && q.get("SELECT 1 x FROM appointments WHERE doctor_id=? AND id<>? AND status IN('requested','confirmed') AND abs(strftime('%s',starts_at)-strftime('%s',?))<1800", a.doctor_id, id, startsAt)) throw new HttpError(409, 'That time was just taken. Choose another slot.');
  q.run("UPDATE appointments SET starts_at=?, status='requested', response=NULL, updated_at=? WHERE id=?", startsAt, now(), id); audit(user.id, 'appointment.reschedule', null, { id }); return { ok: true };
}
// Reception: only this hospital's appointments.
export const hospitalAppointments = (user) => q.all(SELECT + " WHERE a.hospital_id=? AND (a.status IN('requested','confirmed') OR a.updated_at > ?) ORDER BY a.starts_at", user.hospitalId, new Date(Date.now() - 7 * 864e5).toISOString());
export function respond(user, id, b) {
  const a = q.get('SELECT * FROM appointments WHERE id=? AND hospital_id=?', id, user.hospitalId); if (!a) throw new HttpError(404, 'Appointment not found');
  if (!['requested', 'confirmed'].includes(a.status)) throw new HttpError(409, 'This appointment is already closed');
  const action = b.action; if (!['confirm', 'decline'].includes(action)) throw new HttpError(400, 'action must be confirm or decline');
  const note = (b.response || '').toString().trim().slice(0, 300) || null;
  if (action === 'decline') { q.run("UPDATE appointments SET status='declined', response=?, updated_at=? WHERE id=?", note, now(), id); audit(user.id, 'appointment.decline', null, { id }); return { ok: true }; }
  const doctorId = doctorOk(user.hospitalId, b.doctorId ?? a.doctor_id);
  if (!doctorId) throw new HttpError(422, 'Assign a doctor to confirm', { errors: { doctorId: 'Required' } });
  if (clash(doctorId, a.starts_at, id)) throw new HttpError(409, 'That doctor already has a confirmed appointment within 30 minutes. Choose another doctor or decline.');
  q.run("UPDATE appointments SET status='confirmed', doctor_id=?, response=?, updated_at=? WHERE id=?", doctorId, note, now(), id); audit(user.id, 'appointment.confirm', null, { id }); return { ok: true };
}
// Doctor: own confirmed upcoming appointments. Patient name and reason only; no clinical data.
// Busy times of a doctor (no identities), so the booking screen can hide taken slots.
export const takenSlots = (doctorId) => q.all("SELECT starts_at FROM appointments WHERE doctor_id=? AND status IN('requested','confirmed') AND starts_at>?", doctorId, new Date(Date.now() - 36e5).toISOString()).map((r) => r.starts_at);
export const doctorAppointments = (user) => q.all(SELECT + " WHERE a.doctor_id=? AND a.hospital_id=? AND a.status='confirmed' AND a.starts_at > ? ORDER BY a.starts_at", user.id, user.hospitalId, new Date(Date.now() - 36e5).toISOString());
