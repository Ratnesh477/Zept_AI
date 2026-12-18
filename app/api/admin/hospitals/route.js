import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { saveHospital, adminHospitals } from '@/lib/directory.js';
export const GET = handle(async (req) => { requireUser(req, 'admin'); return json(adminHospitals()); });
export const POST = handle(async (req) => json(saveHospital(requireUser(req, 'admin'), null, await body(req)), 201));
