import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { decide } from '@/lib/staff.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const a=requireUser(req,'admin'); const b=await body(req);
  if(!['approve','reject'].includes(b.action)) throw new HttpError(400,'action must be approve or reject');
  return json(decide(a,idOf(ctx),b.action==='approve')); });
