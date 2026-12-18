import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { visitFor } from '@/lib/access.js';
import { prescribe, prescriptionsOf, deletePrescription } from '@/lib/prescriptions.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req, ctx) => { const u = requireUser(req, 'doctor', 'patient'); const v = visitFor(u, idOf(ctx)); return json(prescriptionsOf(v.id)); });
export const POST = handle(async (req, ctx) => { const u = requireUser(req, 'doctor'); const v = visitFor(u, idOf(ctx), { need: 'notes_write' }); return json(prescribe(u, v, await body(req)), 201); });
export const DELETE = handle(async (req, ctx) => { const u = requireUser(req, 'doctor'); const v = visitFor(u, idOf(ctx), { need: 'notes_write' }); const b = await body(req); return json(deletePrescription(u, v, Number(b.id))); });
