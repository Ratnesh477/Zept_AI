// Google (Gemini) provider, verified against a stand-in server that mimics generateContent.
// Checks: key sent in x-goog-api-key, chat + summary + briefing all work through it, health reports the provider. A real key still needs a manual trial.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const PORT = 4700 + Math.floor(Math.random() * 200), BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zgm-'));
let fake, server; const seen = []; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SL = ['complaint', 'duration', 'symptoms', 'history', 'medications', 'allergies'];
before(async () => {
  fake = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const body = JSON.parse(b); const sys = body.systemInstruction.parts[0].text; seen.push({ url: req.url, key: req.headers['x-goog-api-key'], sys: sys.slice(0, 20), roles: body.contents.map((c) => c.role) });
    let out;
    if (sys.startsWith('You are a hospital intake')) out = { reply: 'GEMINI: how long has this gone on?', updates: { complaint: { status: 'answered', value: 'cough' } }, correction: false };
    else if (sys.startsWith('Extract a structured')) out = { items: Object.fromEntries(SL.map((s) => [s, s === 'complaint' ? { status: 'answered', value: 'cough', sourceTurns: [1] } : { status: 'not_asked', value: null, sourceTurns: [] }])) };
    else out = { headline: 'Cough briefing', narrative: 'From Gemini', historyHighlights: [], missingInformation: [] };
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); }); }).listen(0);
  await new Promise((r) => fake.once('listening', r));
  const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ANTHROPIC_API_KEY: '', GEMINI_API_KEY: 'test-google-key', GEMINI_BASE_URL: `http://127.0.0.1:${fake.address().port}` };
  spawnSync('node', ['scripts/seed.mjs'], { env });
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(250); }
  throw new Error('no start');
});
after(() => { server?.kill('SIGTERM'); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
class C { cookie = ''; async r(m, u, b) { const x = await fetch(BASE + u, { method: m, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = x.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0]; let j = null; try { j = await x.json(); } catch {} return { status: x.status, body: j }; } }
const as = async (e) => { const c = new C(); assert.equal((await c.r('POST', '/api/auth/login', { email: e, password: 'ZeptAI-2026' })).status, 200); return c; };
test('Google key switches to live mode and drives chat, summary and briefing', async () => {
  const h = await (await fetch(BASE + '/api/health')).json(); assert.equal(h.mode, 'live'); assert.equal(h.provider, 'gemini');
  const p = await as('priya.nair@example.test'); const hs = (await p.r('GET', '/api/hospitals')).body; const hosp = hs.find((x) => /Sunrise/.test(x.name));
  const st = (await p.r('POST', '/api/intake/start', { hospitalId: hosp.id, doctorId: hosp.doctors[0].id })).body; const v = st.visitId;
  const m = await p.r('POST', `/api/visits/${v}/intake/message`, { text: 'I have a cough', clientMsgId: 'a1' }); assert.equal(m.status, 200);
  assert.match(JSON.stringify(m.body), /GEMINI: how long/);
  const f = await p.r('POST', `/api/visits/${v}/intake/finish`); assert.equal(f.body.status, 'ready'); assert.equal(f.body.provider, 'live');
  await p.r('POST', `/api/visits/${v}/share`, { doctorId: hosp.doctors[0].id });
  const rec = await as('reception@sunrise.test'); const q = (await rec.r('GET', '/api/reception/queue')).body; const row = q.queue.find((x) => x.id === v);
  await rec.r('POST', `/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: q.staff.nurses[0].id, doctorId: hosp.doctors[0].id });
  const n = await as('nurse1@sunrise.test');
  const sub = await n.r('POST', `/api/visits/${v}/vitals`, { values: { heightCm: 165, weightKg: 62, systolic: 128, diastolic: 82, glucoseMgDl: 105, tempC: 37.1, pulse: 76, spo2: 98 }, measuredAt: new Date().toISOString(), expectedRevision: 0 });
  assert.equal(sub.status, 201); assert.equal(sub.body.briefing.status, 'processing');
  const d = await as('doctor1@sunrise.test'); let dv; for (let i = 0; i < 100; i++) { dv = (await d.r('GET', `/api/visits/${v}`)).body; if (dv.briefing?.status === 'ready') break; await sleep(150); } assert.equal(dv.briefing.provider, 'live'); assert.equal(dv.briefing.content.headline, 'Cough briefing');
  assert.ok(seen.length >= 3 && seen.every((s) => s.key === 'test-google-key' && s.url.includes(':generateContent')), 'key sent in header, not URL');
  assert.ok(seen.some((s) => s.roles.includes('user')));
});
