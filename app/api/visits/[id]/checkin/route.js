import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { checkIn } from '@/lib/reception.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'receptionist'); const v=visitFor(u,idOf(ctx),{need:'reception'}); const b=await body(req);
  return json(checkIn(u,v,{patientId:b.patientId,nurseId:Number(b.nurseId),doctorId:b.doctorId?Number(b.doctorId):null,idVerified:b.idVerified})); });
