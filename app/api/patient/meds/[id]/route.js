import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { setTaken, removeMed } from '@/lib/meds.js';
export const dynamic='force-dynamic';
export const PUT=handle(async(req,ctx)=>{ const b=await body(req); return json(setTaken(requireUser(req,'patient'),idOf(ctx),!!b.taken)); });
export const DELETE=handle(async(req,ctx)=>json(removeMed(requireUser(req,'patient'),idOf(ctx))));
