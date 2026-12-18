import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { doctorAppointments } from '@/lib/appointments.js';
export const GET = handle(async (req) => json(doctorAppointments(requireUser(req, 'doctor'))));
