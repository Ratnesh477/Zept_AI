// Background job queue: briefing generation is durable, de-duplicated, never blocks the nurse, and survives a restart.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const PORT = 4000 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zept-'));
const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ZEPT_FAULT_FILE: path.join(tmp, 'fault'), ANTHROPIC_API_KEY: '' };
let server;
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const r = await fn(); if (r) return r; if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((x) => setTimeout(x, 150)); } };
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



before(async () => { const s = spawnSync('node', ['scripts/seed.mjs'], { env, encoding: 'utf8' }); assert.match(s.stdout, /Seeded/); await start(); });
after(async () => { await stop(); fs.rmSync(tmp, { recursive: true, force: true }); });
const { DatabaseSync } = await import('node:sqlite');
const db = () => new DatabaseSync(env.DB_PATH);
const jobs = (v) => { const d = db(); try { return d.prepare('SELECT * FROM jobs WHERE visit_id=? ORDER BY id').all(v); } finally { d.close(); } };
let ctx = {};

test('health reports the worker; a vitals submit returns before the briefing exists and the job completes in the background', async () => {
  assert.equal((await (await fetch(BASE + '/api/health')).json()).jobs.worker, true);
  const p = await as('priya.nair@example.test'); const hs = (await p.get('/api/ui/bundle')).body.hospitals; const h = Object.values(hs).find((x) => /Sunrise/.test(x.name));
  const anjali = Object.values((await p.get('/api/ui/bundle')).body.doctors).find((x) => /Anjali/.test(x.name)).id;
  const v = (await p.post('/api/intake/start', { hospitalId: h.id, doctorId: anjali })).body.visitId;
  for (const [i, t] of ['rash on hand', 'three days', 'itchy', 'none', 'none', 'none'].entries()) await p.post(`/api/visits/${v}/intake/message`, { text: t, clientMsgId: 'j' + i });
  await p.post(`/api/visits/${v}/intake/finish`); await p.post(`/api/visits/${v}/share`, { doctorId: anjali });
  const rec = await as('reception@sunrise.test'), n1 = await as('nurse1@sunrise.test'), d1 = await as('doctor1@sunrise.test');
  const q = (await rec.get('/api/reception/queue')).body; const row = q.queue.find((x) => x.id === v);
  await rec.post(`/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: q.staff.nurses.find((n) => /Meera/.test(n.name)).id, doctorId: anjali });
  const sub = await n1.post(`/api/visits/${v}/vitals`, vitalsBody()); assert.equal(sub.status, 201); assert.equal(sub.body.briefing.status, 'processing');
  assert.ok(jobs(v).length >= 1, 'a job row was written');
  const ready = await until(async () => { const b = (await d1.get(`/api/visits/${v}`)).body; return b.status === 'ready_for_doctor' && b; });
  assert.equal(ready.briefing.status, 'ready'); const js = jobs(v); assert.equal(js.length, 1); assert.equal(js[0].status, 'done'); assert.equal(js[0].attempts, 1);
  ctx = { v, n1, d1, p };
});

test('a failed job shows as failed, repeated retry clicks queue only one job, and the retry succeeds', async () => {
  const { v, n1, d1 } = ctx;
  fault('briefing');
  const rev = await n1.post(`/api/visits/${v}/vitals`, vitalsBody({ expectedRevision: 1 }, { ...GOOD, systolic: 140 })); assert.equal(rev.status, 201);
  await until(async () => (await n1.get(`/api/visits/${v}`)).body.status === 'briefing_failed');
  const before = jobs(v).length;
  const rs = await Promise.all([n1.post(`/api/visits/${v}/briefing`), n1.post(`/api/visits/${v}/briefing`), d1.post(`/api/visits/${v}/briefing`)]);
  assert.ok(rs.every((r) => r.status === 202));
  assert.ok(jobs(v).length - before <= 2, 'at most one queued job per burst (one may finish before the next click)');
  const ok = await until(async () => { const b = (await d1.get(`/api/visits/${v}`)).body; return b.status === 'ready_for_doctor' && b.briefing.status === 'ready' && b; });
  assert.equal(ok.briefing.content.vitals.revision, 2);
  assert.ok(jobs(v).some((j) => j.status === 'failed'), 'the failed attempt is on record');
});

test('a job interrupted by a crash is picked up again after restart', async () => {
  const { v, n1, d1 } = ctx;
  fault('briefing');
  assert.equal((await n1.post(`/api/visits/${v}/vitals`, vitalsBody({ expectedRevision: 2 }, { ...GOOD, systolic: 118 }))).status, 201);
  await until(async () => (await n1.get(`/api/visits/${v}`)).body.status === 'briefing_failed');
  await stop();
  // simulate a worker killed mid-run: a job left 'running' while the visit still waits
  const d = db(); d.prepare("INSERT INTO jobs(kind,visit_id,status,retry,attempts,created_at,started_at) VALUES('briefing',?,'running',1,1,?,?)").run(v, new Date().toISOString(), new Date().toISOString()); d.close();
  await start();
  const n1b = await as('nurse1@sunrise.test'), d1b = await as('doctor1@sunrise.test');
  const ok = await until(async () => { const b = (await d1b.get(`/api/visits/${v}`)).body; return b.status === 'ready_for_doctor' && b.briefing.status === 'ready' && b; }).catch((e) => { console.log('DBG', JSON.stringify(jobs(v)), JSON.stringify(e.message)); throw e; });
  assert.equal(ok.briefing.content.vitals.revision, 3, 'the restart finished the interrupted job with the newest vitals');
  assert.equal(jobs(v).filter((j) => ['queued', 'running'].includes(j.status)).length, 0, 'nothing left open');
  void n1b;
});
