import { handle, json, body } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { listMeds, addMed } from '@/lib/meds.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>json(listMeds(requireUser(req,'patient').patientId)));
export const POST=handle(async(req)=>json(addMed(requireUser(req,'patient'),await body(req)),201));
