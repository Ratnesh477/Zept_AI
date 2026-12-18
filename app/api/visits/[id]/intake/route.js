import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { getIntake, setMode } from '@/lib/intake.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req,ctx)=>{ const u=requireUser(req,'patient'); const v=visitFor(u,idOf(ctx)); return json(getIntake(v)); });
export const PUT=handle(async(req,ctx)=>{ const u=requireUser(req,'patient'); const v=visitFor(u,idOf(ctx),{need:'patient_write'}); const b=await body(req); return json(setMode(v,b.mode)); });
