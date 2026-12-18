import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { hospitalAppointments } from '@/lib/appointments.js';
export const GET = handle(async (req) => json(hospitalAppointments(requireUser(req, 'receptionist'))));
