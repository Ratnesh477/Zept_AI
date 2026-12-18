// Feature tests: profile, reports, prescriptions, appointments, front-desk messages, admin hospitals/cases, access log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const PORT = 4000 + Math.floor(Math.random() * 500);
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


before(async () => { const s = spawnSync('node', ['scripts/seed.mjs'], { env, encoding: 'utf8' }); assert.match(s.stdout, /Seeded/); await start(); });
after(async () => { await stop(); fs.rmSync(tmp, { recursive: true, force: true }); });
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
async function upload(c, name, buf) { const fd = new FormData(); fd.append('file', new Blob([buf]), name); const r = await fetch(BASE + '/api/patient/reports', { method: 'POST', headers: { cookie: c.cookie }, body: fd }); return { status: r.status, body: await r.json().catch(() => null) }; }
const bytes = async (c, url) => { const r = await fetch(BASE + url, { headers: { cookie: c.cookie } }); return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') }; };
const soon = (mins) => new Date(Date.now() + mins * 6e4).toISOString();
const ctx = {};

test('directory lists hospitals with details and doctor specialties', async () => {
  const p = await as('priya.nair@example.test'); const d = (await p.get('/api/hospitals')).body; const h1 = d.find((h) => /Sunrise/.test(h.name));
  assert.ok(h1.phone && h1.tags.includes('Cardiology')); assert.ok(h1.doctors.every((x) => 'specialty' in x)); assert.ok(h1.doctors.some((x) => x.specialty === 'Cardiologist'));
  assert.equal((await (await new Client().get('/api/hospitals'))).status, 401);
  Object.assign(ctx, { p, h1, h2: d.find((h) => /Greenview/.test(h.name)), anjali: h1.doctors.find((x) => /Anjali/.test(x.name)).id, vikram: h1.doctors.find((x) => /Vikram/.test(x.name)).id });
});

test('profile: validation, saving, and doctors see it only through an active share', async () => {
  const { p, h1, anjali } = ctx;
  assert.equal((await p.put('/api/patient/profile', { name: '', sex: 'Female' })).status, 422);
  assert.equal((await p.put('/api/patient/profile', { name: 'Priya Nair', age: 34, sex: 'Female', blood: 'Z+' })).status, 422);
  assert.equal((await p.put('/api/patient/profile', { name: 'Priya Nair', age: 34, sex: 'Female', heightCm: 9 })).status, 422);
  const ok = await p.put('/api/patient/profile', { name: 'Priya Nair', age: 34, sex: 'Female', phone: '+91 98450 11223', blood: 'B+', heightCm: 162, weightKg: 61, allergies: 'Penicillin', conditions: 'Mild anaemia', medications: 'Iron tablets' });
  assert.equal(ok.status, 200); assert.equal((await p.get('/api/patient/profile')).body.allergies, 'Penicillin');
  const v = (await p.post('/api/intake/start', { hospitalId: h1.id, doctorId: anjali })).body.visitId; ctx.v = v;
  for (const [i, t] of ['sore throat', 'two days', 'fever', 'none', 'none', 'none'].entries()) await p.post(`/api/visits/${v}/intake/message`, { text: t, clientMsgId: 'f' + i });
  await p.post(`/api/visits/${v}/intake/finish`);
  const d1 = await as('doctor1@sunrise.test'), rec = await as('reception@sunrise.test'), n1 = await as('nurse1@sunrise.test');
  assert.equal((await d1.get(`/api/visits/${v}`)).status, 404, 'not shared yet');
  await p.post(`/api/visits/${v}/share`, { doctorId: anjali });
  const q = (await rec.get('/api/reception/queue')).body; const row = q.queue.find((x) => x.id === v);
  assert.equal((await rec.get(`/api/visits/${v}`)).body.patientProfile, undefined, 'reception gets no clinical profile');
  await rec.post(`/api/visits/${v}/checkin`, { patientId: row.patient_id, nurseId: q.staff.nurses.find((n) => /Meera/.test(n.name)).id, doctorId: anjali });
  await n1.post(`/api/visits/${v}/vitals`, vitalsBody());
  await until(async () => (await d1.get(`/api/visits/${v}`)).body.status === 'ready_for_doctor'); // the briefing is a background job
  const dv = (await d1.get(`/api/visits/${v}`)).body; assert.equal(dv.patientProfile.allergies, 'Penicillin'); assert.equal(dv.patientProfile.blood, 'B+');
  Object.assign(ctx, { d1, rec, n1 });
});

test('reports: type and size checks, ownership, attaching to a visit, staff download only when attached', async () => {
  const { p, v, d1 } = ctx; const other = await as('ramesh@example.test');
  assert.equal((await upload(p, 'x.pdf', Buffer.from('not a pdf at all'))).status, 415, 'content sniffed, not just the name');
  assert.equal((await upload(p, 'big.pdf', Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
  const up = await upload(p, 'blood test (1).pdf', PDF); assert.equal(up.status, 201); const rid = up.body.id; assert.equal(up.body.mime, 'application/pdf');
  const up2 = await upload(p, 'scan.pdf', PDF);
  assert.deepEqual((await p.get('/api/patient/reports')).body.map((r) => r.id).sort(), [rid, up2.body.id].sort());
  assert.equal((await other.get('/api/patient/reports')).body.length, 0); assert.equal((await bytes(other, `/api/patient/reports/${rid}`)).status, 404);
  assert.equal((await bytes(p, `/api/patient/reports/${rid}`)).type, 'application/pdf');
  assert.equal((await bytes(d1, `/api/visits/${v}/reports/${rid}`)).status, 404, 'not attached: doctor cannot open it');
  const att = await p.put(`/api/visits/${v}/reports`, { reportIds: [rid] }); assert.equal(att.status, 200);
  assert.equal((await p.put(`/api/visits/${v}/reports`, { reportIds: [999999] })).status, 404);
  const f = await bytes(d1, `/api/visits/${v}/reports/${rid}`); assert.equal(f.status, 200); assert.ok(f.buf.equals(PDF));
  assert.equal((await bytes(d1, `/api/visits/${v}/reports/${up2.body.id}`)).status, 404, 'only the attached report');
  const dv = (await d1.get(`/api/visits/${v}`)).body; assert.deepEqual(dv.reports.map((r) => r.id), [rid]);
  assert.ok((await p.get('/api/patient/access')).body.views.length >= 1);
  assert.equal((await p.del(`/api/patient/reports/${up2.body.id}`)).status, 200); assert.equal((await p.get('/api/patient/reports')).body.length, 1);
  ctx.rid = rid;
});

test('prescriptions: only during consultation, allergy warning needs confirmation, patient reads them, other doctors blocked', async () => {
  const { p, v, d1 } = ctx; const d2 = await as('doctor2@sunrise.test');
  assert.equal((await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'Paracetamol', dose: '500 mg', freq: 'twice daily', days: 3 }] })).status, 409, 'consultation not started');
  assert.equal((await d1.post(`/api/visits/${v}/consult`, {})).status, 200);
  assert.equal((await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: '', dose: '1', freq: 'x', days: 0 }] })).status, 422);
  const warn = await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'Penicillin V', dose: '250 mg', freq: 'four times daily', days: 5 }] });
  assert.equal(warn.status, 409); assert.ok(JSON.stringify(warn.body.allergyMatch).includes('penicillin'));
  assert.equal((await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'Penicillin V', dose: '250 mg', freq: 'four times daily', days: 5 }], confirmAllergy: true })).status, 201);
  const ok = await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'Paracetamol', dose: '500 mg', freq: 'twice daily', days: 3 }], advice: 'After food' }); assert.equal(ok.status, 201);
  assert.equal((await d2.get(`/api/visits/${v}/prescriptions`)).status, 404); assert.equal((await d2.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'X', dose: '1', freq: 'x', days: 0 }] })).status, 404);
  assert.equal((await p.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'X', dose: '1', freq: 'x', days: 0 }] })).status, 403);
  assert.equal((await p.get('/api/patient/prescriptions')).body.length, 2); assert.equal((await d1.get('/api/doctor/prescriptions')).body.length, 2);
  assert.equal((await d1.del(`/api/visits/${v}/prescriptions`)).status >= 400, true);
  assert.equal((await d1.req('DELETE', `/api/visits/${v}/prescriptions`, { id: ok.body.id })).status, 200);
  assert.equal((await d1.post(`/api/visits/${v}/consult`, { action: 'complete' })).status, 200);
  assert.equal((await d1.post(`/api/visits/${v}/prescriptions`, { diagnosis: 'Viral fever', items: [{ drug: 'Late', dose: '1', freq: 'x', days: 0 }] })).status, 409, 'closed visit');
});

test('appointments: validation, limits, reception confirms with doctor clash check, hospital isolation, cancel and reschedule', async () => {
  const { p, h1, h2, anjali, vikram, d1 } = ctx; const rec = await as('reception@sunrise.test'), rec2 = await as('reception@greenview.test'), other = await as('ramesh@example.test');
  const t1 = soon(60 * 48);
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h1.id, startsAt: soon(5), reason: 'check' })).status, 422, 'too soon');
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h1.id, startsAt: soon(60 * 24 * 400), reason: 'check' })).status, 422, 'too far');
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h1.id, startsAt: t1, reason: '' })).status, 422);
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h1.id, doctorId: (h2.doctors[0]).id, startsAt: t1, reason: 'x' })).status, 422, 'doctor of another hospital');
  const a1 = await p.post('/api/patient/appointments', { hospitalId: h1.id, doctorId: anjali, startsAt: t1, reason: 'Follow-up on throat infection' }); assert.equal(a1.status, 201);
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h1.id, startsAt: t1, reason: 'again' })).status, 409, 'same time');
  assert.equal((await other.get('/api/patient/appointments')).body.length, 0);
  assert.equal((await rec2.get('/api/reception/appointments')).body.length, 0, 'other hospital sees nothing');
  assert.equal((await rec2.post(`/api/reception/appointments/${a1.body.id}`, { action: 'confirm' })).status, 404);
  assert.equal((await rec.post(`/api/reception/appointments/${a1.body.id}`, { action: 'nope' })).status, 400);
  assert.equal((await rec.post(`/api/reception/appointments/${a1.body.id}`, { action: 'confirm', response: 'See you then' })).status, 200);
  assert.equal((await d1.get('/api/doctor/appointments')).body.length, 1);
  // a second patient asking Anjali for the same slot is refused at confirmation
  assert.equal((await other.post('/api/patient/appointments', { hospitalId: h1.id, doctorId: anjali, startsAt: t1, reason: 'Cough' })).status, 409, 'a taken slot is refused up front');
  const b1 = await other.post('/api/patient/appointments', { hospitalId: h1.id, doctorId: vikram, startsAt: t1, reason: 'Cough' }); assert.equal(b1.status, 201);
  const clash = await rec.post(`/api/reception/appointments/${b1.body.id}`, { action: 'confirm', doctorId: anjali }); assert.equal(clash.status, 409, 'reassigning onto a busy doctor is refused');
  assert.equal((await rec.post(`/api/reception/appointments/${b1.body.id}`, { action: 'confirm' })).status, 200, 'the requested doctor is free');
  assert.equal((await rec.post(`/api/reception/appointments/${b1.body.id}`, { action: 'decline' })).status, 200, 'confirmed can still be declined');
  assert.equal((await p.put(`/api/patient/appointments/${a1.body.id}`, { startsAt: soon(60 * 72) })).status, 200);
  assert.equal((await p.get('/api/patient/appointments')).body[0].status, 'requested', 'moved appointment needs confirming again');
  assert.equal((await other.del(`/api/patient/appointments/${a1.body.id}`)).status, 404);
  assert.equal((await p.del(`/api/patient/appointments/${a1.body.id}`)).status, 200); assert.equal((await p.del(`/api/patient/appointments/${a1.body.id}`)).status, 409);
});

test('front-desk messages: threads, unread flags, closing, isolation', async () => {
  const { p, h1 } = ctx; const rec = await as('reception@sunrise.test'), rec2 = await as('reception@greenview.test'), other = await as('ramesh@example.test');
  assert.equal((await p.post('/api/patient/inquiries', { hospitalId: h1.id, subject: '', text: 'Hi' })).status, 422);
  const i = await p.post('/api/patient/inquiries', { hospitalId: h1.id, subject: 'Parking and timings', text: 'What time does the OPD open?' }); assert.equal(i.status, 201); const id = i.body.id;
  assert.equal((await rec.get('/api/reception/inquiries')).body.find((x) => x.id === id).staffUnread, 1);
  assert.equal((await rec2.get(`/api/inquiries/${id}`)).status, 404); assert.equal((await other.get(`/api/inquiries/${id}`)).status, 404); assert.equal((await rec2.get('/api/reception/inquiries')).body.length, 0);
  const t = (await rec.get(`/api/inquiries/${id}`)).body; assert.equal(t.messages.length, 1);
  assert.equal((await rec.get('/api/reception/inquiries')).body.find((x) => x.id === id).staffUnread, 0, 'opening clears unread');
  assert.equal((await rec.post(`/api/inquiries/${id}`, { text: 'OPD opens at 8 am.' })).status, 201);
  assert.equal((await p.get('/api/patient/inquiries')).body[0].patientUnread, 1); assert.equal((await p.get('/api/patient/inquiries')).body[0].status, 'answered');
  assert.equal((await p.get(`/api/inquiries/${id}`)).body.messages.length, 2); assert.equal((await p.get('/api/patient/inquiries')).body[0].patientUnread, 0);
  assert.equal((await other.post(`/api/inquiries/${id}`, { text: 'hi' })).status, 404);
  assert.equal((await p.del(`/api/inquiries/${id}`)).status, 200); assert.equal((await p.post(`/api/inquiries/${id}`, { text: 'thanks' })).status, 409);
});

test('admin: add and edit hospitals, operations-only case list, staff specialty; others are refused', async () => {
  const a = await as('admin@zeptai.test'), p = ctx.p;
  assert.equal((await p.post('/api/admin/hospitals', { name: 'X' })).status, 403); assert.equal((await a.post('/api/admin/hospitals', { name: '' })).status, 422);
  const h = await a.post('/api/admin/hospitals', { name: 'CityCare North', city: 'Bengaluru', phone: '+91 80 4100 2200', hours: '9-6', tags: 'Dermatology, Diabetes care, Dermatology' }); assert.equal(h.status, 201);
  assert.equal((await a.post('/api/admin/hospitals', { name: 'citycare north', city: 'bengaluru' })).status, 409);
  assert.equal((await a.put(`/api/admin/hospitals/${h.body.id}`, { name: 'CityCare North', city: 'Bengaluru', phone: '+91 80 0000 0000', tags: ['Dermatology'] })).status, 200);
  const list = (await a.get('/api/admin/hospitals')).body.find((x) => x.id === h.body.id); assert.deepEqual(list.tags, ['Dermatology']); assert.equal(list.phone, '+91 80 0000 0000');
  const dir = (await p.get('/api/hospitals')).body; assert.ok(dir.some((x) => x.name === 'CityCare North'));
  const s = await a.post('/api/admin/staff', { role: 'doctor', hospitalId: h.body.id, email: 'neha@citynorth.test', name: 'Dr. Neha Kapoor', password: 'ZeptAI-20265', specialty: 'Endocrinologist' }); assert.equal(s.status, 201);
  assert.equal((await p.get('/api/hospitals')).body.find((x) => x.id === h.body.id).doctors[0].specialty, 'Endocrinologist');
  const cases = (await a.get('/api/admin/cases')).body; assert.ok(cases.length >= 1); const dump = JSON.stringify(cases);
  assert.ok(!/Priya|sore throat|systolic|complaint/i.test(dump), 'admin case list has no patient names or clinical content');
  assert.equal((await p.get('/api/admin/cases')).status, 403);
});

test('revoking a share ends staff access to the visit, its reports and prescriptions at once', async () => {
  const { p, v, d1, rid } = ctx;
  assert.equal((await bytes(d1, `/api/visits/${v}/reports/${rid}`)).status, 200);
  assert.equal((await p.del(`/api/visits/${v}/share`)).status, 200);
  assert.equal((await bytes(d1, `/api/visits/${v}/reports/${rid}`)).status, 404); assert.equal((await d1.get(`/api/visits/${v}/prescriptions`)).status, 404);
  assert.equal((await d1.get('/api/doctor/prescriptions')).body.length, 0, 'revoked: not in the doctor list either');
  assert.equal((await p.get('/api/patient/prescriptions')).body.length, 1, 'the patient keeps their own prescriptions');
});

test('describe the issue BEFORE the appointment: booking can carry a finished conversation, which reaches reception ahead of time', async () => {
  const p = await as('arjun@example.test'); const hs = (await p.get('/api/hospitals')).body, h = hs.find((x) => /Sunrise/.test(x.name)), doc = h.doctors.find((x) => /Anjali/.test(x.name)).id;
  const start = await p.post('/api/intake/start', { mode: 'text', fresh: true }); assert.ok([200, 201].includes(start.status)); const cv = start.body.visitId;
  const at = new Date(Date.now() + 5 * 864e5); at.setUTCHours(5, 30, 0, 0); const startsAt = at.toISOString();
  const unfinished = await p.post('/api/patient/appointments', { hospitalId: h.id, doctorId: doc, startsAt, reason: 'Cough for a week', conversationId: cv });
  assert.equal(unfinished.status, 409, 'a conversation without a saved summary cannot be attached'); assert.equal((await p.get('/api/patient/appointments')).body.length, 0, 'and no half-made booking is left behind');
  for (const t of ['I have a cough for a week', 'a week', 'fever at night', 'none', 'none', 'none']) assert.equal((await p.post(`/api/visits/${cv}/intake/message`, { text: t, clientMsgId: 'c' + t.length + Math.random() })).status, 200);
  assert.equal((await p.post(`/api/visits/${cv}/intake/finish`)).body.status, 'ready');
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h.id, doctorId: doc, startsAt, reason: 'Cough for a week', conversationId: 999999 })).status, 404);
  const other = await as('ramesh@example.test'); assert.equal((await other.post('/api/patient/appointments', { hospitalId: h.id, doctorId: doc, startsAt, reason: 'x y z', conversationId: cv })).status, 404, "someone else's conversation");
  const ok = await p.post('/api/patient/appointments', { hospitalId: h.id, doctorId: doc, startsAt, reason: 'Cough for a week', conversationId: cv }); assert.equal(ok.status, 201); assert.equal(ok.body.shared, true);
  const mine = (await p.get('/api/patient/appointments')).body; assert.equal(mine.length, 1); assert.equal(mine[0].visitId ?? mine[0].caseId, ok.body.caseId);
  const rec = await as('reception@sunrise.test'); const row = (await rec.get('/api/reception/queue')).body.queue.find((x) => x.id === ok.body.caseId);
  assert.ok(row, 'reception sees the arrival in advance'); assert.ok(!/fever|cough/i.test(JSON.stringify(Object.keys(row))), 'but not the clinical summary');
  assert.equal((await p.post('/api/patient/appointments', { hospitalId: h.id, doctorId: doc, startsAt: new Date(+at + 864e5).toISOString(), reason: 'Booked without describing it' })).status, 201, 'describing the issue first is optional');
});
