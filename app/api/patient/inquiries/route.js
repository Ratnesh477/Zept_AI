import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { myInquiries, startInquiry } from '@/lib/inquiries.js';
export const GET = handle(async (req) => json(myInquiries(requireUser(req, 'patient'))));
export const POST = handle(async (req) => json(startInquiry(requireUser(req, 'patient'), await body(req)), 201));
