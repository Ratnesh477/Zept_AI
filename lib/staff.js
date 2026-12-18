import { q, now, audit } from './db.js';
import { HttpError, createUser } from './auth.js';
export const STAFF_ROLES = ['doctor', 'receptionist', 'nurse'];
// Staff cannot create themselves: a request is stored as 'pending' and cannot sign in until an administrator approves it.
export function requestStaffAccount(b) {
  if (!STAFF_ROLES.includes(b.role)) throw new HttpError(400, 'Choose doctor, nurse or receptionist');
  const id = createUser({ email: b.email, name: b.name, role: b.role, hospitalId: b.hospitalId ? Number(b.hospitalId) : null, password: b.password, specialty: b.role === 'doctor' ? (b.specialty || 'General Physician') : null, status: 'pending' });
  audit(id, 'staff.request', null, { role: b.role, hospitalId: Number(b.hospitalId) }); return { id };
}
export const staffPeople = () => q.all(`SELECT u.id,u.email,u.name,u.role,u.status,u.hospital_id hospitalId,u.created_at createdAt,i.specialty FROM users u LEFT JOIN user_info i ON i.user_id=u.id WHERE u.role<>'patient' ORDER BY u.status='pending' DESC, u.role, u.name`);
export function decide(admin, id, approve) {
  const u = q.get("SELECT * FROM users WHERE id=? AND role<>'patient' AND role<>'admin'", id); if (!u) throw new HttpError(404, 'Account not found');
  if (u.status !== 'pending') throw new HttpError(409, 'This request was already decided');
  q.run('UPDATE users SET status=? WHERE id=?', approve ? 'active' : 'rejected', id);
  audit(admin.id, approve ? 'staff.approve' : 'staff.reject', null, { userId: id, role: u.role, hospitalId: u.hospital_id }); return { ok: true };
}
