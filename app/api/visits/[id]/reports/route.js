import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { attachReports, reportsOfVisit } from '@/lib/reports.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req, ctx) => { const u = requireUser(req); const v = visitFor(u, idOf(ctx)); return json(reportsOfVisit(v.id)); });
export const PUT = handle(async (req, ctx) => { const u = requireUser(req, 'patient'); const v = visitFor(u, idOf(ctx), { need: 'patient_write' }); return json(attachReports(u, v, (await body(req)).reportIds)); });
