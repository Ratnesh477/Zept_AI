import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { q } from '@/lib/db.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>{ const u=requireUser(req,'patient');
  return json(q.all('SELECT v.id,v.status,v.created_at,h.name hospital FROM visits v JOIN hospitals h ON h.id=v.hospital_id WHERE v.patient_id=? ORDER BY v.id DESC',u.patientId)); });
