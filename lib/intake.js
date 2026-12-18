import { q, tx, now, J, audit } from './db.js';
import { HttpError } from './auth.js';
import { detectFlags, addFlags, flagsOf } from './flags.js';
import { LIVE } from './access.js';
import { botMode, mybotStart, mybotReply, botTurn, firstQuestion, mergeFacts, nextSlot, progress, extractSummary, llmMode, SLOTS } from './llm.js';

const turnsOf = (visitId) => q.all('SELECT seq,role,text,created_at,provider FROM turns WHERE visit_id=? ORDER BY seq', visitId);
const convo = (visitId) => { const c = q.get('SELECT * FROM conversations WHERE visit_id=?', visitId); return c && { ...c, facts: J(c.facts) }; };

// A conversation is a visit in its intake phase. The hospital is chosen later, when the patient shares (shareCase),
// but a hospital can still be given up front (older API / "find care" flow).
export function startIntake(user, { hospitalId, doctorId, mode, fresh } = {}) {
  let h = null;
  if (hospitalId) {
    h = q.get('SELECT * FROM hospitals WHERE id=?', hospitalId);
    if (!h) throw new HttpError(400, 'Choose a hospital');
    if (doctorId && !q.get("SELECT 1 x FROM users WHERE id=? AND role='doctor' AND hospital_id=?", doctorId, h.id)) throw new HttpError(400, 'That doctor does not work at this hospital');
  }
  const m = mode === 'voice' ? 'voice' : 'text';
  // Resume an unfinished draft instead of creating duplicates (unless a brand new conversation is requested).
  if (!fresh) {
    const open = h ? q.get("SELECT id FROM visits WHERE patient_id=? AND hospital_id=? AND status='intake' ORDER BY id DESC", user.patientId, h.id)
      : q.get("SELECT id FROM visits WHERE patient_id=? AND hospital_id IS NULL AND status='intake' AND source_visit_id IS NULL ORDER BY id DESC", user.patientId);
    if (open) return open.id;
  }
  return tx(() => {
    const r = q.run("INSERT INTO visits(patient_id,hospital_id,doctor_id,status,mode,title,created_at) VALUES(?,?,?,'intake',?,?,?)", user.patientId, h?.id ?? null, doctorId || null, m, 'New conversation', now());
    const id = Number(r.lastInsertRowid);
    q.run("INSERT INTO conversations(visit_id,state,facts,updated_at) VALUES(?, 'draft','{}',?)", id, now());
    q.run("INSERT INTO turns(visit_id,seq,role,text,provider,created_at) VALUES(?,1,'assistant',?,?,?)", id, firstQuestion(h?.name), 'system', now());
    audit(user.id, 'intake.start', id);
    return id;
  });
}
export function setMode(visit, mode) { q.run('UPDATE visits SET mode=? WHERE id=?', mode === 'voice' ? 'voice' : 'text', visit.id); return { ok: true }; }

export function getIntake(visit) {
  const c = convo(visit.id);
  const s = getSummary(visit.id);
  return { visitId: visit.id, status: visit.status, state: c.state, progress: progress(c.facts), turns: turnsOf(visit.id), summary: s || null, flags: flagsOf(visit.id) };
}

// Idempotent per clientMsgId: a retry returns the saved reply, or generates only the missing reply.
export async function sendMessage(user, visit, { text, clientMsgId }) {
  if (visit.status !== 'intake') throw new HttpError(409, 'This intake is finished');
  text = (text || '').trim();
  if (!text || text.length > 2000) throw new HttpError(400, 'Message must be 1-2000 characters');
  if (!clientMsgId || typeof clientMsgId !== 'string') throw new HttpError(400, 'clientMsgId required');
  let patientTurn = q.get("SELECT * FROM turns WHERE visit_id=? AND client_msg_id=? AND role='patient'", visit.id, clientMsgId);
  if (!patientTurn) {
    tx(() => {
      const seq = q.get('SELECT COALESCE(MAX(seq),0)+1 n FROM turns WHERE visit_id=?', visit.id).n;
      q.run("INSERT INTO turns(visit_id,seq,role,text,client_msg_id,created_at) VALUES(?,?, 'patient',?,?,?)", visit.id, seq, text, clientMsgId, now());
    });
    patientTurn = q.get("SELECT * FROM turns WHERE visit_id=? AND client_msg_id=? AND role='patient'", visit.id, clientMsgId);
  }
  const existing = q.get("SELECT * FROM turns WHERE visit_id=? AND seq=? AND role='assistant'", visit.id, patientTurn.seq + 1);
  if (existing) return getIntake(visit);
  const c = convo(visit.id);
  const hospital = (visit.hospital_id && q.get('SELECT name FROM hospitals WHERE id=?', visit.hospital_id)) || { name: null };
  const prior = turnsOf(visit.id).filter((t) => t.seq < patientTurn.seq);
  let r;
  try {
    let botReply;
    if (botMode() === 'mybot') {
      let bs = q.get('SELECT * FROM bot_sessions WHERE visit_id=?', visit.id);
      if (!bs) {
        const st = await mybotStart(null); // no patient name sent: keep identity out of the external bot
        q.run('INSERT OR IGNORE INTO bot_sessions(visit_id,bot_conversation_id,created_at) VALUES(?,?,?)', visit.id, st.botConversationId, now());
        bs = q.get('SELECT * FROM bot_sessions WHERE visit_id=?', visit.id);
      }
      botReply = await mybotReply(bs.bot_conversation_id, patientTurn.text);
    }
    r = await botTurn({ hospitalName: hospital.name, turns: prior, facts: c.facts, text: patientTurn.text, askedSlot: nextSlot(c.facts), seq: patientTurn.seq, botReply });
  } catch (e) {
    // transcript keeps the patient's turn; client retries with the same clientMsgId
    console.error('[intake] assistant call failed:', e && e.message);
    // a short, non-secret reason helps the person fix setup problems (bad key, rate limit, wrong model)
    const m = /error (\d{3})/.exec((e && e.message) || ''); const code = m ? +m[1] : 0;
    const hint = code === 401 || code === 403 ? 'The AI provider rejected the API key. Check GROQ_LLM_API_KEY in .env.local.' : code === 429 ? 'The AI provider is rate-limiting this key. Wait a minute and retry.' : code === 400 || code === 404 ? 'The AI provider rejected the request. Check the model name (GROQ_LLM_MODEL).' : /timeout|abort/i.test((e && e.message) || (e && e.name) || '') ? 'The AI provider timed out. Retry.' : '';
    throw new HttpError(502, 'The assistant could not reply. Your message is saved; please retry.', { retry: true, hint });
  }
  addFlags(visit.id, detectFlags(patientTurn.text), 'wording');
  if (r.emergency) addFlags(visit.id, ['Emergency reported by assistant'], 'bot');
  tx(() => {
    if (q.get("SELECT 1 x FROM turns WHERE visit_id=? AND seq=? AND role='assistant'", visit.id, patientTurn.seq + 1)) return; // concurrent retry
    const facts = mergeFacts(c.facts, r.updates, patientTurn.seq, r.correction);
    q.run("INSERT INTO turns(visit_id,seq,role,text,provider,created_at) VALUES(?,?,'assistant',?,?,?)", visit.id, patientTurn.seq + 1, r.reply, r.provider, now());
    q.run('UPDATE conversations SET facts=?, updated_at=? WHERE visit_id=?', JSON.stringify(facts), now(), visit.id);
  });
  return getIntake(visit);
}

// Finish intake -> one durable summary. Repeated calls never duplicate; failures keep the transcript and can be retried.
export async function finishIntake(user, visit) {
  if (!['intake', 'intake_complete'].includes(visit.status)) throw new HttpError(409, 'Intake already submitted');
  const c = convo(visit.id);
  if (!c.facts.complaint) throw new HttpError(400, 'Please describe your main problem before finishing');
  const existing = q.get('SELECT * FROM summaries WHERE visit_id=? AND version=1', visit.id);
  if (existing?.status === 'ready' || existing?.status === 'processing') return getSummary(visit.id);
  tx(() => {
    if (!existing) q.run("INSERT INTO summaries(visit_id,version,status) VALUES(?,1,'processing')", visit.id);
    else q.run("UPDATE summaries SET status='processing', error=NULL WHERE id=?", existing.id);
    q.run("UPDATE conversations SET state='finished', updated_at=? WHERE visit_id=?", now(), visit.id);
    const cp = c.facts.complaint?.value; const ct = Array.isArray(cp) ? cp.join(', ') : String(cp || '');
    q.run('UPDATE visits SET title=? WHERE id=?', ct.length > 70 ? ct.slice(0, 68) + '…' : ct || 'Conversation', visit.id);
    q.run("UPDATE visits SET status='intake_complete' WHERE id=?", visit.id);
  });
  try {
    const turns = turnsOf(visit.id);
    const { items, provider } = await extractSummary({ facts: c.facts, turns });
    const content = { items, missing: SLOTS.filter((s) => items[s].status === 'not_asked'), denied: SLOTS.filter((s) => items[s].status === 'denied') };
    q.run("UPDATE summaries SET status='ready', content=?, source_turns=?, provider=?, generated_at=?, error=NULL WHERE visit_id=? AND version=1",
      JSON.stringify(content), JSON.stringify(turns.map((t) => t.seq)), provider, now(), visit.id);
    audit(user.id, 'intake.summary_ready', visit.id);
  } catch (e) {
    q.run("UPDATE summaries SET status='failed', error=? WHERE visit_id=? AND version=1", 'Summary generation failed. Your conversation is saved; retry.', visit.id);
  }
  return getSummary(visit.id);
}
export function getSummary(visitId) {
  const s = q.get('SELECT * FROM summaries WHERE visit_id=? AND version=1', visitId);
  return s && { status: s.status, error: s.error, content: J(s.content), sourceTurns: J(s.source_turns), provider: s.provider, generatedAt: s.generated_at, version: s.version };
}

// Legacy: share a visit whose hospital was chosen at intake start.
export function shareVisit(user, visit, { doctorId }) {
  const s = getSummary(visit.id);
  if (!s || s.status !== 'ready') throw new HttpError(409, 'Finish the intake and wait for the summary before sharing');
  if (!visit.hospital_id) throw new HttpError(400, 'Choose a hospital to share with');
  if (doctorId && !q.get("SELECT 1 x FROM users WHERE id=? AND role='doctor' AND hospital_id=?", doctorId, visit.hospital_id)) throw new HttpError(400, 'That doctor does not work at this hospital');
  return tx(() => {
    if (!q.get('SELECT 1 x FROM grants g WHERE g.visit_id=? AND g.hospital_id=? AND ' + LIVE, visit.id, visit.hospital_id))
      q.run('INSERT INTO grants(visit_id,patient_id,hospital_id,doctor_id,active,created_at) VALUES(?,?,?,?,1,?)', visit.id, visit.patient_id, visit.hospital_id, doctorId || visit.doctor_id || null, now());
    if (doctorId) q.run('UPDATE visits SET doctor_id=? WHERE id=?', doctorId, visit.id);
    if (visit.status === 'intake_complete') q.run("UPDATE visits SET status='awaiting_checkin', shared_at=? WHERE id=?", now(), visit.id);
    audit(user.id, 'share.grant', visit.id, { hospitalId: visit.hospital_id, doctorId: doctorId || null });
    return { ok: true };
  });
}
const EXPIRY = { 'Until I revoke': 0, '7 days': 7, '30 days': 30 };
// Share records with a hospital and doctor. Creates the case (a visit) the hospital will work on:
//  * a finished conversation not yet shared is used as is;
//  * a conversation that was already shared (or revoked) is COPIED into a new visit, so each attendance has its own records;
//  * no conversation (reports only) creates a visit with an empty, clearly marked summary.
export function shareCase(user, { conversationId, hospitalId, doctorId, reportIds = [], concern = '', expires = 'Until I revoke' }) {
  const h = q.get('SELECT * FROM hospitals WHERE id=?', Number(hospitalId));
  if (!h) throw new HttpError(422, 'Choose a hospital', { errors: { hospitalId: 'Required' } });
  if (!doctorId || !q.get("SELECT 1 x FROM users WHERE id=? AND role='doctor' AND hospital_id=? AND status='active'", Number(doctorId), h.id)) throw new HttpError(422, 'Choose a doctor at this hospital', { errors: { doctorId: 'Required' } });
  if (!(expires in EXPIRY)) throw new HttpError(422, 'Choose how long access lasts');
  concern = String(concern || '').trim().slice(0, 200);
  if (!Array.isArray(reportIds) || reportIds.length > 20) throw new HttpError(400, 'reportIds must be a list of at most 20');
  const own = new Set(q.all('SELECT id FROM reports WHERE patient_id=? AND deleted=0', user.patientId).map((r) => r.id));
  for (const id of reportIds) if (!own.has(Number(id))) throw new HttpError(404, 'Report not found');
  let src = null;
  if (conversationId) {
    src = q.get('SELECT * FROM visits WHERE id=? AND patient_id=?', Number(conversationId), user.patientId);
    if (!src || src.intake_kind !== 'chat') throw new HttpError(404, 'Conversation not found');
    const s = getSummary(src.id); if (!s || s.status !== 'ready') throw new HttpError(409, 'Finish the conversation and wait for its summary before sharing');
  } else if (!reportIds.length) throw new HttpError(422, 'Choose at least one report or conversation to share');
  const days = EXPIRY[expires]; const exp = days ? new Date(Date.now() + days * 864e5).toISOString() : null;
  return tx(() => {
    let vid;
    if (src && src.hospital_id == null && src.status === 'intake_complete') vid = src.id;
    else {
      vid = Number(q.run("INSERT INTO visits(patient_id,status,mode,title,intake_kind,source_visit_id,created_at) VALUES(?,'intake_complete',?,?,?,?,?)", user.patientId, src?.mode || 'text', src?.title || 'Shared reports', src ? 'chat' : 'none', src?.id ?? null, now()).lastInsertRowid);
      if (src) {
        const c = q.get('SELECT facts FROM conversations WHERE visit_id=?', src.id);
        q.run("INSERT INTO conversations(visit_id,state,facts,updated_at) VALUES(?, 'finished',?,?)", vid, c.facts, now());
        for (const t of q.all('SELECT seq,role,text,provider,created_at FROM turns WHERE visit_id=? ORDER BY seq', src.id)) q.run('INSERT INTO turns(visit_id,seq,role,text,provider,created_at) VALUES(?,?,?,?,?,?)', vid, t.seq, t.role, t.text, t.provider, t.created_at);
        const sm = q.get('SELECT * FROM summaries WHERE visit_id=? AND version=1', src.id);
        q.run("INSERT INTO summaries(visit_id,version,status,content,source_turns,provider,generated_at) VALUES(?,1,'ready',?,?,?,?)", vid, sm.content, sm.source_turns, sm.provider, sm.generated_at);
        for (const f of q.all('SELECT flag,source,created_at FROM visit_flags WHERE visit_id=?', src.id)) q.run('INSERT INTO visit_flags(visit_id,flag,source,created_at) VALUES(?,?,?,?)', vid, f.flag, f.source, f.created_at);
      } else {
        const empty = { items: Object.fromEntries(SLOTS.map((k) => [k, { status: 'not_asked', value: null, sourceTurns: [] }])), missing: [...SLOTS], denied: [], note: 'No conversation was shared with this case.' };
        q.run("INSERT INTO conversations(visit_id,state,facts,updated_at) VALUES(?, 'finished','{}',?)", vid, now());
        q.run("INSERT INTO summaries(visit_id,version,status,content,source_turns,provider,generated_at) VALUES(?,1,'ready',?,'[]','none',?)", vid, JSON.stringify(empty), now());
      }
    }
    q.run("UPDATE visits SET hospital_id=?, doctor_id=?, concern=?, status='awaiting_checkin', shared_at=? WHERE id=?", h.id, Number(doctorId), concern || null, now(), vid);
    q.run('DELETE FROM visit_reports WHERE visit_id=?', vid);
    for (const id of reportIds) q.run('INSERT OR IGNORE INTO visit_reports(visit_id,report_id) VALUES(?,?)', vid, Number(id));
    const gid = Number(q.run('INSERT INTO grants(visit_id,patient_id,hospital_id,doctor_id,active,created_at,expires_at) VALUES(?,?,?,?,1,?,?)', vid, user.patientId, h.id, Number(doctorId), now(), exp).lastInsertRowid);
    audit(user.id, 'share.grant', vid, { hospitalId: h.id, doctorId: Number(doctorId), reports: reportIds.length, expires });
    return { caseId: vid, grantId: gid };
  });
}
export function revokeVisit(user, visit) {
  q.run('UPDATE grants SET active=0, revoked_at=? WHERE visit_id=? AND active=1', now(), visit.id);
  audit(user.id, 'share.revoke', visit.id);
  return { ok: true };
}
export { turnsOf };
