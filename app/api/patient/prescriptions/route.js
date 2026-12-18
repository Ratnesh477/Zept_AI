import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { prescriptionsForPatient } from '@/lib/prescriptions.js';
export const GET = handle(async (req) => json(prescriptionsForPatient(requireUser(req, 'patient').patientId)));
