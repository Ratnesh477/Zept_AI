// Central authorization. Every API route that touches a visit goes through visitFor().
// Unauthorized users get 404 (not 403) so visit IDs cannot be probed.
import { q } from './db.js';
import { HttpError } from './auth.js';
export const LIVE = "g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

export const activeGrant = (visitId, hospitalId) =>
  q.get("SELECT * FROM grants g WHERE g.visit_id=? AND g.hospital_id=? AND "+LIVE+" ORDER BY g.id DESC", visitId, hospitalId);

export function visitFor(user, visitId, { need = 'view' } = {}) {
  const v = q.get('SELECT * FROM visits WHERE id=?', visitId);
  const nf = () => new HttpError(404, 'Visit not found');
  if (!v) throw nf();
  let ok = false;
  switch (user.role) {
    case 'patient': ok = v.patient_id === user.patientId; break;
    case 'receptionist': ok = v.hospital_id === user.hospitalId && !!activeGrant(v.id, v.hospital_id); break;
    case 'nurse': ok = v.hospital_id === user.hospitalId && v.nurse_id === user.id && !!activeGrant(v.id, v.hospital_id); break;
    case 'doctor': ok = v.hospital_id === user.hospitalId && v.doctor_id === user.id && !!activeGrant(v.id, v.hospital_id); break;
    default: ok = false; // admin manages accounts/audit, not clinical content
  }
  if (!ok) throw nf();
  const allowed = { view: 1, patient_write: user.role === 'patient', vitals_write: user.role === 'nurse', notes_write: user.role === 'doctor', reception: user.role === 'receptionist' };
  if (!allowed[need]) throw new HttpError(403, 'Your role cannot do this on a visit');
  return v;
}

// Previous visits of the SAME patientId (never by name), excluding the current visit, only where the patient's
// sharing grant to this doctor's hospital is still active.
export function authorizedPreviousVisits(visit, doctorHospitalId) {
  return q.all(
    `SELECT v.* FROM visits v WHERE v.patient_id=? AND v.id<>? AND v.created_at<? AND EXISTS
       (SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.hospital_id=? AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')))
     ORDER BY v.created_at DESC`, visit.patient_id, visit.id, visit.created_at, doctorHospitalId);
}
