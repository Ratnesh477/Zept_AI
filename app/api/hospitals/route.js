import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { directory } from '@/lib/directory.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req) => { requireUser(req, 'patient', 'receptionist', 'admin'); return json(directory()); });
