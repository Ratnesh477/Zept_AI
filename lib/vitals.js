import { q, tx, now, J, audit } from './db.js';
import { HttpError } from './auth.js';

// Server-side validation of measured vitals (units fixed; the client cannot change them).
export const RULES = {
  heightCm: [50, 250, true], weightKg: [2, 400, true], systolic: [60, 260, true], diastolic: [30, 160, true],
  glucoseMgDl: [20, 700, true], tempC: [30, 45, true], pulse: [20, 250, true], spo2: [50, 100, false],
};
export function validateVitals(v, { measuredAt }) {
  const errors = {}; const out = {};
  for (const [k, [lo, hi, req]] of Object.entries(RULES)) {
    const raw = v?.[k];
    if (raw === undefined || raw === null || raw === '') { if (req) errors[k] = 'Required'; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < lo || n > hi) errors[k] = `Must be between ${lo} and ${hi}`; else out[k] = n;
  }
  if (v?.glucoseType !== undefined && v.glucoseType !== '' && v.glucoseType !== null) { if (!['Fasting', 'Random', 'Post-meal'].includes(v.glucoseType)) errors.glucoseType = 'Choose Fasting, Random or Post-meal'; else out.glucoseType = v.glucoseType; }
  if (out.systolic && out.diastolic && out.systolic <= out.diastolic) errors.systolic = 'Systolic must be above diastolic';
  const t = Date.parse(measuredAt);
  if (!measuredAt || Number.isNaN(t)) errors.measuredAt = 'Measurement time required';
  else if (t > Date.now() + 5 * 60e3) errors.measuredAt = 'Measurement time cannot be in the future';
  if (Object.keys(errors).length) throw new HttpError(422, 'Please fix the highlighted measurements', { errors });
  return out;
}
const mapRow = (r) => r && { revision: r.revision, status: r.status, values: J(r.vals), measuredAt: r.measured_at, nurseId: r.nurse_id, notes: r.notes, createdAt: r.created_at };
export const latestSubmitted = (visitId) => mapRow(q.get("SELECT * FROM vitals WHERE visit_id=? AND status='submitted' ORDER BY revision DESC", visitId));
export const draftOf = (visitId) => mapRow(q.get("SELECT * FROM vitals WHERE visit_id=? AND status='draft'", visitId));
export const vitalsHistory = (visitId) => q.all("SELECT * FROM vitals WHERE visit_id=? AND status='submitted' ORDER BY revision", visitId).map(mapRow);

// Drafts are not validated strictly (partial is fine) and never trigger generation.
export function saveDraft(user, visit, { values, measuredAt, notes }) {
  if (!['awaiting_vitals', 'briefing_pending', 'briefing_failed', 'ready_for_doctor'].includes(visit.status)) throw new HttpError(409, 'Visit is not ready for vitals');
  const d = q.get("SELECT id FROM vitals WHERE visit_id=? AND status='draft'", visit.id);
  const sub = latestSubmitted(visit.id);
  const vals = JSON.stringify(values || {});
  if (d) q.run('UPDATE vitals SET vals=?, measured_at=?, notes=?, nurse_id=? WHERE id=?', vals, measuredAt || null, notes || null, user.id, d.id);
  else q.run("INSERT INTO vitals(visit_id,revision,status,vals,measured_at,nurse_id,notes,created_at) VALUES(?,?,'draft',?,?,?,?,?)", visit.id, (sub?.revision || 0) + 1000000, vals, measuredAt || null, user.id, notes || null, now());
  return { ok: true };
}

// Submit = validate -> atomic save (new revision) -> ONLY THEN the caller starts the briefing job.
// expectedRevision protects against two nurses overwriting each other.
export function submitVitals(user, visit, { values, measuredAt, notes, expectedRevision }) {
  if (!['awaiting_vitals', 'briefing_pending', 'briefing_failed', 'ready_for_doctor'].includes(visit.status)) throw new HttpError(409, 'Visit is not ready for vitals');
  const clean = validateVitals(values, { measuredAt });
  return tx(() => {
    const cur = latestSubmitted(visit.id)?.revision || 0;
    if (Number(expectedRevision ?? 0) !== cur) throw new HttpError(409, 'Vitals were changed by someone else. Reload and review.', { currentRevision: cur });
    q.run("INSERT INTO vitals(visit_id,revision,status,vals,measured_at,nurse_id,notes,created_at) VALUES(?,?,'submitted',?,?,?,?,?)", visit.id, cur + 1, JSON.stringify(clean), measuredAt, user.id, notes || null, now());
    q.run("DELETE FROM vitals WHERE visit_id=? AND status='draft'", visit.id);
    if (visit.status === 'awaiting_vitals') q.run("UPDATE visits SET status='briefing_pending' WHERE id=?", visit.id);
    audit(user.id, 'vitals.submit', visit.id, { revision: cur + 1 });
    return { revision: cur + 1 };
  });
}
