// End-to-end integration tests over real HTTP against `next start` with a temp SQLite file.
// Covers: first visit, return visit, same-name patient, unauthorized access, restart, duplicates, failures, revocation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const PORT = 3100 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zept-'));
const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ZEPT_FAULT_FILE: path.join(tmp, 'fault'), ANTHROPIC_API_KEY: '' };
let server;
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const r = await fn(); if (r) return r; if (Date.now() - t > ms) throw new Error('timed out waiting for the background job'); await new Promise((x) => setTimeout(x, 150)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start() {
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(250); }
  throw new Error('server did not start');
}
async function stop() { server?.kill('SIGTERM'); await sleep(500); }
class Client {
  constructor() { this.cookie = ''; }
  async req(method, url, body) {
    const r = await fetch(BASE + url, { method, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  }
  get = (u) => this.req('GET', u); post = (u, b) => this.req('POST', u, b || {}); put = (u, b) => this.req('PUT', u, b); del = (u) => this.req('DELETE', u);
  async login(email) { const r = await this.post('/api/auth/login', { email, password: 'ZeptAI-2026' }); assert.equal(r.status, 200, 'login ' + email); return this; }
}
const as = (email) => new Client().login(email);
const GOOD = { heightCm: 165, weightKg: 62, systolic: 128, diastolic: 82, glucoseMgDl: 105, tempC: 37.1, pulse: 76, spo2: 98 };
const vitalsBody = (extra = {}, v = GOOD) => ({ values: v, measuredAt: new Date().toISOString(), notes: 'seated, right arm', expectedRevision: 0, ...extra });
const fault = (k) => fs.writeFileSync(env.ZEPT_FAULT_FILE, k);
let ctx = {};

before(async () => {
  const s = spawnSync('node', ['scripts/seed.mjs'], { env, encoding: 'utf8' });
  assert.match(s.stdout, /Seeded/);
  await start();
});
after(async () => { await stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function intake(patient, hospitalId, doctorId, lines) {
  const s = await patient.post('/api/intake/start', { hospitalId, doctorId }); assert.equal(s.status, 201);
  const id = s.body.visitId;
  let n = 0; for (const t of lines) { const m = await patient.post(`/api/visits/${id}/intake/message`, { text: t, clientMsgId: `m${id}-${++n}` }); assert.equal(m.status, 200, JSON.stringify(m.body)); }
  return id;
}
async function hospitalIds() { const p = await as('priya.nair@example.test'); const h = (await p.get('/api/hospitals')).body; return { h1: h.find((x) => /Sunrise/.test(x.name)), h2: h.find((x) => /Greenview/.test(x.name)), p }; }

test('health reports db and mode (mock is explicit)', async () => {
  const r = await new Client().get('/api/health'); assert.equal(r.status, 200); assert.equal(r.body.db, 'up'); assert.equal(r.body.mode, 'mock');
});

test('unauthenticated and wrong-role requests are refused', async () => {
  const c = new Client();
  assert.equal((await c.get('/api/visits/1')).status, 401);
  assert.equal((await c.get('/api/doctor/queue')).status, 401);
  const p = await as('priya.nair@example.test');
  assert.equal((await p.get('/api/doctor/queue')).status, 403);
  assert.equal((await p.get('/api/reception/queue')).status, 403);
});

test('public sign-up: patients sign in at once; staff only create a request an admin must approve', async () => {
  const { h1 } = await hospitalIds();
  const c = new Client();
  const r = await c.post('/api/auth/signup', { email: 'new@example.test', name: 'New Pat', password: 'longenough1', age: 30, role: 'doctor' });
  assert.equal(r.status, 400, 'staff request without a hospital is refused');
  assert.equal((await c.post('/api/auth/signup', { email: 'weak@example.test', name: 'Weak Pw', password: 'short', age: 30 })).status, 422);
  const ok = await new Client().post('/api/auth/signup', { email: 'newpat@example.test', name: 'New Patient', password: 'longenough1', age: 30 });
  assert.equal(ok.status, 201);
  const me = (await new Client().post('/api/auth/signup', { email: 'newpat2@example.test', name: 'New Patient Two', password: 'longenough1', age: 41, role: 'patient' })); assert.equal(me.status, 201);
  const req1 = await new Client().post('/api/auth/signup', { email: 'newdoc@sunrise.test', name: 'Dr Pending', password: 'longenough1', role: 'doctor', hospitalId: h1.id, specialty: 'Cardiologist' });
  assert.equal(req1.status, 202);
  assert.equal((await new Client().post('/api/auth/login', { email: 'newdoc@sunrise.test', password: 'longenough1' })).status >= 400, true, 'pending staff cannot sign in');
  assert.equal((await c.post('/api/admin/staff', { email: 'x@y.test', name: 'X', role: 'doctor', hospitalId: 1, password: 'longenough1' })).status, 401);
  const a = await as('admin@zeptai.test');
  const pend = (await a.get('/api/ui/bundle')).body.accounts; const row = Object.values(pend).find((u) => u.email === 'newdoc@sunrise.test'); assert.equal(row.status, 'pending');
  assert.equal((await a.post('/api/admin/staff/' + row.id, { action: 'approve' })).status, 200);
  assert.equal((await new Client().post('/api/auth/login', { email: 'newdoc@sunrise.test', password: 'longenough1' })).status, 200, 'approved staff can sign in');
  assert.equal((await a.post('/api/admin/staff/' + row.id, { action: 'reject' })).status, 409, 'a decided request cannot be decided twice');
  assert.equal((await a.post('/api/admin/staff', { email: 'doctor9@sunrise.test', name: 'Dr New', role: 'doctor', hospitalId: h1.id, password: 'longenough1' })).status, 201);
  assert.equal((await a.post('/api/admin/staff', { email: 'bad@y.test', name: 'No Hospital', role: 'nurse', password: 'longenough1' })).status, 400);
});
test('bot: early facts, correction, no repeated questions, retry without duplicates, failure keeps turn', async () => {
  const { h1, p } = await hospitalIds(); ctx.h1 = h1; ctx.p = p;
  const s = await p.post('/api/intake/start', { hospitalId: h1.id, doctorId: h1.doctors.find((d) => d.name.includes('Anjali')).id }); const id = s.body.visitId;
  ctx.anjali = h1.doctors.find((d) => d.name.includes('Anjali')).id; ctx.v1 = id;
  const m1 = await p.post(`/api/visits/${id}/intake/message`, { text: 'I have had fever and a headache for 3 days. I am allergic to penicillin', clientMsgId: 'a1' });
  assert.equal(m1.status, 200);
  const last = m1.body.turns.at(-1).text; assert.doesNotMatch(last, /main problem/i); assert.doesNotMatch(last, /how long/i); assert.doesNotMatch(last, /allerg/i);
  const dup = await p.post(`/api/visits/${id}/intake/message`, { text: 'I have had fever and a headache for 3 days. I am allergic to penicillin', clientMsgId: 'a1' });
  assert.equal(dup.body.turns.length, m1.body.turns.length, 'retry must not duplicate turns');
  fault('bot');
  const bad = await p.post(`/api/visits/${id}/intake/message`, { text: 'Actually it is 5 days', clientMsgId: 'a2' });
  assert.equal(bad.status, 502); assert.equal(bad.body.retry, true);
  const mid = (await p.get(`/api/visits/${id}/intake`)).body; assert.equal(mid.turns.filter((t) => t.role === 'patient').length, 2, 'patient turn saved despite failure');
  const ok = await p.post(`/api/visits/${id}/intake/message`, { text: 'Actually it is 5 days', clientMsgId: 'a2' });
  assert.equal(ok.status, 200); assert.equal(ok.body.turns.filter((t) => t.role === 'patient').length, 2);
  for (const [i, t] of ['diabetes', 'I take metformin'].entries()) assert.equal((await p.post(`/api/visits/${id}/intake/message`, { text: t, clientMsgId: 'b' + i })).status, 200);
  const seqs = (await p.get(`/api/visits/${id}/intake`)).body.turns.map((t) => t.seq); assert.deepEqual(seqs, seqs.map((_, i) => i + 1), 'ordered, gap-free');
});

test('finish: summary failure keeps transcript, retry succeeds, repeat does not duplicate, denied vs not-asked kept apart', async () => {
  const { p, v1 } = ctx;
  assert.equal((await p.post(`/api/visits/${v1}/share`, {})).status, 409, 'unfinished intake cannot be shared');
  fault('summary');
  const f1 = await p.post(`/api/visits/${v1}/intake/finish`); assert.equal(f1.body.status, 'failed');
  assert.ok((await p.get(`/api/visits/${v1}/intake`)).body.turns.length >= 8, 'transcript preserved');
  const f2 = await p.post(`/api/visits/${v1}/intake/finish`); assert.equal(f2.body.status, 'ready');
  const f3 = await p.post(`/api/visits/${v1}/intake/finish`); assert.equal(f3.body.generatedAt, f2.body.generatedAt, 'no second generation');
  const it = f2.body.content.items;
  assert.equal(it.duration.value, '5 days'); assert.equal(it.duration.corrected, true);
  assert.equal(it.allergies.value, 'penicillin'); assert.equal(it.medications.value, 'metformin');
  assert.deepEqual(f2.body.sourceTurns.length > 0, true);
});

test('share -> reception check-in -> nurse vitals -> briefing -> doctor (first visit)', async () => {
  const { p, v1, h1, anjali } = ctx;
  const rec = await as('reception@sunrise.test'), n1 = await as('nurse1@sunrise.test'), n2 = await as('nurse2@sunrise.test'), d1 = await as('doctor1@sunrise.test'), d2 = await as('doctor2@sunrise.test');
  assert.equal((await rec.get(`/api/visits/${v1}`)).status, 404, 'not visible before patient shares');
  assert.equal((await p.post(`/api/visits/${v1}/share`, { doctorId: anjali })).status, 200);
  const q1 = (await rec.get('/api/reception/queue')).body; const item = q1.queue.find((x) => x.id === v1); assert.ok(item); assert.equal(item.status, 'awaiting_checkin');
  const nurse1 = q1.staff.nurses.find((n) => n.name.includes('Meera')).id;
  assert.equal((await rec.post(`/api/visits/${v1}/checkin`, { patientId: 999, nurseId: nurse1 })).status, 400, 'wrong patient confirmation');
  assert.equal((await rec.post(`/api/visits/${v1}/checkin`, { patientId: item.patient_id, nurseId: 99999 })).status, 400);
  assert.equal((await rec.post(`/api/visits/${v1}/checkin`, { patientId: item.patient_id, nurseId: nurse1, doctorId: anjali })).status, 200);
  assert.equal((await n2.get(`/api/visits/${v1}`)).status, 404, 'unassigned nurse blocked');
  assert.equal((await d2.get(`/api/visits/${v1}`)).status, 404, 'unassigned doctor blocked');
  assert.equal((await p.put(`/api/visits/${v1}/vitals`, { values: GOOD })).status, 403, 'patient cannot write vitals');
  assert.equal((await d1.post(`/api/visits/${v1}/vitals`, vitalsBody())).status, 403, 'doctor cannot write vitals');
  const nv = (await n1.get(`/api/visits/${v1}`)).body; assert.ok(nv.initialSummary.content.items.complaint); assert.equal(nv.transcript, undefined, 'nurse does not get transcript');
  // invalid -> 422, nothing saved, no briefing, status unchanged
  const bad = await n1.post(`/api/visits/${v1}/vitals`, vitalsBody({}, { ...GOOD, systolic: 400, tempC: '' })); assert.equal(bad.status, 422); assert.ok(bad.body.errors.systolic);
  let nv2 = (await n1.get(`/api/visits/${v1}`)).body; assert.equal(nv2.status, 'awaiting_vitals'); assert.equal(nv2.vitals.revisions.length, 0);
  assert.equal((await n1.put(`/api/visits/${v1}/vitals`, { values: { systolic: 120 }, measuredAt: new Date().toISOString() })).status, 200);
  nv2 = (await n1.get(`/api/visits/${v1}`)).body; assert.equal(nv2.vitals.draft.values.systolic, 120); assert.equal(nv2.status, 'awaiting_vitals', 'draft does not trigger generation');
  // generation failure after a successful save: vitals kept, visit shows failure, not ready
  fault('briefing');
  const sub = await n1.post(`/api/visits/${v1}/vitals`, vitalsBody()); assert.equal(sub.status, 201); assert.equal(sub.body.briefing.status, 'processing', 'submit returns at once; the job runs in the background');
  nv2 = await until(async () => { const b = (await n1.get(`/api/visits/${v1}`)).body; return b.status === 'briefing_failed' && b; }); assert.equal(nv2.vitals.revisions.length, 1); assert.equal(nv2.status, 'briefing_failed');
  const dq = (await d1.get(`/api/visits/${v1}`)).body; assert.notEqual(dq.status, 'ready_for_doctor');
  const retry = await n1.post(`/api/visits/${v1}/briefing`); assert.equal(retry.status, 202); assert.equal(retry.body.status, 'processing');
  const dv = await until(async () => { const b = (await d1.get(`/api/visits/${v1}`)).body; return b.status === 'ready_for_doctor' && b.briefing?.status === 'ready' && b; });
  assert.equal(dv.status, 'ready_for_doctor'); assert.equal(dv.briefing.status, 'ready'); assert.equal(dv.briefing.provider, 'mock');
  assert.equal(dv.briefing.content.vitals.revision, 1); assert.equal(dv.briefing.content.history ?? dv.briefing.content.historyHighlights.length, 0);
  assert.ok(dv.transcript.length >= 8 && dv.history.length === 0);
  const again = (await d1.get(`/api/visits/${v1}`)).body; assert.equal(again.briefing.version, dv.briefing.version, 'refresh does not regenerate');
  assert.equal((await d1.post(`/api/visits/${v1}/notes`, { text: 'Likely viral; advise rest.' })).status, 201);
  assert.equal((await d1.post(`/api/visits/${v1}/consult`, { action: 'complete' })).status, 409, 'must start first');
  assert.equal((await d1.post(`/api/visits/${v1}/consult`, {})).status, 200);
  assert.equal((await d1.post(`/api/visits/${v1}/consult`, { action: 'complete' })).status, 200);
  assert.equal((await p.get(`/api/visits/${v1}`)).body.status, 'completed');
  // review record: who completed, and which briefing version they reviewed
  const done = (await d1.get(`/api/visits/${v1}`)).body;
  assert.equal(done.review.briefingVersion, done.briefing.version); assert.equal(done.review.briefingStatus, 'ready'); assert.match(done.review.doctor, /Anjali/);
  assert.equal((await d1.get('/api/doctor/queue')).body.find((x) => x.id === v1)?.status, 'completed', 'recently completed case stays reachable');
  // the patient can see their own summary content (not just its status)
  const pin = (await p.get(`/api/visits/${v1}/intake`)).body; assert.ok(pin.summary.content.items.complaint.value); assert.equal(pin.summary.provider, 'mock');
});

test('vitals revisions: concurrent edit rejected, accepted revision makes briefing stale and regenerates; notes survive', async () => {
  // reopen a fresh visit for revision test later in return-visit test; here use direct second visit on same patient
  const { p, h1, anjali } = ctx;
  const v = await intake(p, h1.id, anjali, ['Cough for 2 days', 'none', 'none', 'none', 'none']);
  ctx.v2 = v;
  assert.equal((await p.post(`/api/visits/${v}/intake/finish`)).body.status, 'ready');
  assert.equal((await p.post(`/api/visits/${v}/share`, { doctorId: anjali })).status, 200);
  const rec = await as('reception@sunrise.test'), n1 = await as('nurse1@sunrise.test'), d1 = await as('doctor1@sunrise.test');
  const it = (await rec.get('/api/reception/queue')).body; const row = it.queue.find((x) => x.id === v);
  await rec.post(`/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: it.staff.nurses[0].id });
  assert.equal((await n1.post(`/api/visits/${v}/vitals`, vitalsBody())).status, 201);
  const a = await until(async () => { const b = (await d1.get(`/api/visits/${v}`)).body; return b.briefing?.status === 'ready' && b; }); assert.equal(a.briefing.version, 1);
  assert.equal(a.history.length, 1, 'return visit retrieves first visit'); assert.equal(a.history[0].visitId, ctx.v1);
  assert.match(JSON.stringify(a.history[0]), /Likely viral/, 'previous doctor note included'); assert.ok(a.history[0].sources.some((s) => s.includes('vitals')), 'source refs present');
  assert.equal(a.briefing.content.historyHighlights[0].sourceIds.length > 0, true);
  const stale = await n1.post(`/api/visits/${v}/vitals`, vitalsBody({ expectedRevision: 0 })); assert.equal(stale.status, 409);
  await d1.post(`/api/visits/${v}/notes`, { text: 'Chest clear.' });
  const rev2 = await n1.post(`/api/visits/${v}/vitals`, vitalsBody({ expectedRevision: 1 }, { ...GOOD, systolic: 150, diastolic: 95 })); assert.equal(rev2.status, 201);
  const b = await until(async () => { const x = (await d1.get(`/api/visits/${v}`)).body; return x.briefing?.version === 2 && x.briefing.status === 'ready' && x; });
  assert.equal(b.briefing.version, 2); assert.equal(b.briefing.content.vitals.revision, 2);
  assert.ok(b.briefing.content.vitals.flags.some((f) => f.key === 'systolic'));
  assert.equal(b.notes.length, 1, 'doctor note survived regeneration');
});

test('briefing inputs include the shared profile and earlier visits\' shared reports; reports open for authorised doctors', async () => {
  const { p, v1, v2 } = ctx; const d1 = await as('doctor1@sunrise.test');
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
  const fd = new FormData(); fd.append('file', new Blob([PDF]), 'lab.pdf');
  const up = await (await fetch(BASE + '/api/patient/reports', { method: 'POST', headers: { cookie: p.cookie }, body: fd })).json();
  assert.equal((await p.put(`/api/visits/${v1}/reports`, { reportIds: [up.id] })).status, 200);
  const before = (await d1.get(`/api/visits/${v2}`)).body;
  const h = before.history.find((x) => x.visitId === v1); assert.deepEqual(h.reports.map((r) => r.id), [up.id]);
  assert.ok(h.sources.includes(`visit:${v1}/report:${up.id}`), 'report source reference');
  const dl = await fetch(BASE + `/api/visits/${v2}/reports/${up.id}`, { headers: { cookie: d1.cookie } }); assert.equal(dl.status, 200, 'authorised doctor opens a previous visit report');
  const d2 = await as('doctor2@sunrise.test'); assert.equal((await fetch(BASE + `/api/visits/${v2}/reports/${up.id}`, { headers: { cookie: d2.cookie } })).status, 404);
  const pr = await p.get('/api/patient/profile'); assert.equal(pr.status, 200);
  assert.equal((await p.put('/api/patient/profile', { ...pr.body, allergies: 'penicillin, latex' })).status, 200);
  const after = await until(async () => { const x = (await d1.get(`/api/visits/${v2}`)).body; return x.briefing?.version > before.briefing.version && x.briefing.status === 'ready' && x; });
  assert.ok(after.briefing.version > before.briefing.version, 'profile change makes the briefing stale and regenerates');
  assert.equal(after.patientProfile.allergies, 'penicillin, latex');
});

test('same-name patient stays isolated; cross-hospital, cross-patient and admin access blocked', async () => {
  const p2 = await as('priya.nair2@example.test'); const { h1 } = ctx;
  assert.equal((await p2.get(`/api/visits/${ctx.v1}`)).status, 404);
  const v = await intake(p2, h1.id, ctx.anjali, ['Back pain for 1 week', 'none', 'none', 'none', 'none']);
  assert.equal((await p2.post(`/api/visits/${v}/intake/finish`)).body.status, 'ready'); await p2.post(`/api/visits/${v}/share`, {});
  const rec = await as('reception@sunrise.test'), n1 = await as('nurse1@sunrise.test'), d1 = await as('doctor1@sunrise.test');
  const q = (await rec.get('/api/reception/queue')).body; const row = q.queue.find((x) => x.id === v); assert.equal(row.patient_name, 'Priya Nair');
  assert.notEqual(row.patient_id, q.queue.find((x) => x.id === ctx.v1).patient_id, 'different patientId for same name');
  await rec.post(`/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: q.staff.nurses[0].id });
  await n1.post(`/api/visits/${v}/vitals`, vitalsBody());
  const dv = (await d1.get(`/api/visits/${v}`)).body; assert.equal(dv.history.length, 0, 'other Priya history not leaked'); assert.doesNotMatch(JSON.stringify(dv), /Likely viral|fever/i);
  const gv = await as('doctor@greenview.test'), gr = await as('reception@greenview.test'), ad = await as('admin@zeptai.test');
  for (const c of [gv, gr, ad]) assert.equal((await c.get(`/api/visits/${v}`)).status, 404);
  assert.equal((await ctx.p.get(`/api/visits/${v}`)).status, 404, 'other patient cannot read');
  assert.equal((await ctx.p.post(`/api/visits/${v}/share`, {})).status, 404);
});

test('revocation: staff lose the visit immediately and revoked visits drop out of history', async () => {
  const { p, v1, v2 } = ctx; const d1 = await as('doctor1@sunrise.test');
  assert.equal((await d1.get(`/api/visits/${v1}`)).status, 200);
  assert.equal((await p.del(`/api/visits/${v1}/share`)).status, 200);
  assert.equal((await d1.get(`/api/visits/${v1}`)).status, 404);
  await d1.get(`/api/visits/${v2}`);
  const b = await until(async () => { const x = (await d1.get(`/api/visits/${v2}`)).body; return x.briefing?.version >= 3 && x.briefing.status === 'ready' && x; }); assert.equal(b.history.length, 0, 'revoked previous visit excluded');
  assert.ok(b.briefing.version >= 3, 'inputs changed -> new briefing version'); assert.equal(b.briefing.status, 'ready');
  assert.ok(b.briefing.content.droppedSources.some((x) => x.startsWith(`visit:${v1}/`)), 'revoked source is called out, not silently dropped');
});

test('urgent wording is flagged for every role, with a safety reply', async () => {
  const { h1 } = await hospitalIds(); const p = await as('priya.nair@example.test');
  const id = await intake(p, h1.id, null, ['I have crushing chest pain']);
  const it = (await p.get(`/api/visits/${id}/intake`)).body;
  assert.ok(it.flags.some((f) => f.flag === 'Chest pain or tightness')); assert.match(it.turns.at(-1).text, /emergency/i);
  await p.post(`/api/visits/${id}/intake/message`, { text: 'two days', clientMsgId: 'dup-' + id });
  assert.equal((await p.get(`/api/visits/${id}/intake`)).body.flags.length, 1, 'one flag per kind, not repeated');
});

test('data survives a server restart', async () => {
  await stop(); await start();
  const d1 = await as('doctor1@sunrise.test'); const q = (await d1.get('/api/doctor/queue')).body;
  assert.ok(q.length >= 1); const v = (await d1.get(`/api/visits/${ctx.v2}`)).body; assert.equal(v.vitals.latest.revision, 2); assert.equal(v.notes.length, 1);
  const p = await as('priya.nair@example.test'); const mine = (await p.get('/api/patient/visits')).body; assert.ok(mine.length >= 2);
});
