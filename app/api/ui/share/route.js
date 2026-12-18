import { handle, json, body } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { shareCase } from '@/lib/intake.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req)=>json(shareCase(requireUser(req,'patient'),await body(req)),201));
