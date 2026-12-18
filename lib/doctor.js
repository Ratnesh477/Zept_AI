import { q, tx, now, J, audit } from './db.js';
import { HttpError } from './auth.js';
import { getSummary, turnsOf } from './intake.js';
import { latestSubmitted, vitalsHistory, draftOf } from './vitals.js';
import { flagsOf } from './flags.js';
import { prescriptionsOf } from './prescriptions.js';
import { reportsOfVisit } from './reports.js';
import { profileForStaff } from './profile.js';
import { refreshIfInputsChanged, historyFor, getBriefing } from './briefing.js';

export const doctorQueue = (user) =>
  q.all(`SELECT v.id, v.status, v.arrived_at, p.name patient_name, p.dob, (SELECT COUNT(*) FROM visit_flags f WHERE f.visit_id=v.id) flag_count FROM visits v JOIN patients p ON p.id=v.patient_id
          WHERE v.doctor_id=? AND v.hospital_id=? AND (v.status IN('ready_for_doctor','in_consult','briefing_pending','briefing_failed','awaiting_vitals') OR (v.status='completed' AND datetime(v.completed_at) > datetime('now','-7 days')))
            AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.hospital_id=v.hospital_id AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))
          ORDER BY v.arrived_at`, user.id, user.hospitalId);

export const nurseQueue = (user) =>
  q.all(`SELECT v.id, v.status, v.arrived_at, p.name patient_name, p.dob, (SELECT COUNT(*) FROM visit_flags f WHERE f.visit_id=v.id) flag_count FROM visits v JOIN patients p ON p.id=v.patient_id
          WHERE v.nurse_id=? AND v.hospital_id=? AND v.status IN('awaiting_vitals','briefing_pending','briefing_failed','ready_for_doctor')
            AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.hospital_id=v.hospital_id AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))
          ORDER BY v.arrived_at`, user.id, user.hospitalId);

const header = (v) => {
  const p = q.get('SELECT id,name,dob,sex FROM patients WHERE id=?', v.patient_id);
  const h = q.get('SELECT id,name FROM hospitals WHERE id=?', v.hospital_id);
  return { id: v.id, status: v.status, createdAt: v.created_at, arrivedAt: v.arrived_at, completedAt: v.completed_at, patient: p, hospital: h,
    doctor: v.doctor_id ? q.get('SELECT id,name FROM users WHERE id=?', v.doctor_id) : null, nurse: v.nurse_id ? q.get('SELECT id,name FROM users WHERE id=?', v.nurse_id) : null };
};
export const reviewOf = (visitId) => { const r = q.get('SELECT r.briefing_version,r.briefing_status,r.reviewed_at,u.name doctor FROM reviews r JOIN users u ON u.id=r.doctor_id WHERE r.visit_id=?', visitId); return r ? { briefingVersion: r.briefing_version, briefingStatus: r.briefing_status, reviewedAt: r.reviewed_at, doctor: r.doctor } : null; };
const notesOf = (visitId, doctorId) => q.all('SELECT id,text,diagnosis,created_at,updated_at FROM doctor_notes WHERE visit_id=? AND doctor_id=? ORDER BY id', visitId, doctorId);

export async function viewVisit(user, visit) {
  const base = header(visit);
  // record that staff opened this visit (at most once per user and visit every 10 minutes) so patients can see who looked
  if (['receptionist', 'nurse', 'doctor'].includes(user.role) && !q.get("SELECT 1 x FROM audit WHERE user_id=? AND visit_id=? AND action='visit.view' AND at > ?", user.id, visit.id, new Date(Date.now() - 6e5).toISOString())) audit(user.id, 'visit.view', visit.id);
  const summary = getSummary(visit.id);
  switch (user.role) {
    case 'patient':
      return { ...base, intake: { turns: turnsOf(visit.id), summary }, vitals: latestSubmitted(visit.id), prescriptions: prescriptionsOf(visit.id), reports: reportsOfVisit(visit.id), shared: !!q.get('SELECT 1 x FROM grants WHERE visit_id=? AND active=1', visit.id) };
    case 'receptionist':
      return { ...base, complaint: summary?.content?.items?.complaint?.value ?? null };
    case 'nurse':
      return { ...base, flags: flagsOf(visit.id), reports: reportsOfVisit(visit.id), initialSummary: summary, vitals: { latest: latestSubmitted(visit.id), draft: draftOf(visit.id), revisions: vitalsHistory(visit.id) } };
    case 'doctor': {
      const briefing = ['awaiting_vitals', 'intake_complete', 'awaiting_checkin'].includes(visit.status) ? getBriefing(visit.id) : await refreshIfInputsChanged(visit);
      const fresh = q.get('SELECT status FROM visits WHERE id=?', visit.id).status;
      return { ...base, status: fresh, initialSummary: summary, transcript: turnsOf(visit.id), vitals: { latest: latestSubmitted(visit.id), revisions: vitalsHistory(visit.id) },
        briefing, history: historyFor(visit, user.hospitalId), notes: notesOf(visit.id, user.id), review: reviewOf(visit.id), flags: flagsOf(visit.id), prescriptions: prescriptionsOf(visit.id), reports: reportsOfVisit(visit.id), patientProfile: profileForStaff(visit.patient_id), reportReferences: [] };
    }
  }
}

export function startConsult(user, visit) {
  if (visit.status === 'in_consult') return { ok: true };
  if (visit.status !== 'ready_for_doctor') throw new HttpError(409, 'The briefing is not ready for this visit');
  q.run("UPDATE visits SET status='in_consult' WHERE id=?", visit.id); audit(user.id, 'consult.start', visit.id); return { ok: true };
}
export function addNote(user, visit, { text, diagnosis }) {
  if (!['ready_for_doctor', 'in_consult'].includes(visit.status)) throw new HttpError(409, 'Notes can be added while the consultation is open');
  text = (text || '').trim(); if (!text || text.length > 5000) throw new HttpError(400, 'Note must be 1-5000 characters');
  const r = q.run('INSERT INTO doctor_notes(visit_id,doctor_id,text,diagnosis,created_at,updated_at) VALUES(?,?,?,?,?,?)', visit.id, user.id, text, String(diagnosis || '').trim().slice(0, 200) || null, now(), now());
  audit(user.id, 'note.add', visit.id); return { id: Number(r.lastInsertRowid) };
}
export function editNote(user, visit, noteId, { text, diagnosis }) {
  text = (text || '').trim(); if (!text || text.length > 5000) throw new HttpError(400, 'Note must be 1-5000 characters');
  const r = q.run('UPDATE doctor_notes SET text=?, diagnosis=?, updated_at=? WHERE id=? AND visit_id=? AND doctor_id=?', text, String(diagnosis || '').trim().slice(0, 200) || null, now(), noteId, visit.id, user.id);
  if (!r.changes) throw new HttpError(404, 'Note not found'); return { ok: true };
}
export function completeConsult(user, visit) {
  if (visit.status !== 'in_consult') throw new HttpError(409, 'Start the consultation first');
  const b = q.get('SELECT version,status FROM briefings WHERE visit_id=? ORDER BY version DESC', visit.id);
  tx(() => {
    q.run("UPDATE visits SET status='completed', completed_at=? WHERE id=?", now(), visit.id);
    q.run("UPDATE appointments SET status='completed', updated_at=? WHERE visit_id=? AND status='confirmed'", now(), visit.id);
    q.run('INSERT OR REPLACE INTO reviews(visit_id,doctor_id,briefing_version,briefing_status,reviewed_at) VALUES(?,?,?,?,?)', visit.id, user.id, b?.version ?? null, b?.status ?? null, now());
  });
  audit(user.id, 'consult.complete', visit.id, { briefingVersion: b?.version ?? null }); return { ok: true };
}
