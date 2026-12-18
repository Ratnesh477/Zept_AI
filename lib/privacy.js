import { q } from './db.js';
import { LIVE } from './access.js';
// For the patient: where their data is shared now, and who opened it. Staff names come from the audit trail.
export function accessOverview(user) {
  const shares = q.all(`SELECT v.id visitId, v.created_at visitDate, h.name hospital, d.name doctor, g.created_at sharedAt
      FROM grants g JOIN visits v ON v.id=g.visit_id JOIN hospitals h ON h.id=g.hospital_id LEFT JOIN users d ON d.id=g.doctor_id
     WHERE g.patient_id=? AND ${LIVE} ORDER BY g.id DESC`, user.patientId);
  const views = q.all(`SELECT a.id, a.at, a.visit_id visitId, u.name who, u.role, h.name hospital FROM audit a JOIN visits v ON v.id=a.visit_id JOIN users u ON u.id=a.user_id LEFT JOIN hospitals h ON h.id=u.hospital_id
     WHERE v.patient_id=? AND a.action='visit.view' ORDER BY a.id DESC LIMIT 100`, user.patientId);
  return { shares, views };
}
