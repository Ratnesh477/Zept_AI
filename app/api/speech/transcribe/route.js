import { handle, json } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { transcribe, MAX_AUDIO } from '@/lib/speech.js';
export const dynamic = 'force-dynamic';
// Patients only. Audio is forwarded to the speech provider and never stored.
export const POST = handle(async (req) => {
  requireUser(req, 'patient');
  let fd; try { fd = await req.formData(); } catch { throw new HttpError(400, 'Send the recording as multipart form data'); }
  const f = fd.get('audio'); if (!f || typeof f === 'string') throw new HttpError(400, 'Missing audio');
  if (f.size > MAX_AUDIO) throw new HttpError(413, 'Recording is too long. Say a little at a time.');
  const type = (f.type || 'audio/webm').split(';')[0]; if (!/^audio\/|^video\/webm$/.test(type)) throw new HttpError(415, 'Unsupported audio type');
  const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm';
  return json(await transcribe(Buffer.from(await f.arrayBuffer()), 'speech.' + ext, type));
});
