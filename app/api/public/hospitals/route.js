import { q } from '@/lib/db.js';
import { handle, json } from '@/lib/http.js';
export const dynamic = 'force-dynamic';
// Names only, so a staff member can say where they work when asking for an account. No patient data, no staff names.
export const GET = handle(async () => json(q.all('SELECT id,name,city FROM hospitals ORDER BY name').map((h) => ({ id: String(h.id), name: h.name, city: h.city || '' }))));
