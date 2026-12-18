import { handle, json, body } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { q, audit } from '@/lib/db.js';
export const dynamic = 'force-dynamic';
// Staff and admin edit their own display name (and a doctor's speciality). Patients use /api/patient/profile.
export const PUT = handle(async (req) => {
  const u = requireUser(req); if (u.role === 'patient') throw new HttpError(403, 'Patients edit their profile on the Profile page');
  const b = await body(req); const errors = {};
  let name = (b.name ?? '').toString().trim().replace(/\s+/g, ' '); if (name.length < 3 || name.length > 80) errors.name = 'Enter your full name (3 to 80 characters).';
  if (u.role === 'doctor' && name && !/^Dr\.?\s/i.test(name)) name = 'Dr. ' + name;
  let spec = null; if (u.role === 'doctor') { spec = (b.specialty ?? '').toString().trim(); if (!spec || spec.length > 60) errors.specialty = 'Choose or enter a speciality (up to 60 characters).'; }
  if (Object.keys(errors).length) throw new HttpError(422, 'Please fix the highlighted fields', { errors });
  q.run('UPDATE users SET name=? WHERE id=?', name, u.id);
  if (u.role === 'doctor') q.run('INSERT INTO user_info(user_id,specialty) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET specialty=excluded.specialty', u.id, spec);
  audit(u.id, 'profile.update', null); return json({ ok: true, name });
});
