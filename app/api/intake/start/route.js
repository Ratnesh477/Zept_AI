import { handle, json, body } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { startIntake } from '@/lib/intake.js';
export const dynamic='force-dynamic';
// A conversation can start without a hospital; the patient chooses who to share it with later (POST /api/ui/share).
export const POST=handle(async(req)=>{ const u=requireUser(req,'patient'); const b=await body(req);
  return json({visitId:startIntake(u,{hospitalId:b.hospitalId?Number(b.hospitalId):null,doctorId:b.doctorId?Number(b.doctorId):null,mode:b.mode,fresh:!!b.fresh})},201); });
