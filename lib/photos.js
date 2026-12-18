import { q, now, audit } from './db.js';
import { HttpError } from './auth.js';
import { LIVE } from './access.js';
export const MAX_PHOTO = 2 * 1024 * 1024;
// Decide the type from the bytes, never from the file name or the browser's claim.
export function sniff(b) {
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
export function savePhoto(user, buf) {
  if (!buf.length) throw new HttpError(422, 'No image received');
  if (buf.length > MAX_PHOTO) throw new HttpError(413, 'That photo is too large. Choose one under 2 MB.');
  const mime = sniff(buf); if (!mime) throw new HttpError(415, 'Use a JPEG, PNG or WebP image');
  const t = now();
  q.run('INSERT INTO user_photos(user_id,mime,bytes,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,updated_at=excluded.updated_at', user.id, mime, buf, t);
  audit(user.id, 'profile.photo', null); return { photoUrl: photoUrl(user.id) };
}
export function removePhoto(user) { q.run('DELETE FROM user_photos WHERE user_id=?', user.id); audit(user.id, 'profile.photo_remove', null); return { photoUrl: '' }; }
export function photoUrl(userId) { const r = q.get('SELECT updated_at u FROM user_photos WHERE user_id=?', userId); return r ? `/api/users/${userId}/photo?v=${Date.parse(r.u) || 1}` : ''; }
export function patientPhotoUrl(patientId) { const p = Number.isInteger(+patientId) ? q.get('SELECT user_id FROM patients WHERE id=?', Number(patientId)) : null; return p ? photoUrl(p.user_id) : ''; }
// Who may see whose photo:
//  - own photo: always
//  - staff (doctor, nurse, reception, admin): any signed-in user (it is like a name badge)
//  - a patient's photo: only staff of the hospital that holds a LIVE share of that patient's visit (reception uses it to match the face at check-in)
export function mayView(viewer, targetId) {
  const t = q.get('SELECT id,role FROM users WHERE id=?', targetId); if (!t) return false;
  if (viewer.id === t.id) return true;
  if (t.role !== 'patient') return true;
  if (!['doctor', 'nurse', 'receptionist'].includes(viewer.role) || !viewer.hospitalId) return false;
  return !!q.get(`SELECT 1 x FROM visits v JOIN patients p ON p.id=v.patient_id JOIN grants g ON g.visit_id=v.id WHERE p.user_id=? AND v.hospital_id=? AND v.status NOT IN('intake','intake_complete') AND ${LIVE} LIMIT 1`, t.id, viewer.hospitalId);
}
export function readPhoto(viewer, targetId) {
  if (!mayView(viewer, targetId)) return null;
  return q.get('SELECT mime,bytes,updated_at FROM user_photos WHERE user_id=?', targetId) || null;
}
