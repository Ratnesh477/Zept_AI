import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { addNote, editNote } from '@/lib/doctor.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req,ctx)=>{ const u=requireUser(req,'doctor'); const v=visitFor(u,idOf(ctx),{need:'notes_write'}); return json(addNote(u,v,await body(req)),201); });
export const PUT=handle(async(req,ctx)=>{ const u=requireUser(req,'doctor'); const v=visitFor(u,idOf(ctx),{need:'notes_write'}); const b=await body(req); return json(editNote(u,v,Number(b.noteId),b)); });
