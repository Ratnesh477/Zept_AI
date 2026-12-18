import { handle, json, body } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { getProfile, saveProfile } from '@/lib/profile.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req) => json(getProfile(requireUser(req, 'patient'))));
export const PUT = handle(async (req) => { const u = requireUser(req, 'patient'); return json(saveProfile(u, await body(req))); });
