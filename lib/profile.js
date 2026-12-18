import { q, now, audit } from './db.js';
import { HttpError } from './auth.js';
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
const txt = (v, max, field) => { v = (v ?? '').toString().trim(); if (v.length > max) throw new HttpError(422, `${field} is too long`, { errors: { [field]: `At most ${max} characters` } }); return v || null; };
const num = (v, lo, hi, field) => { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(422, `${field} must be between ${lo} and ${hi}`, { errors: { [field]: `Between ${lo} and ${hi}` } }); return n; };
const SEXN = { F: 'Female', M: 'Male' };
export function getProfile(user) {
  const p = q.get('SELECT id,name,age,sex FROM patients WHERE id=?', user.patientId);
  const r = q.get('SELECT * FROM patient_profiles WHERE patient_id=?', user.patientId);
  return { id: p.id, name: p.name, age: p.age ?? '', sex: SEXN[p.sex] || p.sex || '', email: user.email, phone: r?.phone ?? '', blood: r?.blood ?? '', heightCm: r?.height_cm ?? '', weightKg: r?.weight_kg ?? '',
    allergies: r?.allergies ?? '', conditions: r?.conditions ?? '', medications: r?.medications ?? '', emergencyName: r?.emergency_name ?? '', emergencyPhone: r?.emergency_phone ?? '', updatedAt: r?.updated_at ?? null };
}
export function saveProfile(user, b) {
  if (SEXN[b.sex]) b = { ...b, sex: SEXN[b.sex] };
  const errors = {};
  const name = (b.name ?? '').toString().trim(); if (!name) errors.name = 'Enter your full name.';
  const age = b.age === '' || b.age == null ? null : Number(b.age); if (age == null || !Number.isFinite(age) || age < 0 || age > 120) errors.age = 'Enter an age between 0 and 120.';
  const phone = (b.phone ?? '').toString().trim(); if (phone && !/^[+\d][\d\s-]{7,16}$/.test(phone)) errors.phone = 'Enter a phone number with 8-15 digits, for example +91 98450 11223.';
  const sex = b.sex ? (['Female', 'Male', 'Other'].includes(b.sex) ? b.sex : (errors.sex = 'Choose one of the options', null)) : null;
  const blood = b.blood ? (BLOOD.includes(b.blood) ? b.blood : (errors.blood = 'Choose one of the options', null)) : null;
  let h = null, w = null; for (const [k, lo, hi] of [['heightCm', 50, 250], ['weightKg', 2, 350]]) { try { const v = num(b[k], lo, hi, k); if (k === 'heightCm') h = v; else w = v; } catch (e) { errors[k] = `Must be between ${lo} and ${hi}.`; } }
  let a, c, m, en, ep; try { a = txt(b.allergies, 500, 'allergies'); c = txt(b.conditions, 500, 'conditions'); m = txt(b.medications, 500, 'medications'); en = txt(b.emergencyName, 100, 'emergencyName'); ep = txt(b.emergencyPhone, 30, 'emergencyPhone'); } catch (e) { Object.assign(errors, e.extra?.errors || {}); }
  if (Object.keys(errors).length) throw new HttpError(422, 'Please fix the highlighted fields', { errors });
  q.run('UPDATE patients SET name=?, age=?, sex=? WHERE id=?', name, Math.round(age), sex, user.patientId);
  q.run('UPDATE users SET name=? WHERE id=?', name, user.id);
  q.run(`INSERT INTO patient_profiles(patient_id,phone,blood,height_cm,weight_kg,allergies,conditions,medications,emergency_name,emergency_phone,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(patient_id) DO UPDATE SET phone=excluded.phone,blood=excluded.blood,height_cm=excluded.height_cm,weight_kg=excluded.weight_kg,allergies=excluded.allergies,conditions=excluded.conditions,medications=excluded.medications,emergency_name=excluded.emergency_name,emergency_phone=excluded.emergency_phone,updated_at=excluded.updated_at`,
    user.patientId, phone || null, blood, h, w, a, c, m, en, ep, now());
  audit(user.id, 'profile.update', null); return getProfile(user);
}
// What a treating doctor or nurse may see, only through an active share of a visit.
export const profileForStaff = (patientId) => { const r = q.get('SELECT * FROM patient_profiles WHERE patient_id=?', patientId); const p = q.get('SELECT age,sex FROM patients WHERE id=?', patientId);
  return r ? { age: p.age, sex: p.sex, phone: r.phone, blood: r.blood, heightCm: r.height_cm, weightKg: r.weight_kg, allergies: r.allergies, conditions: r.conditions, medications: r.medications, emergencyName: r.emergency_name, emergencyPhone: r.emergency_phone, updatedAt: r.updated_at } : { age: p?.age, sex: p?.sex, updatedAt: null }; };
