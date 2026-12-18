import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { myAppointments, book } from '@/lib/appointments.js';
export const GET = handle(async (req) => json(myAppointments(requireUser(req, 'patient'))));
export const POST = handle(async (req) => json(book(requireUser(req, 'patient'), await body(req)), 201));
