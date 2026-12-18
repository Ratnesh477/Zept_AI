import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { accessOverview } from '@/lib/privacy.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req) => json(accessOverview(requireUser(req, 'patient'))));
