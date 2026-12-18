import { requireUser } from '@/lib/auth.js';
import { readPhoto } from '@/lib/photos.js';
import { idOf } from '@/lib/http.js';
export const dynamic = 'force-dynamic';
export async function GET(req, ctx) {
  let u; try { u = requireUser(req); } catch { return new Response('Sign in required', { status: 401 }); }
  let id; try { id = idOf(ctx); } catch { return new Response('Not found', { status: 404 }); }
  const r = readPhoto(u, id); if (!r) return new Response('Not found', { status: 404 });
  const etag = '"' + Date.parse(r.updated_at) + '"';
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag, 'cache-control': 'private, no-cache' } });
  return new Response(r.bytes, { headers: { 'content-type': r.mime, etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}
