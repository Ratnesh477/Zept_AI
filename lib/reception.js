import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
import { J } from './db.js';

export function receptionQueue(user) {
  const rows = q.all(
    `SELECT v.id, v.status, v.created_at, v.arrived_at, (SELECT COUNT(*) FROM visit_flags f WHERE f.visit_id=v.id) flag_count, p.id patient_id, p.name patient_name, p.dob, d.name doctor_name, n.name nurse_name
       FROM visits v JOIN patients p ON p.id=v.patient_id
       LEFT JOIN users d ON d.id=v.doctor_id LEFT JOIN users n ON n.id=v.nurse_id
      WHERE v.hospital_id=? AND v.status NOT IN('intake','intake_complete')
        AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.hospital_id=v.hospital_id AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))
      ORDER BY v.created_at`, user.hospitalId);
  return rows.map((r) => {
    const s = q.get('SELECT content FROM summaries WHERE visit_id=? AND version=1', r.id);
    return { ...r, complaint: J(s?.content)?.items?.complaint?.value ?? null };
  });
}
export const hospitalStaff = (hospitalId) => ({
  nurses: q.all("SELECT id,name FROM users WHERE role='nurse' AND hospital_id=?", hospitalId),
  doctors: q.all("SELECT id,name FROM users WHERE role='doctor' AND hospital_id=?", hospitalId),
});

// Reception confirms patient + visit, records arrival, assigns staff, routes to awaiting-vitals.
export function checkIn(user, visit, { patientId, nurseId, doctorId, idVerified }) {
  if (visit.status !== 'awaiting_checkin') throw new HttpError(409, 'Visit is not waiting for check-in');
  if (Number(patientId) !== visit.patient_id) throw new HttpError(400, 'Patient confirmation does not match this visit');
  if (!q.get("SELECT 1 x FROM users WHERE id=? AND role='nurse' AND hospital_id=?", nurseId, visit.hospital_id)) throw new HttpError(400, 'Choose a nurse from this hospital');
  const doc = doctorId || visit.doctor_id;
  if (!doc || !q.get("SELECT 1 x FROM users WHERE id=? AND role='doctor' AND hospital_id=?", doc, visit.hospital_id)) throw new HttpError(400, 'Choose a doctor from this hospital');
  if (idVerified === false) throw new HttpError(400, 'Confirm the patient identity check first');
  const token = tx(() => {
    const n = q.get("SELECT COUNT(*) n FROM visits WHERE hospital_id=? AND token IS NOT NULL AND date(arrived_at)=date('now')", visit.hospital_id).n + 1;
    const tk = 'Q-' + String(n).padStart(3, '0');
    q.run("UPDATE visits SET status='awaiting_vitals', nurse_id=?, doctor_id=?, arrived_at=?, token=? WHERE id=? AND status='awaiting_checkin'", nurseId, doc, now(), tk, visit.id);
    audit(user.id, 'reception.checkin', visit.id, { nurseId, doctorId: doc, idVerified: idVerified === true });
    return tk;
  });
  return { ok: true, token };
}
