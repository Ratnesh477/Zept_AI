import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { adminCases } from '@/lib/directory.js';
export const GET = handle(async (req) => { requireUser(req, 'admin'); return json(adminCases()); });
