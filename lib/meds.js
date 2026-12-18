import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
const day = (d) => d.toISOString().slice(0, 10);
const txt = (v, max, f, req = false) => { v = (v ?? '').toString().trim(); if (req && !v) throw new HttpError(422, `${f} is required`, { errors: { [f]: 'Required' } }); if (v.length > max) throw new HttpError(422, `${f} is too long`, { errors: { [f]: `At most ${max} characters` } }); return v; };
// Patient's own medicine list with a 7-day taken log (oldest first, today last).
export function listMeds(patientId) {
  const days = Array.from({ length: 7 }, (_, i) => day(new Date(Date.now() - (6 - i) * 864e5)));
  return q.all('SELECT id,name,dose,when_text "when",label FROM meds WHERE patient_id=? AND active=1 ORDER BY id', patientId).map((m) => {
    const logs = Object.fromEntries(q.all('SELECT day,taken FROM med_logs WHERE med_id=? AND day>=?', m.id, days[0]).map((l) => [l.day, l.taken]));
    const log = days.map((d) => (logs[d] ? 1 : 0)); return { ...m, log, takenToday: !!logs[days[6]] };
  });
}
export function addMed(user, b) {
  const name = txt(b.name, 100, 'name', true); const id = Number(q.run('INSERT INTO meds(patient_id,name,dose,when_text,label,created_at) VALUES(?,?,?,?,?,?)', user.patientId, name, txt(b.dose, 50, 'dose') || null, txt(b.when, 60, 'when') || null, txt(b.label, 100, 'label') || null, now()).lastInsertRowid);
  audit(user.id, 'med.add', null, { id }); return { id };
}
export function setTaken(user, id, taken) {
  const m = q.get('SELECT id FROM meds WHERE id=? AND patient_id=? AND active=1', id, user.patientId); if (!m) throw new HttpError(404, 'Medicine not found');
  q.run('INSERT INTO med_logs(med_id,day,taken) VALUES(?,?,?) ON CONFLICT(med_id,day) DO UPDATE SET taken=excluded.taken', id, day(new Date()), taken ? 1 : 0); return { ok: true };
}
export function removeMed(user, id) { const r = q.run('UPDATE meds SET active=0 WHERE id=? AND patient_id=?', id, user.patientId); if (!r.changes) throw new HttpError(404, 'Medicine not found'); audit(user.id, 'med.remove', null, { id }); return { ok: true }; }
