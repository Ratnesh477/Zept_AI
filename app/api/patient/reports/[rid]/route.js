import { handle, json, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { fileFor, removeReport } from '@/lib/reports.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req, ctx) => { const u = requireUser(req, 'patient'); const r = fileFor(idOf(ctx, 'rid'), { patientId: u.patientId });
  return new Response(r.data, { headers: { 'content-type': r.mime, 'content-disposition': `inline; filename="${r.name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } }); });
export const DELETE = handle(async (req, ctx) => json(removeReport(requireUser(req, 'patient'), idOf(ctx, 'rid'))));
