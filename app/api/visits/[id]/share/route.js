import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { shareVisit, revokeVisit } from '@/lib/intake.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'patient'); const v=visitFor(u,idOf(ctx),{need:'patient_write'}); return json(shareVisit(u,v,await body(req))); });
export const DELETE=handle(async(req,ctx)=>{ const u=requireUser(req,'patient'); const v=visitFor(u,idOf(ctx),{need:'patient_write'}); return json(revokeVisit(u,v)); });
