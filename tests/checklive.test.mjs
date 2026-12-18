// `npm run check:live` must report clearly: all-green against working services, and a specific hint for a rejected key / retired model / unreachable bot.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
let srv, port, mode = 'ok';
before(async () => {
  srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.endsWith('/models')) return send(200, { data: [{ id: 'whisper-large-v3-turbo' }] });
      if (req.url.endsWith('/chat/completions')) {
        if (mode === 'retired') return send(404, { error: { message: 'model decommissioned' } });
        if (mode === 'badkey') return send(401, { error: { message: 'invalid api key' } });
        return send(200, { choices: [{ message: { content: JSON.stringify(/Collect:/.test(b) ? { reply: 'How long has the rash been there?', updates: { complaint: { status: 'answered', value: 'rash on hand' }, allergies: { status: 'answered', value: 'penicillin' } }, correction: false } : { ok: true, word: 'hello' }) } }] });
      }
      if (req.url.endsWith('/chat/start')) return send(200, { conversation_id: 'c1', greeting: 'Hello' });
      if (req.url.endsWith('/chat/message')) return send(200, { response: 'Any other symptoms?', is_emergency: false, state: 'collecting' });
      send(404, {});
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
});
after(() => srv.close());
// async spawn: the stand-in server lives in this process, so a blocking spawnSync would deadlock it
const run = (extra = {}) => new Promise((res) => { const c = spawn(process.execPath, ['--no-warnings', 'scripts/check-live.mjs'], { env: { PATH: process.env.PATH, HOME: '/nonexistent', GROQ_LLM_API_KEY: 'k', LLM_PROVIDER: 'groq', GROQ_BASE_URL: `http://127.0.0.1:${port}/openai/v1`, STT_API_KEY: 'k', STT_BASE_URL: `http://127.0.0.1:${port}/openai/v1`, MYBOT_URL: `http://127.0.0.1:${port}`, ...extra }, cwd: process.cwd() }); let stdout = '', stderr = ''; c.stdout.on('data', (d) => (stdout += d)); c.stderr.on('data', (d) => (stderr += d)); c.on('close', (status) => res({ status, stdout, stderr })); });
test('all services working -> every line passes, exit 0, no key printed', async () => { mode = 'ok'; const r = await run(); assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /model answers in JSON/); assert.match(r.stdout, /facts extracted: complaint, allergies/); assert.match(r.stdout, /STT key accepted/); assert.match(r.stdout, /returns a conversation_id/); assert.match(r.stdout, /All configured services work/); assert.ok(!r.stdout.includes("'k'")); });
test('retired model -> tells you to check the model name', async () => { mode = 'retired'; const r = await run(); assert.equal(r.status, 1); assert.match(r.stdout, /check the model name/); });
test('rejected key -> tells you to re-copy the key', async () => { mode = 'badkey'; const r = await run(); assert.equal(r.status, 1); assert.match(r.stdout, /rejected the key/); });
test('bot unreachable -> says so plainly', async () => { mode = 'ok'; const r = await run({ MYBOT_URL: 'http://127.0.0.1:9' }); assert.equal(r.status, 1); assert.match(r.stdout, /cannot connect: is the bot running/); });
