import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { requestBriefing } from '@/lib/briefing.js';
export const dynamic='force-dynamic';
// Retry after a failed job (doctor or nurse of this visit).
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'doctor','nurse'); const v=visitFor(u,idOf(ctx)); const b=requestBriefing(v,{retry:true}); return json({status:b.status,version:b.version},202); });
