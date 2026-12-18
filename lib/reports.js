import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
export const MAX_BYTES = 5 * 1024 * 1024;
const SIG = [['application/pdf', [0x25, 0x50, 0x44, 0x46]], ['image/png', [0x89, 0x50, 0x4e, 0x47]], ['image/jpeg', [0xff, 0xd8, 0xff]]];
const sniff = (buf) => SIG.find(([, s]) => s.every((b, i) => buf[i] === b))?.[0] || null;
export const CATS = ['Blood Test', 'MRI', 'X-Ray', 'ECG', 'Ultrasound', 'Prescription', 'Other'];
const COLS = 'id,name,mime,size,uploaded_at uploadedAt,title,category,provider,report_date date';
export const listReports = (patientId) => q.all(`SELECT ${COLS} FROM reports WHERE patient_id=? AND deleted=0 ORDER BY id DESC`, patientId);
export function addReport(user, name, buf, meta = {}) {
  if (!buf?.length) throw new HttpError(422, 'Choose a file');
  if (buf.length > MAX_BYTES) throw new HttpError(413, 'File is larger than 5 MB');
  const mime = sniff(buf); if (!mime) throw new HttpError(415, 'Only PDF, PNG or JPEG files are accepted');
  const clean = (name || 'report').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  const title = String(meta.title || '').trim().slice(0, 120) || clean.replace(/\.[^.]+$/, '');
  const category = CATS.includes(meta.category) ? meta.category : 'Other';
  const provider = String(meta.provider || '').trim().slice(0, 100) || 'Self uploaded';
  const d = meta.date ? new Date(meta.date) : new Date(); if (Number.isNaN(+d) || +d > Date.now() + 864e5) throw new HttpError(422, 'Report date cannot be in the future', { errors: { date: 'Choose a past date' } });
  const id = Number(q.run('INSERT INTO reports(patient_id,name,mime,size,data,uploaded_at,title,category,provider,report_date) VALUES(?,?,?,?,?,?,?,?,?,?)', user.patientId, clean, mime, buf.length, buf, now(), title, category, provider, d.toISOString()).lastInsertRowid);
  audit(user.id, 'report.upload', null, { id }); return { id, name: clean, mime, size: buf.length, title, category, provider };
}
export function removeReport(user, id) {
  const r = q.run('UPDATE reports SET deleted=1 WHERE id=? AND patient_id=? AND deleted=0', id, user.patientId); if (!r.changes) throw new HttpError(404, 'Not found');
  q.run('DELETE FROM visit_reports WHERE report_id=?', id); audit(user.id, 'report.delete', null, { id }); return { ok: true };
}
export const reportsOfVisit = (visitId) => q.all('SELECT r.id,r.name,r.mime,r.size,r.uploaded_at uploadedAt,r.title,r.category,r.provider,r.report_date date FROM visit_reports vr JOIN reports r ON r.id=vr.report_id WHERE vr.visit_id=? AND r.deleted=0 ORDER BY r.id', visitId);
export function attachReports(user, visit, ids) {
  if (!Array.isArray(ids) || ids.length > 20) throw new HttpError(400, 'reportIds must be a list of at most 20');
  const own = new Set(listReports(user.patientId).map((r) => r.id));
  for (const id of ids) if (!own.has(Number(id))) throw new HttpError(404, 'Report not found');
  tx(() => { q.run('DELETE FROM visit_reports WHERE visit_id=?', visit.id); for (const id of ids) q.run('INSERT OR IGNORE INTO visit_reports(visit_id,report_id) VALUES(?,?)', visit.id, Number(id)); });
  audit(user.id, 'report.attach', visit.id, { count: ids.length }); return reportsOfVisit(visit.id);
}
// Download: the patient who owns it, or staff only when it is attached to a visit they are authorised for (checked by the route via visitFor).
export function fileFor(reportId, { patientId, visitId }) {
  const r = q.get('SELECT * FROM reports WHERE id=? AND deleted=0', reportId); if (!r) throw new HttpError(404, 'Not found');
  if (patientId != null) { if (r.patient_id !== patientId) throw new HttpError(404, 'Not found'); }
  else if (!q.get('SELECT 1 x FROM visit_reports WHERE visit_id=? AND report_id=?', visitId, reportId)) throw new HttpError(404, 'Not found');
  return r;
}
