import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { nurseQueue } from '@/lib/doctor.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>json(nurseQueue(requireUser(req,'nurse'))));
