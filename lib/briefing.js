import crypto from 'node:crypto';
import { q, tx, now, J, audit } from './db.js';
import { authorizedPreviousVisits } from './access.js';
import { latestSubmitted } from './vitals.js';
import { getSummary, turnsOf } from './intake.js';
import { flagsOf } from './flags.js';
import { reportsOfVisit } from './reports.js';
import { profileForStaff } from './profile.js';
import { llmMode, complete, VITAL_UNITS, SLOTS } from './llm.js';
import { HttpError } from './auth.js';
import { faultOnce } from './fault.js';
import { enqueue, hasOpenJob } from './jobs.js';

const running = new Set();

// Distinct failure kinds, so the screen can say what went wrong without ever exposing a key or a stack trace.
class BriefingError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
function parseModelJson(txt) {
  const t = String(txt || '').trim();
  if (!t) throw new BriefingError('empty', 'model returned no text (it may have run out of tokens while thinking)');
  const m = /\{[\s\S]*\}/.exec(t.replace(/```(?:json)?/gi, ''));
  if (!m) throw new BriefingError('invalid', 'model reply contained no JSON');
  try { return JSON.parse(m[0]); } catch { throw new BriefingError('invalid', 'model reply was not valid JSON'); }
}
export function failureReason(e) {
  const msg = String(e?.message || e);
  const st = /provider error (\d{3})/.exec(msg)?.[1];
  if (st === '401' || st === '403') return `the AI provider rejected the API key (${st}). Check the key in .env.local`;
  if (st === '404') return 'the AI provider does not know that model name (404). Check the MODEL setting';
  if (st === '400') return 'the AI provider rejected the request (400). Check the model name';
  if (st === '429') return 'the AI provider rate limit was reached (429). Wait a minute and retry';
  if (st) return `the AI provider returned an error (${st})`;
  if (/timeout|aborted/i.test(msg)) return 'the AI provider timed out. Retry';
  if (/fetch failed|ECONN|ENOTFOUND/i.test(msg)) return 'the server could not reach the AI provider (network)';
  if (e instanceof BriefingError) return e.message;
  return 'unexpected error (see the server log)';
}

// Timeline of authorised previous visits: summaries, measurements, doctor notes, with source references.
export function historyFor(visit, doctorHospitalId) {
  return authorizedPreviousVisits(visit, doctorHospitalId).map((pv) => {
    const s = getSummary(pv.id); const vit = latestSubmitted(pv.id);
    const notes = q.all('SELECT id,text,updated_at FROM doctor_notes WHERE visit_id=? ORDER BY id', pv.id);
    const reports = reportsOfVisit(pv.id);
    return {
      reports,
      visitId: pv.id, date: pv.created_at, hospitalId: pv.hospital_id, status: pv.status,
      summary: s?.status === 'ready' ? s.content.items : null,
      vitals: vit ? { revision: vit.revision, values: vit.values, measuredAt: vit.measuredAt } : null,
      doctorNotes: notes.map((n) => ({ id: n.id, text: n.text, at: n.updated_at })),
      sources: [`visit:${pv.id}/summary:v${s?.version ?? 0}`, vit ? `visit:${pv.id}/vitals:r${vit.revision}` : null, ...notes.map((n) => `visit:${pv.id}/note:${n.id}`), ...reports.map((r) => `visit:${pv.id}/report:${r.id}`)].filter(Boolean),
    };
  });
}

export function flags(v) {
  const f = [];
  const add = (k, label, bad) => bad && f.push({ key: k, label, value: v[k], unit: VITAL_UNITS[k] });
  add('systolic', 'Systolic BP above typical adult range', v.systolic >= 140); add('systolic', 'Systolic BP below typical adult range', v.systolic < 90);
  add('diastolic', 'Diastolic BP above typical adult range', v.diastolic >= 90);
  add('glucoseMgDl', 'Glucose above typical range', v.glucoseMgDl >= 200); add('glucoseMgDl', 'Glucose below typical range', v.glucoseMgDl < 70);
  add('tempC', 'Temperature raised', v.tempC >= 38);
  add('pulse', 'Pulse above typical resting range', v.pulse > 100); add('pulse', 'Pulse below typical resting range', v.pulse < 50);
  add('spo2', 'Oxygen saturation below typical range', v.spo2 !== undefined && v.spo2 < 94);
  return f;
}

function gatherInputs(visit) {
  const patient = q.get('SELECT id,name,dob,sex FROM patients WHERE id=?', visit.patient_id);
  const summary = getSummary(visit.id); const vit = latestSubmitted(visit.id);
  if (!summary || summary.status !== 'ready') throw new HttpError(409, 'Initial summary is not ready');
  if (!vit) throw new HttpError(409, 'No submitted vitals');
  const history = historyFor(visit, visit.hospital_id);
  const turns = turnsOf(visit.id);
  const profile = profileForStaff(visit.patient_id);
  const refs = { profileUpdatedAt: profile?.updatedAt ?? null,  turnCount: turns.length, summaryVersion: summary.version, vitalsRevision: vit.revision, history: history.map((h) => h.sources) };
  const hash = crypto.createHash('sha256').update(JSON.stringify({ refs, patient })).digest('hex');
  return { patient, profile, summary, vit, history, turns, refs, hash };
}

async function generate(inp) {
  faultOnce('briefing');
  const { patient, profile, summary, vit, history } = inp;
  const it = summary.content.items; const val = (s) => (Array.isArray(it[s].value) ? it[s].value.join(', ') : it[s].value);
  const bmi = vit.values.weightKg / ((vit.values.heightCm / 100) ** 2);
  if (llmMode() === 'live') {
    const sys = 'You write a pre-consultation briefing for a doctor from structured inputs. Use ONLY the supplied facts; cite sourceIds from the provided list; never invent history; report files are references only (names, never contents); no diagnosis, no risk scores or probabilities. Reply ONLY JSON: {"headline":string,"narrative":string,"historyHighlights":[{"visitId":number,"line":string,"sourceIds":string[]}],"missingInformation":string[]}';
    const txt = await complete(sys, [{ role: 'user', content: JSON.stringify({ patient, profile, summary: summary.content.items, vitals: vit, history }) }], 2500);
    const j = parseModelJson(txt);
    if (typeof j.headline !== 'string' || !j.headline.trim()) throw new BriefingError('invalid', 'model reply had no headline');
    // Citations are checked, not trusted: an id we never supplied is dropped (and counted), instead of discarding a good briefing.
    const valid = new Set(history.flatMap((h) => h.sources)); const known = new Set(history.map((h) => h.visitId)); let droppedCitations = 0;
    const highlights = (Array.isArray(j.historyHighlights) ? j.historyHighlights : []).filter((h) => h && typeof h.line === 'string' && known.has(Number(h.visitId))).map((h) => {
      const ids = (Array.isArray(h.sourceIds) ? h.sourceIds : []).filter((x) => { const ok = valid.has(x); if (!ok) droppedCitations++; return ok; });
      return { visitId: Number(h.visitId), line: h.line, sourceIds: ids };
    });
    return { provider: 'live', content: { headline: j.headline.trim(), narrative: typeof j.narrative === 'string' ? j.narrative : '', historyHighlights: highlights, missingInformation: Array.isArray(j.missingInformation) ? j.missingInformation.map(String) : [], ...(droppedCitations ? { droppedCitations } : {}) } };
  }
  return {
    provider: 'mock',
    content: {
      headline: `${val('complaint') || 'Presenting problem not recorded'}${it.duration.status === 'answered' ? ` (${val('duration')})` : ''}`,
      narrative: `Patient reports: ${SLOTS.map((s) => it[s].status === 'answered' ? `${s} - ${val(s)}` : it[s].status === 'denied' ? `${s} - denied` : `${s} - not asked`).join('; ')}.`,
      historyHighlights: history.map((h) => ({ visitId: h.visitId, date: h.date,
        line: `${h.summary?.complaint?.value ?? 'No summary'}${h.vitals ? `; BP ${h.vitals.values.systolic}/${h.vitals.values.diastolic}, glucose ${h.vitals.values.glucoseMgDl}` : ''}${h.doctorNotes.length ? `; note: ${h.doctorNotes[h.doctorNotes.length - 1].text.slice(0, 120)}` : ''}`,
        sourceIds: h.sources })),
      missingInformation: SLOTS.filter((s) => it[s].status === 'not_asked'),
      bmi: Math.round(bmi * 10) / 10,
    },
  };
}

// Creates (or reuses) the briefing for the current inputs. Unchanged inputs => no regeneration.
export async function ensureBriefing(visit, { retry = false } = {}) {
  if (running.has(visit.id)) return getBriefing(visit.id);
  const inp = gatherInputs(visit);
  const latest = q.get('SELECT * FROM briefings WHERE visit_id=? ORDER BY version DESC', visit.id);
  if (latest && latest.input_hash === inp.hash && (latest.status === 'ready' || latest.status === 'processing')) return getBriefing(visit.id);
  if (latest && latest.input_hash === inp.hash && latest.status === 'failed' && !retry) return getBriefing(visit.id);
  running.add(visit.id);
  let id, version;
  try {
    tx(() => {
      if (latest?.status === 'ready') q.run("UPDATE briefings SET status='stale' WHERE id=?", latest.id);
      if (latest && latest.input_hash === inp.hash && latest.status === 'failed') { id = latest.id; version = latest.version; q.run("UPDATE briefings SET status='processing', error=NULL WHERE id=?", id); }
      else { version = (latest?.version || 0) + 1; id = Number(q.run("INSERT INTO briefings(visit_id,version,status,input_hash) VALUES(?,?,'processing',?)", visit.id, version, inp.hash).lastInsertRowid); }
      if (['briefing_pending', 'briefing_failed', 'ready_for_doctor'].includes(visit.status)) q.run("UPDATE visits SET status='briefing_pending' WHERE id=?", visit.id);
    });
    const { content, provider } = await generate(inp);
    content.vitals = { revision: inp.vit.revision, measuredAt: inp.vit.measuredAt, values: inp.vit.values, units: VITAL_UNITS, flags: flags(inp.vit.values) };
    content.disclaimer = 'Decision support only. Not a diagnosis. Flags compare measurements with typical adult reference ranges; no risk score is calculated.';
    content.reportReferences = reportsOfVisit(visit.id).map((r) => ({ id: r.id, name: r.name })); // references only: files are not read or summarised
    content.redFlags = flagsOf(visit.id).map((f) => f.flag);
    // sources the previous version relied on that are no longer available (e.g. access revoked) are called out, never silently dropped
    const prevRefs = latest ? J(latest.source_refs) : null;
    if (prevRefs?.history) { const now_ = new Set(inp.refs.history.flat()); content.droppedSources = prevRefs.history.flat().filter((x) => !now_.has(x)); }
    tx(() => {
      q.run("UPDATE briefings SET status='ready', content=?, source_refs=?, provider=?, generated_at=?, error=NULL WHERE id=?", JSON.stringify(content), JSON.stringify(inp.refs), provider, now(), id);
      q.run("UPDATE visits SET status='ready_for_doctor' WHERE id=? AND status IN('briefing_pending','briefing_failed')", visit.id);
      audit(null, 'briefing.ready', visit.id, { version });
    });
  } catch (e) {
    console.error('[briefing] visit', visit.id, 'failed:', e && e.stack || e);
    q.run("UPDATE briefings SET status='failed', error=? WHERE id=?", `Briefing generation failed: ${failureReason(e)}. Inputs are saved; retry.`, id ?? -1);
    q.run("UPDATE visits SET status='briefing_failed' WHERE id=? AND status='briefing_pending'", visit.id);
  } finally { running.delete(visit.id); }
  return getBriefing(visit.id);
}

export function getBriefing(visitId) {
  const b = q.get('SELECT * FROM briefings WHERE visit_id=? ORDER BY version DESC', visitId);
  if (!b) return null;
  return { version: b.version, status: b.status, error: b.error, content: J(b.content), sourceRefs: J(b.source_refs), provider: b.provider, generatedAt: b.generated_at };
}
// Queue a briefing job and make the new state visible straight away (the caller does not wait for the AI).
export function requestBriefing(visit, { retry = false } = {}) {
  tx(() => {
    const latest = q.get('SELECT * FROM briefings WHERE visit_id=? ORDER BY version DESC', visit.id);
    if (latest?.status === 'ready') q.run("UPDATE briefings SET status='stale' WHERE id=?", latest.id);
    q.run("UPDATE visits SET status='briefing_pending' WHERE id=? AND status IN('awaiting_vitals','briefing_failed','ready_for_doctor')", visit.id);
    enqueue('briefing', visit.id, { retry });
  });
  return { status: 'processing', version: (q.get('SELECT MAX(version) v FROM briefings WHERE visit_id=?', visit.id)?.v || 0) + 1 };
}
// Cheap check used on every doctor open: if inputs changed, queue a new version (never blocks) and return what exists now.
export async function refreshIfInputsChanged(visit) {
  const b = q.get('SELECT * FROM briefings WHERE visit_id=? ORDER BY version DESC', visit.id);
  if (!b || b.status === 'processing' || hasOpenJob('briefing', visit.id)) return getBriefing(visit.id);
  try { const inp = gatherInputs(visit); if (inp.hash !== b.input_hash && b.status !== 'failed') { requestBriefing(visit); return getBriefing(visit.id); } } catch { /* inputs unavailable: keep current state */ }
  return getBriefing(visit.id);
}
