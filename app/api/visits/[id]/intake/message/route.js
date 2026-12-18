import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { sendMessage } from '@/lib/intake.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'patient'); const v=visitFor(u,idOf(ctx),{need:'patient_write'}); return json(await sendMessage(u,v,await body(req))); });
