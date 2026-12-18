import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { doctorQueue } from '@/lib/doctor.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>json(doctorQueue(requireUser(req,'doctor'))));
