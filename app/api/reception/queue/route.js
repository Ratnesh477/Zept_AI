import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { receptionQueue, hospitalStaff } from '@/lib/reception.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>{ const u=requireUser(req,'receptionist'); return json({queue:receptionQueue(u),staff:hospitalStaff(u.hospitalId)}); });
