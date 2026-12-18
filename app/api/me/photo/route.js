import { handle, json } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { savePhoto, removePhoto, MAX_PHOTO } from '@/lib/photos.js';
export const dynamic = 'force-dynamic';
export const POST = handle(async (req) => {
  const u = requireUser(req);
  let fd; try { fd = await req.formData(); } catch { throw new HttpError(400, 'Send the photo as multipart form data'); }
  const f = fd.get('photo'); if (!f || typeof f === 'string') throw new HttpError(400, 'Missing photo');
  if (f.size > MAX_PHOTO) throw new HttpError(413, 'That photo is too large. Choose one under 2 MB.');
  return json(savePhoto(u, Buffer.from(await f.arrayBuffer())));
});
export const DELETE = handle(async (req) => json(removePhoto(requireUser(req))));
