import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { respond } from '@/lib/appointments.js';
export const POST = handle(async (req, ctx) => json(respond(requireUser(req, 'receptionist'), idOf(ctx), await body(req))));
