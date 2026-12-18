import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
import { profileForStaff } from './profile.js';
import { getSummary } from './intake.js';

const req = (v, max, f) => { v = (v ?? '').toString().trim(); if (!v) throw new HttpError(422, `${f} is required`, { errors: { [f]: 'Required' } }); if (v.length > max) throw new HttpError(422, `${f} is too long`, { errors: { [f]: `At most ${max} characters` } }); return v; };
// Words the patient listed as allergies (profile + intake), compared with the drug name. Informational only: a doctor can always override.
export function allergyHits(visit, drug) {
  const prof = profileForStaff(visit.patient_id)?.allergies || '';
  const it = getSummary(visit.id)?.content?.items?.allergies; const intake = it?.status === 'answered' ? (Array.isArray(it.value) ? it.value.join(' ') : String(it.value)) : '';
  const words = (prof + ' ' + intake).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && !['none', 'known', 'nill', 'allergy', 'allergies', 'drugs', 'food', 'foods', 'medicine', 'medicines', 'recorded', 'documented'].includes(w));
  const d = drug.toLowerCase(); return [...new Set(words.filter((w) => d.includes(w) || (w.includes(d.split(/\s+/)[0]) && d.length >= 4)))];
}
const itemsOf = (id) => q.all('SELECT id,drug,dose,frequency freq,days,allergy_ack ack FROM prescription_items WHERE prescription_id=? ORDER BY id', id);
const HEAD = `SELECT p.id, p.visit_id visitId, v.patient_id patientId, p.doctor_id doctorId, v.hospital_id hospitalId, p.diagnosis, p.findings, p.advice, p.follow_up_at followUp, p.created_at createdAt, u.name doctor, h.name hospital
  FROM prescriptions p JOIN visits v ON v.id=p.visit_id JOIN users u ON u.id=p.doctor_id LEFT JOIN hospitals h ON h.id=v.hospital_id`;
const withItems = (r) => ({ ...r, items: itemsOf(r.id) });
export const prescriptionsOf = (visitId) => q.all(HEAD + ' WHERE p.visit_id=? ORDER BY p.id', visitId).map(withItems);
// One prescription document: diagnosis + findings + advice + several drugs. Allergy matches need confirmation per request.
export function prescribe(user, visit, b) {
  if (visit.status !== 'in_consult') throw new HttpError(409, 'Start the consultation before prescribing');
  const diagnosis = req(b.diagnosis, 200, 'diagnosis'); const findings = (b.findings || '').toString().trim().slice(0, 1000); const advice = (b.advice || '').toString().trim().slice(0, 1000);
  const raw = Array.isArray(b.items) ? b.items : [];
  if (!raw.length || raw.length > 12) throw new HttpError(422, 'Add between 1 and 12 medicines', { errors: { items: 'Add at least one medicine' } });
  const items = raw.map((m) => { const days = Number(m.days); if (!Number.isInteger(days) || days < 1 || days > 365) throw new HttpError(422, 'Days must be a whole number from 1 to 365', { errors: { items: 'Days must be 1-365' } });
    return { drug: req(m.drug, 120, 'drug'), dose: req(m.dose, 60, 'dose'), frequency: req(m.freq ?? m.frequency, 60, 'frequency'), days }; });
  const hits = items.map((m) => ({ drug: m.drug, words: allergyHits(visit, m.drug) })).filter((h) => h.words.length);
  if (hits.length && !b.confirmAllergy) throw new HttpError(409, `Possible allergy match: ${hits.map((h) => `${h.drug} (${h.words.join(', ')})`).join('; ')}. Confirm to prescribe anyway.`, { allergyMatch: hits });
  let fu = null; if (b.followUp) { const t = new Date(b.followUp); if (Number.isNaN(+t) || t.getTime() < Date.now()) throw new HttpError(422, 'Choose a future follow-up time', { errors: { followUp: 'Future time' } }); fu = t.toISOString(); }
  const id = tx(() => {
    const pid = Number(q.run('INSERT INTO prescriptions(visit_id,doctor_id,diagnosis,findings,advice,follow_up_at,created_at) VALUES(?,?,?,?,?,?,?)', visit.id, user.id, diagnosis, findings || null, advice || null, fu, now()).lastInsertRowid);
    for (const m of items) q.run('INSERT INTO prescription_items(prescription_id,drug,dose,frequency,days,allergy_ack) VALUES(?,?,?,?,?,?)', pid, m.drug, m.dose, m.frequency, m.days, hits.some((h) => h.drug === m.drug) ? 1 : 0);
    if (b.addMeds) for (const m of items) q.run('INSERT INTO meds(patient_id,name,dose,when_text,label,prescription_id,created_at) VALUES(?,?,?,?,?,?,?)', visit.patient_id, m.drug, m.dose, m.frequency, diagnosis, pid, now());
    if (fu) {
      const doc = visit.doctor_id; let at = fu;
      for (let i = 0; i < 20 && q.get("SELECT 1 x FROM appointments WHERE status IN('requested','confirmed') AND doctor_id=? AND abs(strftime('%s',starts_at)-strftime('%s',?))<1800", doc, at); i++) at = new Date(+new Date(at) + 30 * 6e4).toISOString();
      q.run("INSERT INTO appointments(patient_id,hospital_id,doctor_id,starts_at,reason,status,type,visit_id,created_at,updated_at) VALUES(?,?,?,?,?,'confirmed','Follow-up',?,?,?)", visit.patient_id, visit.hospital_id, doc, at, ('Follow-up: ' + diagnosis).slice(0, 300), visit.id, now(), now());
    }
    return pid;
  });
  audit(user.id, 'prescription.add', visit.id, { id, allergyOverride: hits.length > 0 }); return { id };
}
export function deletePrescription(user, visit, id) {
  if (visit.status !== 'in_consult') throw new HttpError(409, 'Prescriptions can only be changed during the consultation');
  const r = q.run('DELETE FROM prescriptions WHERE id=? AND visit_id=? AND doctor_id=?', id, visit.id, user.id); if (!r.changes) throw new HttpError(404, 'Not found');
  q.run('DELETE FROM meds WHERE prescription_id=?', id);
  audit(user.id, 'prescription.remove', visit.id, { id }); return { ok: true };
}
export const prescriptionsForPatient = (patientId) => q.all(HEAD + ' WHERE v.patient_id=? ORDER BY p.id DESC', patientId).map(withItems);
// A doctor sees only prescriptions they wrote, and only for visits that are still shared with them.
export const prescriptionsByDoctor = (user) => q.all(HEAD + " WHERE p.doctor_id=? AND EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.hospital_id=v.hospital_id AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))) ORDER BY p.id DESC LIMIT 300", user.id).map(withItems);
