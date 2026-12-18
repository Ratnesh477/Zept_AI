import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { prescriptionsByDoctor } from '@/lib/prescriptions.js';
export const GET = handle(async (req) => json(prescriptionsByDoctor(requireUser(req, 'doctor'))));
