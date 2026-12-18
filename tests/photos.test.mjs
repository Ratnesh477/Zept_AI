// Profile edit and profile photo: validation, permissions, and who may see a patient's photo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const PORT = 4000 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zept-'));
const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ZEPT_FAULT_FILE: path.join(tmp, 'fault'), ANTHROPIC_API_KEY: '' };
let server;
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
// smallest valid-looking files; only the leading bytes matter to the server's type check
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 2)]);
const put = async (c, buf, name = 'p.jpg') => { const fd = new FormData(); fd.append('photo', new Blob([buf]), name); const r = await fetch(BASE + '/api/me/photo', { method: 'POST', headers: { cookie: c.cookie }, body: fd }); return { status: r.status, body: await r.json().catch(() => null) }; };
const img = async (c, url) => { const r = await fetch(BASE + url, { headers: { cookie: c.cookie } }); return { status: r.status, type: r.headers.get('content-type'), etag: r.headers.get('etag'), nosniff: r.headers.get('x-content-type-options'), len: (await r.arrayBuffer()).byteLength }; };
const me = async (c) => (await c.get('/api/ui/bundle')).body.me;

test('photo: type is judged by the bytes, size is capped, and a login is required', async () => {
  const d = await as('doctor1@sunrise.test');
  assert.equal((await put(d, Buffer.from('<html><script>alert(1)</script></html>'), 'x.jpg')).status, 415, 'html renamed to .jpg');
  assert.equal((await put(d, Buffer.from('%PDF-1.4 hello world padding padding'), 'x.png')).status, 415);
  assert.equal((await put(d, Buffer.alloc(0))).status, 422);
  assert.equal((await put(d, Buffer.concat([JPG, Buffer.alloc(2.1 * 1024 * 1024)]))).status, 413);
  const ok = await put(d, JPG); assert.equal(ok.status, 200); assert.match(ok.body.photoUrl, /^\/api\/users\/\d+\/photo\?v=\d+$/);
  assert.equal((await put(d, PNG)).status, 200, 'replace with a PNG');
  const anon = await fetch(BASE + ok.body.photoUrl); assert.equal(anon.status, 401);
  const f = await fetch(BASE + '/api/me/photo', { method: 'POST' }); assert.equal(f.status, 401);
});

test('photo: served with safe headers, cached by ETag, and removable', async () => {
  const n = await as('nurse1@sunrise.test'); const r = await put(n, JPG); const url = r.body.photoUrl;
  const g = await img(n, url); assert.equal(g.status, 200); assert.equal(g.type, 'image/jpeg'); assert.equal(g.nosniff, 'nosniff'); assert.ok(g.etag);
  const again = await fetch(BASE + url, { headers: { cookie: n.cookie, 'if-none-match': g.etag } }); assert.equal(again.status, 304);
  assert.equal((await me(n)).photoUrl, url);
  assert.equal((await n.del('/api/me/photo')).status, 200);
  assert.equal((await img(n, url)).status, 404); assert.equal((await me(n)).photoUrl, '');
});

test('photo: staff photos are visible to any signed-in user and show up in the directory', async () => {
  const d = await as('doctor2@sunrise.test'); const r = await put(d, JPG); const id = (await me(d)).id;
  const p = await as('ramesh@example.test'); assert.equal((await img(p, `/api/users/${id}/photo`)).status, 200);
  const doc = Object.values((await p.get('/api/ui/bundle')).body.doctors).find((x) => /Vikram/.test(x.name)); assert.equal(doc.photoUrl, r.body.photoUrl);
  assert.equal((await img(p, '/api/users/999999/photo')).status, 404); assert.equal((await img(p, '/api/users/abc/photo')).status, 404);
});

test('photo: a patient photo is visible to staff only while a share is live, never to admin or other patients', async () => {
  const p = await as('priya.nair@example.test'); const pid = (await me(p)).id; assert.equal((await put(p, JPG)).status, 200);
  const h1 = (await p.get('/api/hospitals')).body; const hosp = (Array.isArray(h1) ? h1 : h1.hospitals).find((h) => /Sunrise/.test(h.name));
  const docs = (await p.get('/api/ui/bundle')).body.doctors; const anjali = Object.values(docs).find((x) => /Anjali/.test(x.name)).id;
  const rec = await as('reception@sunrise.test'), d1 = await as('doctor1@sunrise.test'), other = await as('doctor@greenview.test'), adm = await as('admin@zeptai.test'), p2 = await as('ramesh@example.test');
  const v = (await p.post('/api/intake/start', { hospitalId: hosp.id, doctorId: anjali })).body.visitId;
  for (const [i, t] of ['cough', 'two days', 'mild fever', 'none', 'none', 'none'].entries()) await p.post(`/api/visits/${v}/intake/message`, { text: t, clientMsgId: 'ph' + i });
  await p.post(`/api/visits/${v}/intake/finish`);
  const url = `/api/users/${pid}/photo`;
  assert.equal((await img(p, url)).status, 200, 'own photo');
  assert.equal((await img(rec, url)).status, 404, 'not shared yet');
  await p.post(`/api/visits/${v}/share`, { doctorId: anjali });
  assert.equal((await img(rec, url)).status, 200, 'reception can match the face once shared');
  assert.equal((await img(d1, url)).status, 200);
  assert.equal((await img(other, url)).status, 404, 'a different hospital');
  assert.equal((await img(adm, url)).status, 404, 'admin never sees patient photos');
  assert.equal((await img(p2, url)).status, 404, 'another patient');
  assert.equal((await p.del(`/api/visits/${v}/share`)).status, 200);
  assert.equal((await img(rec, url)).status, 404, 'revoked');
  assert.equal((await img(d1, url)).status, 404, 'revoked');
});

test('edit profile: staff change their own name; doctors their speciality; patients use the profile page', async () => {
  const d = await as('doctor3@sunrise.test');
  assert.equal((await d.put('/api/me/profile', { name: 'x', specialty: 'ENT' })).status, 422);
  assert.equal((await d.put('/api/me/profile', { name: 'Dr. Rahul Menon' })).status, 422, 'speciality required');
  const ok = await d.put('/api/me/profile', { name: 'Rahul  Menon ', specialty: 'Cardiologist' }); assert.equal(ok.status, 200); assert.equal(ok.body.name, 'Dr. Rahul Menon');
  const dir = Object.values((await d.get('/api/ui/bundle')).body.doctors).find((x) => /Rahul/.test(x.name)); assert.equal(dir.spec, 'Cardiologist');
  const n = await as('nurse2@sunrise.test'); assert.equal((await n.put('/api/me/profile', { name: 'Meera Joseph' })).status, 200);
  assert.equal((await (await as('ramesh@example.test')).put('/api/me/profile', { name: 'Hacker' })).status, 403);
  assert.equal((await new Client().put('/api/me/profile', { name: 'Nobody' })).status, 401);
});
