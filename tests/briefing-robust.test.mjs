// The briefing must survive messy model output and must explain a failure (without exposing any key).
// Stand-in Groq server whose briefing reply we switch per scenario.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const PORT = 4900 + Math.floor(Math.random() * 90), BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zbr-'));
let fake, server, mode = 'fenced'; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SL = ['complaint', 'duration', 'symptoms', 'history', 'medications', 'allergies'];
before(async () => {
  fake = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const body = JSON.parse(b); const sys = body.messages[0].content; let content;
    if (sys.startsWith('You are a hospital intake')) content = JSON.stringify({ reply: 'how long has this gone on?', updates: { complaint: { status: 'answered', value: 'cough' } }, correction: false });
    else if (sys.startsWith('Extract a structured')) content = JSON.stringify({ items: Object.fromEntries(SL.map((s) => [s, s === 'complaint' ? { status: 'answered', value: 'cough', sourceTurns: [1] } : { status: 'not_asked', value: null, sourceTurns: [] }])) });
    else if (mode === 'unauthorized') { res.statusCode = 401; res.end('{"error":"invalid key"}'); return; }
    else if (mode === 'empty') content = '';
    else if (mode === 'fenced') content = 'Here is the briefing:\n```json\n' + JSON.stringify({ headline: 'Cough, 3 days', narrative: 'Cough.', historyHighlights: [{ visitId: 999, line: 'invented', sourceIds: ['visit:999/summary:v1'] }], missingInformation: [] }) + '\n```';
    else content = JSON.stringify({ headline: 'Cough briefing', narrative: 'ok', historyHighlights: [], missingInformation: [] });
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content } }] })); }); }).listen(0);
  await new Promise((r) => fake.once('listening', r));
  const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '', GROQ_LLM_API_KEY: 'SECRET-KEY-123', LLM_PROVIDER: 'groq', GROQ_BASE_URL: `http://127.0.0.1:${fake.address().port}` };
  spawnSync('node', ['scripts/seed.mjs'], { env });
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(250); }
  throw new Error('no start');
});
after(() => { server?.kill('SIGTERM'); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
class C { cookie = ''; async r(m, u, b) { const x = await fetch(BASE + u, { method: m, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = x.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0]; let j = null; try { j = await x.json(); } catch {} return { status: x.status, body: j }; } }
const as = async (e) => { const c = new C(); assert.equal((await c.r('POST', '/api/auth/login', { email: e, password: 'ZeptAI-2026' })).status, 200); return c; };
const VIT = { heightCm: 165, weightKg: 62, systolic: 128, diastolic: 82, glucoseMgDl: 105, tempC: 37.1, pulse: 76, spo2: 98 };
const waitFor = async (d, v, st) => { let dv; for (let i = 0; i < 100; i++) { dv = (await d.r('GET', `/api/visits/${v}`)).body; if (dv.briefing?.status === st) return dv; await sleep(150); } return dv; };
test('messy model output still gives a briefing; a provider failure is explained and retry recovers', async () => {
  const p = await as('priya.nair@example.test'); const hosp = (await p.r('GET', '/api/hospitals')).body.find((x) => /Sunrise/.test(x.name));
  const v = (await p.r('POST', '/api/intake/start', { hospitalId: hosp.id, doctorId: hosp.doctors[0].id })).body.visitId;
  await p.r('POST', `/api/visits/${v}/intake/message`, { text: 'I have a cough', clientMsgId: 'a1' });
  await p.r('POST', `/api/visits/${v}/intake/finish`); await p.r('POST', `/api/visits/${v}/share`, { doctorId: hosp.doctors[0].id });
  const rec = await as('reception@sunrise.test'); const q = (await rec.r('GET', '/api/reception/queue')).body; const row = q.queue.find((x) => x.id === v);
  await rec.r('POST', `/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: q.staff.nurses[0].id, doctorId: hosp.doctors[0].id });
  const n = await as('nurse1@sunrise.test'); const d = await as('doctor1@sunrise.test');
  // 1) fenced JSON + an invented citation: briefing is READY, the invented item is dropped
  assert.equal((await n.r('POST', `/api/visits/${v}/vitals`, { values: VIT, measuredAt: new Date().toISOString(), expectedRevision: 0 })).status, 201);
  let dv = await waitFor(d, v, 'ready'); assert.equal(dv.briefing.status, 'ready'); assert.equal(dv.briefing.content.headline, 'Cough, 3 days'); assert.deepEqual(dv.briefing.content.historyHighlights, []);
  // 2) provider rejects the key: failed, with a reason that never contains the key
  mode = 'unauthorized';
  assert.equal((await n.r('POST', `/api/visits/${v}/vitals`, { values: { ...VIT, pulse: 80 }, measuredAt: new Date().toISOString(), expectedRevision: 1 })).status, 201);
  dv = await waitFor(d, v, 'failed'); assert.equal(dv.briefing.status, 'failed'); assert.match(dv.briefing.error, /rejected the API key \(401\)/); assert.doesNotMatch(JSON.stringify(dv), /SECRET-KEY-123/);
  // 3) empty model text: a clear reason
  mode = 'empty'; await d.r('POST', `/api/visits/${v}/briefing`); dv = await waitFor(d, v, 'failed'); await sleep(600); dv = (await d.r('GET', `/api/visits/${v}`)).body; assert.match(dv.briefing.error, /no text/);
  // 4) provider fixed: Retry works
  mode = 'ok'; await d.r('POST', `/api/visits/${v}/briefing`); dv = await waitFor(d, v, 'ready'); assert.equal(dv.briefing.status, 'ready'); assert.equal(dv.briefing.content.headline, 'Cough briefing');
});
