import { q, audit } from './db.js';
import { HttpError } from './auth.js';
const J = (x) => { try { return JSON.parse(x); } catch { return []; } };
// Public directory for patients: hospital details and doctors (name + specialty only).
export function directory() {
  return q.all('SELECT h.id,h.name,h.city,i.phone,i.hours,i.address,i.tags FROM hospitals h LEFT JOIN hospital_info i ON i.hospital_id=h.id ORDER BY h.name').map((h) => ({ ...h, tags: J(h.tags),
    doctors: q.all("SELECT u.id,u.name,i.specialty FROM users u LEFT JOIN user_info i ON i.user_id=u.id WHERE u.role='doctor' AND u.hospital_id=? ORDER BY u.name", h.id) }));
}
const t = (v, max) => (v ?? '').toString().trim().slice(0, max) || null;
export function saveHospital(user, id, b) {
  const name = (b.name || '').toString().trim(), city = (b.city || '').toString().trim();
  if (!name || name.length > 120 || city.length > 80) throw new HttpError(422, 'Hospital name is required (max 120 characters)');
  const tags = Array.isArray(b.tags) ? b.tags : (b.tags || '').toString().split(',');
  const clean = [...new Set(tags.map((x) => x.toString().trim()).filter(Boolean))].slice(0, 12).map((x) => x.slice(0, 40));
  if (id == null) { if (q.get("SELECT 1 x FROM hospitals WHERE lower(name)=lower(?) AND lower(COALESCE(city,''))=lower(?)", name, city)) throw new HttpError(409, 'That hospital already exists'); id = Number(q.run('INSERT INTO hospitals(name,city) VALUES(?,?)', name, city || null).lastInsertRowid); audit(user.id, 'hospital.add', null, { id }); }
  else { if (!q.get('SELECT 1 x FROM hospitals WHERE id=?', id)) throw new HttpError(404, 'Hospital not found'); q.run('UPDATE hospitals SET name=?, city=? WHERE id=?', name, city || null, id); audit(user.id, 'hospital.update', null, { id }); }
  q.run('INSERT INTO hospital_info(hospital_id,phone,hours,address,tags) VALUES(?,?,?,?,?) ON CONFLICT(hospital_id) DO UPDATE SET phone=excluded.phone,hours=excluded.hours,address=excluded.address,tags=excluded.tags', id, t(b.phone, 30), t(b.hours, 60), t(b.address, 160), JSON.stringify(clean));
  return { id };
}
export const adminHospitals = () => q.all(`SELECT h.id,h.name,h.city,i.phone,i.hours,i.address,i.tags,
  (SELECT COUNT(*) FROM users u WHERE u.hospital_id=h.id AND u.role='doctor') doctors, (SELECT COUNT(*) FROM users u WHERE u.hospital_id=h.id AND u.role='nurse') nurses,
  (SELECT COUNT(*) FROM users u WHERE u.hospital_id=h.id AND u.role='receptionist') reception, (SELECT COUNT(*) FROM visits v WHERE v.hospital_id=h.id) visits
  FROM hospitals h LEFT JOIN hospital_info i ON i.hospital_id=h.id ORDER BY h.name`).map((h) => ({ ...h, tags: J(h.tags) }));
// Admin sees operations metadata only: no names, complaints, vitals or notes.
export const adminCases = () => q.all(`SELECT v.id, v.status, v.created_at createdAt, v.patient_id patientId, h.name hospital, d.name doctor, n.name nurse,
  EXISTS(SELECT 1 FROM grants g WHERE g.visit_id=v.id AND g.active=1 AND (g.expires_at IS NULL OR g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))) shared FROM visits v JOIN hospitals h ON h.id=v.hospital_id LEFT JOIN users d ON d.id=v.doctor_id LEFT JOIN users n ON n.id=v.nurse_id ORDER BY v.id DESC LIMIT 300`);
