import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { viewVisit } from '@/lib/doctor.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req,ctx)=>{ const u=requireUser(req); const v=visitFor(u,idOf(ctx)); return json(await viewVisit(u,v)); });
