// Hands-free voice conversation in a real browser with a fake microphone: after ONE tap the conversation keeps going
// (listen -> transcribe -> send -> reply read aloud -> listen), and Pause really stops it. Speech provider is a stand-in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 5200 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zvo-')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fake, srv, browser; const heard = [], ANSWERS = ['I have had a headache for three days', 'three days', 'nausea and light sensitivity', 'asthma', 'salbutamol inhaler', 'none'];
function wav() { // 1.2 s silence, 1.4 s tone (speech stand-in), 3 s silence, looped by the fake microphone
  const sr = 16000, n = Math.round(sr * 5.6), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr; const v = t > 1.2 && t < 2.6 ? Math.sin(2 * Math.PI * 330 * t) * 0.35 + Math.sin(2 * Math.PI * 570 * t) * 0.2 : 0; b.writeInt16LE(Math.round(v * 32767), 44 + i * 2); } return b;
}
before(async () => {
  fake = http.createServer((req, res) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => { res.setHeader('content-type', 'application/json'); const sz = Buffer.concat(c).length;
    if (req.url.endsWith('/audio/transcriptions')) { const t = ANSWERS[Math.min(heard.length, ANSWERS.length - 1)]; heard.push({ sz }); return res.end(JSON.stringify({ text: t })); }
    res.end(JSON.stringify({ choices: [{ message: { content: 'x' } }] })); }); }).listen(0);
  await new Promise((r) => fake.once('listening', r));
  const wp = path.join(tmp, 'mic.wav'); fs.writeFileSync(wp, wav());
  const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', GROQ_LLM_API_KEY: '', MYBOT_URL: '', STT_API_KEY: 'k', STT_BASE_URL: `http://127.0.0.1:${fake.address().port}`, STT_CLEANUP: '0' };
  spawnSync('node', ['scripts/seed.mjs'], { env }); srv = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await sleep(250); }
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wp}`, '--autoplay-policy=no-user-gesture-required'] });
});
after(async () => { await browser?.close(); srv?.kill('SIGTERM'); fake?.close(); await sleep(300); fs.rmSync(tmp, { recursive: true, force: true }); });

test('one tap starts a continuous conversation; replies are read aloud; Pause stops it', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, permissions: ['microphone'] }); const errs = [];
  await ctx.addInitScript(() => { window.__spoken = []; const fakeSS = { speaking: false, cancel() {}, getVoices: () => [], speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 60); } }; Object.defineProperty(window, 'speechSynthesis', { value: fakeSS, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.fill('input[type=email]', 'priya.nair@example.test'); await p.fill('input[type=password]', 'ZeptAI-2026'); await p.click('button:has-text("Sign in") >> nth=-1'); await p.waitForTimeout(900);
  await p.evaluate(() => { location.hash = '#patient-conversations'; }); await p.click('[data-act=mode][data-v=voice], [data-act=chat-mode][data-v=voice]').catch(() => {});
  await p.evaluate(() => { V.mode = 'voice'; }); await p.click('[data-act=start-chat-go]');
  // no further taps from here on
  await p.waitForFunction(() => Object.values(DB.turns).filter((t) => t.role === 'me').length >= 3, null, { timeout: 60000 });
  const turns = await p.evaluate(() => Object.values(DB.turns).sort((a, b) => a.seq - b.seq).map((t) => [t.role, t.via, t.text]));
  assert.deepEqual(turns.filter((t) => t[0] === 'me').slice(0, 3).map((t) => t[2]), ANSWERS.slice(0, 3), 'answers arrive in order, no duplicates');
  assert.ok(turns.filter((t) => t[0] === 'me').every((t) => t[1] === 'voice'));
  const spoken = await p.evaluate(() => window.__spoken); assert.ok(spoken.length >= 3 && spoken[0].length > 10, 'the bot greeting and replies are read aloud');
  assert.ok(heard.length >= 3, 'speech provider was called once per answer, not continuously');
  await p.click('#voiceBtn'); await p.waitForTimeout(800); const n = heard.length; const st = await p.textContent('#voiceStat'); assert.match(st, /Paused/);
  await p.waitForTimeout(7000); assert.equal(heard.length, n, 'paused means no more recording or sending');
  assert.equal(await p.evaluate(() => V.chat.live), false); assert.equal(await p.evaluate(() => !!(VOX.stream)), false, 'microphone released');
  await p.click('#voiceBtn'); await p.waitForFunction((k) => Object.values(DB.turns).filter((t) => t.role === 'me').length > k, 3, { timeout: 40000 });
  assert.deepEqual(errs, []); await ctx.close();
});
