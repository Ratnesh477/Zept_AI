// Speech-to-text has its own provider and key (STT_API_KEY, Groq Whisper); chat/summary/briefing use another (GROQ_LLM_API_KEY here).
// Verified against a stand-in that mimics Groq's OpenAI-compatible endpoints. A real key still needs one manual trial.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const P1 = 4900 + Math.floor(Math.random() * 100), P2 = P1 + 150, B1 = `http://127.0.0.1:${P1}`, B2 = `http://127.0.0.1:${P2}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zsp-')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fake, s1, s2; const calls = []; let nextText = 'um I have uh a headache for three days';
const SL = ['complaint', 'duration', 'symptoms', 'history', 'medications', 'allergies'];
async function boot(port, env) { const e = { ...process.env, ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', ...env }; spawnSync('node', ['scripts/seed.mjs'], { env: e }); const s = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], { env: e, stdio: 'ignore' }); for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return s; } catch {} await sleep(250); } throw new Error('no start'); }
before(async () => {
  fake = http.createServer((req, res) => { const chunks = []; req.on('data', (d) => chunks.push(d)); req.on('end', () => {
    const raw = Buffer.concat(chunks); const auth = req.headers.authorization; res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/audio/transcriptions')) { calls.push({ kind: 'stt', auth, size: raw.length, model: /whisper-large-v3-turbo/.test(raw.toString('latin1')) }); return res.end(JSON.stringify({ text: nextText })); }
    const body = JSON.parse(raw.toString()); const sys = body.messages[0].content;
    if (sys.startsWith('You clean up')) { const t = body.messages[1].content; calls.push({ kind: 'clean', auth, model: body.model }); return res.end(JSON.stringify({ choices: [{ message: { content: /DRIFT/.test(t) ? 'something else entirely 99' : t.replace(/\b(um|uh),? /gi, '').replace(/^./, (c) => c.toUpperCase()) } }] })); }
    calls.push({ kind: 'llm', auth, json: body.response_format?.type, model: body.model });
    let out; if (sys.startsWith('You are a hospital intake')) out = { reply: 'GROQ: how long has this gone on?', updates: { complaint: { status: 'answered', value: 'headache' } }, correction: false };
    else if (sys.startsWith('Extract a structured')) out = { items: Object.fromEntries(SL.map((s) => [s, s === 'complaint' ? { status: 'answered', value: 'headache', sourceTurns: [1] } : { status: 'not_asked', value: null, sourceTurns: [] }])) };
    else out = { headline: 'Headache briefing', narrative: 'From Llama', historyHighlights: [], missingInformation: [] };
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] })); }); }).listen(0);
  await new Promise((r) => fake.once('listening', r)); const u = `http://127.0.0.1:${fake.address().port}`;
  s1 = await boot(P1, { DB_PATH: path.join(tmp, 'a.db'), ZEPT_FAULT_FILE: path.join(tmp, 'fault'), STT_API_KEY: 'stt-key', STT_BASE_URL: u, GROQ_LLM_API_KEY: 'llm-key', GROQ_BASE_URL: u, LLM_PROVIDER: 'groq' });
  s2 = await boot(P2, { DB_PATH: path.join(tmp, 'b.db'), STT_API_KEY: '', GROQ_LLM_API_KEY: '' });
});
after(() => { s1?.kill('SIGTERM'); s2?.kill('SIGTERM'); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
class C { constructor(b) { this.b = b; this.cookie = ''; } async r(m, u, b, raw) { const x = await fetch(this.b + u, { method: m, headers: { ...(raw ? {} : { 'content-type': 'application/json' }), cookie: this.cookie }, body: raw ? b : b ? JSON.stringify(b) : undefined }); const sc = x.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0]; let j = null; try { j = await x.json(); } catch {} return { status: x.status, body: j }; } }
const as = async (b, e) => { const c = new C(b); assert.equal((await c.r('POST', '/api/auth/login', { email: e, password: 'ZeptAI-2026' })).status, 200); return c; };
const audio = (type = 'audio/webm', n = 2000) => { const f = new FormData(); f.append('audio', new Blob([Buffer.alloc(n, 1)], { type }), 'speech.webm'); return f; };

test('health reports separate speech and chat providers', async () => {
  const h = await (await fetch(B1 + '/api/health')).json(); assert.equal(h.speech, 'groq'); assert.equal(h.provider, 'groq');
  const h2 = await (await fetch(B2 + '/api/health')).json(); assert.equal(h2.speech, 'browser'); assert.equal(h2.mode, 'mock');
  const p = await as(B1, 'priya.nair@example.test'); assert.equal((await p.r('GET', '/api/ui/bundle')).body.stt, 'groq');
  assert.equal((await (await as(B2, 'priya.nair@example.test')).r('GET', '/api/ui/bundle')).body.stt, null);
});
test('transcription: patients only, cleaned text returned, raw kept, own key used', async () => {
  assert.equal((await new C(B1).r('POST', '/api/speech/transcribe', audio(), true)).status, 401);
  const d = await as(B1, 'doctor1@sunrise.test'); assert.equal((await d.r('POST', '/api/speech/transcribe', audio(), true)).status, 403);
  const p = await as(B1, 'priya.nair@example.test'); const r = await p.r('POST', '/api/speech/transcribe', audio(), true);
  assert.equal(r.status, 200); assert.equal(r.body.text, 'I have a headache for three days'); assert.equal(r.body.raw, 'um I have uh a headache for three days'); assert.equal(r.body.cleaned, true);
  const st = calls.filter((c) => c.kind === 'stt' || c.kind === 'clean'); assert.ok(st.length >= 2 && st.every((c) => c.auth === 'Bearer stt-key'), 'speech calls use the speech key only'); assert.ok(calls.find((c) => c.kind === 'stt').model);
});
test('transcription safety: a rewrite that drops a number is rejected, silence phantoms are ignored, bad input refused', async () => {
  const p = await as(B1, 'priya.nair@example.test');
  nextText = 'DRIFT I take 500 milligram paracetamol twice a day'; let r = await p.r('POST', '/api/speech/transcribe', audio(), true); assert.equal(r.body.text, nextText, 'falls back to what was said');
  nextText = 'Thank you.'; r = await p.r('POST', '/api/speech/transcribe', audio(), true); assert.equal(r.body.text, '');
  assert.equal((await p.r('POST', '/api/speech/transcribe', audio('text/plain'), true)).status, 415);
  assert.equal((await p.r('POST', '/api/speech/transcribe', audio('audio/webm', 6 * 1024 * 1024), true)).status, 413);
  assert.equal((await p.r('POST', '/api/speech/transcribe', new FormData(), true)).status, 400);
  nextText = 'um I have uh a headache for three days';
});
test('a failed transcription is retryable and nothing is lost', async () => {
  const p = await as(B1, 'priya.nair@example.test'); fs.writeFileSync(path.join(tmp, 'fault'), 'stt');
  const bad = await p.r('POST', '/api/speech/transcribe', audio(), true); assert.equal(bad.status, 502); assert.equal(bad.body.retry, true);
  assert.equal((await p.r('POST', '/api/speech/transcribe', audio(), true)).status, 200);
});
test('without a speech key the route says so and the browser fallback is used', async () => {
  const p = await as(B2, 'priya.nair@example.test'); const r = await p.r('POST', '/api/speech/transcribe', audio(), true); assert.equal(r.status, 503); assert.equal(r.body.code, 'stt_off');
});
test('chat, summary and briefing run on the separate Llama key', async () => {
  const p = await as(B1, 'priya.nair@example.test'); const hosp = (await p.r('GET', '/api/hospitals')).body.find((x) => /Sunrise/.test(x.name));
  const v = (await p.r('POST', '/api/intake/start', { hospitalId: hosp.id, doctorId: hosp.doctors[0].id })).body.visitId;
  const m = await p.r('POST', `/api/visits/${v}/intake/message`, { text: 'I have a headache', clientMsgId: 'g1' }); assert.equal(m.status, 200); assert.match(JSON.stringify(m.body), /GROQ: how long/);
  const f = await p.r('POST', `/api/visits/${v}/intake/finish`); assert.equal(f.body.status, 'ready');
  const llm = calls.filter((c) => c.kind === 'llm'); assert.ok(llm.length >= 2 && llm.every((c) => c.auth === 'Bearer llm-key' && c.json === 'json_object'), 'chat key differs from speech key');
});
