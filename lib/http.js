import { HttpError } from './auth.js';
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
// Wrap a route handler: turns HttpError into JSON, hides internals for unexpected errors.
export const handle = (fn) => async (req, ctx) => {
  try { return await fn(req, ctx); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
    console.error(e);
    return json({ error: 'Server error' }, 500);
  }
};
export async function body(req) { try { return await req.json(); } catch { throw new HttpError(400, 'Invalid JSON body'); } }
export const idOf = (ctx, key = 'id') => { const n = Number(ctx.params[key]); if (!Number.isInteger(n) || n < 1) throw new HttpError(404, 'Not found'); return n; };
