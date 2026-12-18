import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { hospitalInquiries } from '@/lib/inquiries.js';
export const GET = handle(async (req) => json(hospitalInquiries(requireUser(req, 'receptionist'))));
