// Verifies the supervisor-bot integration against a stand-in server that mimics mybot's FastAPI contract
// (POST /api/v1/chat/start, POST /api/v1/chat/message with X-Conversation-Id). The real bot needs an OpenAI key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const PORT = 3700 + Math.floor(Math.random() * 200), BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zmb-'));
let fake, server, calls = [], fail = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  fake = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
      const body = b ? JSON.parse(b) : {}; calls.push({ url: req.url, hdr: req.headers['x-conversation-id'], body });
      if (fail && req.url.endsWith('/chat/message')) { res.writeHead(500); return res.end('{}'); }
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/v1/chat/start') return res.end(JSON.stringify({ conversation_id: 'bot-1', greeting: 'Hi', state: 'greeting', voice_mode: false }));
      res.end(JSON.stringify({ conversation_id: 'bot-1', turn_id: 1, response: 'FROM-MYBOT: ' + body.message.slice(0, 20), state: 'start', is_emergency: false }));
    });
  }).listen(0);
  await new Promise((r) => fake.once('listening', r));
  const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ANTHROPIC_API_KEY: '', MYBOT_URL: `http://127.0.0.1:${fake.address().port}` };
  spawnSync('node', ['scripts/seed.mjs'], { env });
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(250); }
  throw new Error('no start');
});
after(() => { server?.kill('SIGTERM'); fake?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function api(m, u, body, cookie) {
  const r = await fetch(BASE + u, { method: m, headers: { 'content-type': 'application/json', cookie: cookie || '' }, body: body ? JSON.stringify(body) : undefined });
  return { r, j: await r.json().catch(() => null) };
}
test('replies come from the supervisor bot; one bot session per visit; no patient name sent; retry is safe', async () => {
  const h = await api('GET', '/api/health'); assert.equal(h.j.bot, 'mybot');
  const l = await api('POST', '/api/auth/login', { email: 'priya.nair@example.test', password: 'ZeptAI-2026' });
  const cookie = l.r.headers.get('set-cookie').split(';')[0];
  const hosp = (await api('GET', '/api/hospitals', null, cookie)).j;
  const hid = (hosp.hospitals || hosp)[0].id;
  const st = await api('POST', '/api/patient/intake/start'.replace('/patient/intake/start', '/intake/start'), { hospitalId: hid }, cookie);
  const vid = st.j.visitId ?? st.j.visit?.id; assert.ok(vid, JSON.stringify(st.j));
  const m1 = await api('POST', `/api/visits/${vid}/intake/message`, { text: 'I have a headache', clientMsgId: 'a1' }, cookie);
  assert.equal(m1.r.status, 200);
  assert.match(JSON.stringify(m1.j), /FROM-MYBOT/);
  await api('POST', `/api/visits/${vid}/intake/message`, { text: 'two days', clientMsgId: 'a2' }, cookie);
  assert.equal(calls.filter((c) => c.url.endsWith('/chat/start')).length, 1);
  assert.equal(calls.find((c) => c.url.endsWith('/chat/start')).body.patient_name, null);
  assert.ok(calls.filter((c) => c.url.endsWith('/chat/message')).every((c) => c.hdr === 'bot-1'));
  fail = true;
  const bad = await api('POST', `/api/visits/${vid}/intake/message`, { text: 'nausea', clientMsgId: 'a3' }, cookie);
  assert.equal(bad.r.status, 502);
  fail = false;
  const ok = await api('POST', `/api/visits/${vid}/intake/message`, { text: 'nausea', clientMsgId: 'a3' }, cookie);
  assert.equal(ok.r.status, 200);
  const turns = (await api('GET', `/api/visits/${vid}/intake`, null, cookie)).j.turns;
  assert.equal(turns.filter((t) => t.role === 'patient').length, 3);
});
