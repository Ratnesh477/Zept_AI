import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { saveDraft, submitVitals } from '@/lib/vitals.js';
import { requestBriefing } from '@/lib/briefing.js';
export const dynamic='force-dynamic';
export const PUT=handle(async(req,ctx)=>{ const u=requireUser(req,'nurse'); const v=visitFor(u,idOf(ctx),{need:'vitals_write'}); return json(saveDraft(u,v,await body(req))); });
// Submit: validate + save first. Generation starts ONLY after the save succeeded.
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'nurse'); const v=visitFor(u,idOf(ctx),{need:'vitals_write'});
  const saved=submitVitals(u,v,await body(req));
  const fresh=visitFor(u,v.id,{need:'vitals_write'});
  const briefing=requestBriefing(fresh); // queued as a background job; the nurse does not wait for the AI
  return json({...saved,briefing:{status:briefing.status,version:briefing.version}},201); });
