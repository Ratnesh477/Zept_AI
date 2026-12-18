import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { saveHospital } from '@/lib/directory.js';
export const PUT = handle(async (req, ctx) => json(saveHospital(requireUser(req, 'admin'), idOf(ctx), await body(req))));
