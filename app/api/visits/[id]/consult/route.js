import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { startConsult, completeConsult } from '@/lib/doctor.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'doctor'); const v=visitFor(u,idOf(ctx),{need:'notes_write'}); const b=await body(req);
  return json(b.action==='complete'?completeConsult(u,v):startConsult(u,v)); });
