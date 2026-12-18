import crypto from 'node:crypto';
import { q, now, audit } from './db.js';

export const ROLES = ['patient', 'receptionist', 'nurse', 'doctor', 'admin'];
export class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }

export function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
export function checkPw(pw, stored) {
  const [salt, h] = stored.split(':');
  const x = crypto.scryptSync(pw, salt, 64);
  const y = Buffer.from(h, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const strongPw = (pw) => typeof pw === 'string' && pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
export function createUser({ email, name, role, hospitalId = null, password, dob = null, age = null, sex = null, specialty = null, status = 'active' }) {
  if (!ROLES.includes(role)) throw new HttpError(400, 'Unknown role');
  if (!email || !EMAIL.test(email)) throw new HttpError(422, 'Enter a valid email address', { errors: { email: 'Enter a valid email address' } });
  if (!name || name.trim().length < 3) throw new HttpError(422, 'Enter the full name', { errors: { name: 'At least 3 characters' } });
  if (!strongPw(password)) throw new HttpError(422, 'Use at least 8 characters, including a letter and a number', { errors: { pass: 'At least 8 characters with a letter and a number' } });
  if (role === 'patient') { const a = Number(age); if (age == null || age === '' || !(a >= 0 && a <= 120)) throw new HttpError(422, 'Enter an age between 0 and 120', { errors: { age: 'Between 0 and 120' } }); age = Math.round(a); }
  if (role !== 'patient' && role !== 'admin' && !hospitalId) throw new HttpError(400, 'Staff need a hospital');
  if (hospitalId && !q.get('SELECT 1 x FROM hospitals WHERE id=?', hospitalId)) throw new HttpError(422, 'Choose a hospital', { errors: { hosp: 'Choose a hospital' } });
  if (q.get('SELECT 1 x FROM users WHERE email=?', email.toLowerCase())) throw new HttpError(409, 'An account with this email already exists', { errors: { email: 'An account with this email already exists' } });
  const r = q.run('INSERT INTO users(email,name,role,hospital_id,pw_hash,status,created_at) VALUES(?,?,?,?,?,?,?)', email.toLowerCase(), name.trim(), role, hospitalId, hashPw(password), status, now());
  const id = Number(r.lastInsertRowid);
  if (role === 'patient') q.run('INSERT INTO patients(user_id,name,dob,age,sex) VALUES(?,?,?,?,?)', id, name.trim(), dob, age, sex);
  if (specialty) q.run('INSERT INTO user_info(user_id,specialty) VALUES(?,?)', id, String(specialty).slice(0, 60));
  return id;
}
export function login(email, password) {
  const u = q.get('SELECT * FROM users WHERE email=?', (email || '').toLowerCase());
  if (!u || !checkPw(password || '', u.pw_hash)) throw new HttpError(401, 'The email or password is not right. Check both and try again.');
  if (u.status === 'pending') throw new HttpError(403, 'Your account is waiting for administrator approval. You will be able to sign in as soon as it is approved.', { pending: true });
  if (u.status === 'rejected') throw new HttpError(403, 'This account request was not approved. Contact your hospital administrator.');
  const token = crypto.randomBytes(32).toString('hex');
  q.run('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)', token, u.id, new Date(Date.now() + 8 * 3600e3).toISOString());
  audit(u.id, 'login');
  return token;
}
export function userFromRequest(req) {
  const m = /(?:^|;\s*)zs=([a-f0-9]+)/.exec(req.headers.get('cookie') || '');
  if (!m) return null;
  const s = q.get('SELECT s.expires_at, u.id, u.email, u.name, u.role, u.hospital_id, u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?', m[1]);
  if (!s || s.expires_at < now() || s.status !== 'active') return null;
  const u = { id: s.id, email: s.email, name: s.name, role: s.role, hospitalId: s.hospital_id };
  if (u.role === 'patient') u.patientId = q.get('SELECT id FROM patients WHERE user_id=?', u.id).id;
  return u;
}
export function requireUser(req, ...roles) {
  const u = userFromRequest(req);
  if (!u) throw new HttpError(401, 'Sign in required');
  if (roles.length && !roles.includes(u.role)) throw new HttpError(403, 'Not allowed for your role');
  return u;
}
export function logout(req) {
  const m = /(?:^|;\s*)zs=([a-f0-9]+)/.exec(req.headers.get('cookie') || '');
  if (m) q.run('DELETE FROM sessions WHERE token=?', m[1]);
}
