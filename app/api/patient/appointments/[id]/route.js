import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { cancelByPatient, reschedule } from '@/lib/appointments.js';
export const DELETE = handle(async (req, ctx) => json(cancelByPatient(requireUser(req, 'patient'), idOf(ctx))));
export const PUT = handle(async (req, ctx) => json(reschedule(requireUser(req, 'patient'), idOf(ctx), await body(req))));
