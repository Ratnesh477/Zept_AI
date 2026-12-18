import { q, tx, now, audit } from './db.js';
import { HttpError } from './auth.js';
const txt = (v, max, f) => { v = (v ?? '').toString().trim(); if (!v) throw new HttpError(422, `${f} is required`, { errors: { [f]: 'Required' } }); if (v.length > max) throw new HttpError(422, `${f} is too long`, { errors: { [f]: `At most ${max} characters` } }); return v; };
const BASE = `SELECT i.id, i.subject, i.status, i.created_at createdAt, i.updated_at updatedAt, i.patient_unread patientUnread, i.staff_unread staffUnread, h.id hospitalId, h.name hospital, p.name patientName
  FROM inquiries i JOIN hospitals h ON h.id=i.hospital_id JOIN patients p ON p.id=i.patient_id`;
const messages = (id) => q.all('SELECT m.id, m.sender_role role, m.text, m.created_at createdAt, u.name sender FROM inquiry_messages m JOIN users u ON u.id=m.sender_id WHERE m.inquiry_id=? ORDER BY m.id', id);

export const myInquiries = (user) => q.all(BASE + ' WHERE i.patient_id=? ORDER BY i.updated_at DESC', user.patientId);
export const hospitalInquiries = (user) => q.all(BASE + ' WHERE i.hospital_id=? ORDER BY i.status=\'closed\', i.updated_at DESC LIMIT 200', user.hospitalId);
function loadFor(user, id) {
  const i = q.get('SELECT * FROM inquiries WHERE id=?', id);
  const ok = i && (user.role === 'patient' ? i.patient_id === user.patientId : user.role === 'receptionist' && i.hospital_id === user.hospitalId);
  if (!ok) throw new HttpError(404, 'Conversation not found'); return i;
}
export function openThread(user, id) {
  const i = loadFor(user, id);
  if (user.role === 'patient' && i.patient_unread) q.run('UPDATE inquiries SET patient_unread=0 WHERE id=?', id);
  if (user.role === 'receptionist' && i.staff_unread) q.run('UPDATE inquiries SET staff_unread=0 WHERE id=?', id);
  return { ...q.get(BASE + ' WHERE i.id=?', id), messages: messages(id) };
}
export function startInquiry(user, b) {
  const hospitalId = Number(b.hospitalId); if (!q.get('SELECT 1 x FROM hospitals WHERE id=?', hospitalId)) throw new HttpError(422, 'Choose a hospital', { errors: { hospitalId: 'Required' } });
  const subject = txt(b.subject, 120, 'subject'), text = txt(b.text, 2000, 'text');
  if (q.get("SELECT COUNT(*) n FROM inquiries WHERE patient_id=? AND status<>'closed'", user.patientId).n >= 20) throw new HttpError(409, 'You have too many open conversations. Close some first.');
  let id; tx(() => { id = Number(q.run('INSERT INTO inquiries(patient_id,hospital_id,subject,created_at,updated_at) VALUES(?,?,?,?,?)', user.patientId, hospitalId, subject, now(), now()).lastInsertRowid);
    q.run("INSERT INTO inquiry_messages(inquiry_id,sender_role,sender_id,text,created_at) VALUES(?,'patient',?,?,?)", id, user.id, text, now()); });
  audit(user.id, 'inquiry.start', null, { id }); return { id };
}
export function reply(user, id, b) {
  const i = loadFor(user, id); if (i.status === 'closed') throw new HttpError(409, 'This conversation is closed');
  const text = txt(b.text, 2000, 'text'); const pat = user.role === 'patient';
  tx(() => { q.run('INSERT INTO inquiry_messages(inquiry_id,sender_role,sender_id,text,created_at) VALUES(?,?,?,?,?)', id, user.role, user.id, text, now());
    if (pat) q.run("UPDATE inquiries SET status='open', staff_unread=1, updated_at=? WHERE id=?", now(), id); else q.run("UPDATE inquiries SET status='answered', patient_unread=1, updated_at=? WHERE id=?", now(), id); });
  audit(user.id, 'inquiry.reply', null, { id }); return { ok: true };
}
export function closeInquiry(user, id) { loadFor(user, id); q.run("UPDATE inquiries SET status='closed', updated_at=? WHERE id=?", now(), id); audit(user.id, 'inquiry.close', null, { id }); return { ok: true }; }
