import { handle, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { visitFor, authorizedPreviousVisits } from '@/lib/access.js';
import { fileFor } from '@/lib/reports.js';
import { audit, q } from '@/lib/db.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async (req, ctx) => { const u = requireUser(req); const v = visitFor(u, idOf(ctx)); const rid = idOf(ctx, 'rid');
  let r;
  if (u.role === 'patient') r = fileFor(rid, { patientId: u.patientId });
  else {
    // current visit's reports, or (doctor only) reports attached to an earlier visit this hospital is still authorised for
    const prev = u.role === 'doctor' ? authorizedPreviousVisits(v, u.hospitalId).map((p) => p.id) : [];
    const at = [v.id, ...prev].find((vid) => q.get('SELECT 1 x FROM visit_reports WHERE visit_id=? AND report_id=?', vid, rid));
    r = fileFor(rid, { visitId: at ?? v.id });
  }
  if (u.role !== 'patient') audit(u.id, 'report.download', v.id, { reportId: r.id });
  return new Response(r.data, { headers: { 'content-type': r.mime, 'content-disposition': `inline; filename="${r.name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } }); });
