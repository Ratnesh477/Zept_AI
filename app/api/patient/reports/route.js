import { handle, json } from '@/lib/http.js';
import { requireUser, HttpError } from '@/lib/auth.js';
import { listReports, addReport, MAX_BYTES } from '@/lib/reports.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req) => json(listReports(requireUser(req, 'patient').patientId)));
export const POST = handle(async (req) => {
  const u = requireUser(req, 'patient');
  const len = Number(req.headers.get('content-length') || 0); if (len > MAX_BYTES + 1024 * 64) throw new HttpError(413, 'File is larger than 5 MB');
  let form; try { form = await req.formData(); } catch { throw new HttpError(400, 'Expected a file upload'); }
  const f = form.get('file'); if (!f || typeof f === 'string') throw new HttpError(422, 'Choose a file');
  const g = (k) => { const v = form.get(k); return typeof v === 'string' ? v : ''; };
  return json(addReport(u, f.name, Buffer.from(await f.arrayBuffer()), { title: g('title'), category: g('category'), provider: g('provider'), date: g('date') }), 201);
});
