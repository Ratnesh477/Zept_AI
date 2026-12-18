// Real-browser journey through the shipped front end (ui/index.html) against a real server and database:
// patient chat -> saved summary -> share -> reception check-in -> nurse vitals (draft, conflict) -> briefing -> doctor notes/prescription/complete,
// then a restart, then the access matrix for every role. No demo controls, no page errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 4300 + Math.floor(Math.random() * 90), BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zui-'));
const env = { ...process.env, DB_PATH: path.join(tmp, 't.db'), ANTHROPIC_API_KEY: '', GOOGLE_API_KEY: '', GEMINI_API_KEY: '', MYBOT_URL: '' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv, browser; const errs = [];
async function start() { srv = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: 'ignore' }); for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(250); } throw new Error('server did not start'); }
before(async () => { spawnSync('node', ['scripts/seed.mjs'], { env }); await start(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.kill('SIGTERM'); await sleep(300); fs.rmSync(tmp, { recursive: true, force: true }); });
async function login(email, password = 'ZeptAI-2026') {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 } }), p = await c.newPage();
  p.on('pageerror', (e) => errs.push(email + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/TUNNEL|401|Failed to load resource/.test(m.text())) errs.push(email + ': ' + m.text()); });
  await p.goto(BASE + '/'); await p.fill('input[type=email]', email); await p.fill('input[type=password]', password); await p.click('button:has-text("Sign in") >> nth=-1'); await p.waitForTimeout(900); return { p, c };
}
const bundle = async (c) => (await c.request.get(BASE + '/api/ui/bundle')).json();
const A = {};

test('sign-in is real: no demo logins, wrong password refused, staff cannot self-register', async () => {
  const c = await browser.newContext(), p = await c.newPage(); await p.goto(BASE + '/');
  const html = await p.content(); assert.ok(!/demo (login|account|build|password)|quick sign|Reset demo/i.test(html), 'no demo controls on the page');
  await p.fill('input[type=email]', 'priya.nair@example.test'); await p.fill('input[type=password]', 'wrong-password-1'); await p.click('button:has-text("Sign in") >> nth=-1'); await p.waitForTimeout(700);
  assert.ok(await p.locator('text=/incorrect|invalid|not match|try again/i').first().isVisible(), 'wrong password shows an error');
  assert.equal((await c.request.get(BASE + '/api/ui/bundle')).status(), 401);
  await c.close();
});

test('patient: conversation with the bot is saved, summary stored, shared with a doctor', async () => {
  A.pt = await login('priya.nair@example.test'); const p = A.pt.p;
  await p.evaluate(() => { location.hash = '#patient-conversations'; }); await p.click('[data-act=start-chat-go]'); await p.waitForSelector('#chatIn');
  for (const a of ['I have had a headache for three days', 'three days', 'nausea', 'asthma', 'salbutamol', 'none']) { await p.fill('#chatIn', a); await p.press('#chatIn', 'Enter'); await p.waitForTimeout(600); }
  await p.click('[data-act=chat-end]'); await p.waitForSelector('text=Summary for your doctor');
  const b = await bundle(A.pt.c); const conv = Object.values(b.conversations)[0]; assert.equal(conv.status, 'completed'); assert.ok(conv.summary && conv.summary.symptoms.includes('headache'));
  assert.ok(Object.values(b.turns).length >= 12, 'transcript saved turn by turn');
  await p.click('.btn:has-text("Share with a hospital")'); await p.locator('#overlay input[type=radio]').first().check(); await p.fill('#overlay textarea', 'Headache for three days');
  await p.click('[data-act=sh-next]'); await p.click('[data-act=sh-next]'); await p.click('#shGo'); await p.waitForSelector('[data-act=sh-track]');
  const b2 = await bundle(A.pt.c); assert.equal(Object.values(b2.cases).length, 1); assert.equal(Object.values(b2.cases)[0].status, 'shared'); A.visit = Object.values(b2.cases)[0].id;
});

test('before arrival: doctor and nurse see nothing of the case; reception sees the arrival but no clinical content', async () => {
  const d = await login('doctor1@sunrise.test'), n = await login('nurse1@sunrise.test'), r = await login('reception@sunrise.test');
  assert.equal(Object.keys((await bundle(d.c)).cases).length, 0, 'doctor: nothing until check-in');
  assert.equal(Object.keys((await bundle(n.c)).cases).length, 0, 'nurse: nothing until check-in');
  const rb = await bundle(r.c); assert.equal(Object.keys(rb.cases).length, 1);
  const dump = JSON.stringify(rb); assert.ok(!/headache|salbutamol|asthma|nausea/i.test(dump.replace(/Headache for three days/g, '')), 'reception gets no summary, transcript or reports');
  assert.equal(Object.keys(rb.conversations).length + Object.keys(rb.reports).length + Object.keys(rb.aiReports).length, 0);
  A.rec = r; A.doc = d; A.nur = n;
});

test('reception checks the patient in (ID confirmed) and assigns a nurse; reception cannot enter vitals', async () => {
  const r = A.rec.p; await r.evaluate(() => { location.hash = '#receptionist-queue'; }); await r.waitForSelector('[data-act=open-case]'); await r.click('[data-act=open-case]'); await r.click('[data-act=checkin]'); await r.waitForSelector('#ciId');
  await r.click('#overlay footer .btn.primary'); await r.waitForTimeout(500); assert.ok(await r.locator('text=/photo ID/i').first().isVisible(), 'checking in without confirming ID is blocked');
  await r.check('#ciId'); await r.click('#overlay footer .btn.primary'); await r.waitForTimeout(1200);
  const st = Object.values((await bundle(A.rec.c)).cases)[0].status; assert.equal(st, 'checked_in');
  const v = await A.rec.c.request.post(`${BASE}/api/visits/${A.visit}/vitals`, { data: { values: {}, expectedRevision: 0 } }); assert.ok([403, 404].includes(v.status()), 'reception is refused the vitals API');
});

test('nurse: draft survives closing the browser, measured vitals are saved, stale edits are rejected, briefing becomes ready', async () => {
  const n = A.nur.p; await n.evaluate(() => { location.hash = '#nurse-queue'; }); await n.waitForSelector('[data-act=open-case]'); await n.click('[data-act=open-case]'); await n.waitForSelector('#vitForm');
  await n.fill('#vt-sys', '150'); await n.fill('#vt-dia', '95'); await n.waitForTimeout(2200);
  const dr = Object.values((await bundle(A.nur.c)).cases)[0]; assert.equal(dr.status, 'checked_in'); assert.equal(dr.draft.values.systolic, 150, 'draft saved on the server');
  await A.nur.c.close(); const n2 = await login('nurse1@sunrise.test'); await n2.p.evaluate(() => { location.hash = '#nurse-queue'; }); await n2.p.waitForSelector('[data-act=open-case]'); await n2.p.click('[data-act=open-case]'); await n2.p.waitForSelector('#vitForm');
  assert.equal(await n2.p.inputValue('#vt-sys'), '150', 'draft restored after reopening'); assert.equal((await bundle(n2.c)).aiReports && Object.keys((await bundle(n2.c)).aiReports).length, 0, 'a draft never generates a briefing');
  const vals = { heightCm: 170, weightKg: 70, sugar: 95, sys: 182, dia: 100, pulse: 88, temp: 37.2, spo2: 97 };
  for (const [k, v] of Object.entries(vals)) await n2.p.fill('#vt-' + k, String(v));
  await n2.p.click('#vitGo'); await n2.p.waitForSelector('text=Handed off');
  let d; for (let i = 0; i < 100; i++) { d = await bundle(n2.c); if (Object.values(d.cases)[0].status === 'ready_for_doctor') break; await sleep(150); } const c0 = Object.values(d.cases)[0]; assert.equal(c0.status, 'ready_for_doctor'); assert.equal(Object.values(d.visits)[0].vitals.sys, 182);
  const stale = await n2.c.request.post(`${BASE}/api/visits/${A.visit}/vitals`, { data: { values: { heightCm: 170, weightKg: 70, systolic: 120, diastolic: 80, pulse: 70, tempC: 36.8, glucoseMgDl: 95, glucoseType: 'Fasting' }, measuredAt: new Date().toISOString(), expectedRevision: 0 } });
  assert.equal(stale.status(), 409, 'edit conflict check'); assert.equal((await stale.json()).currentRevision, 1);
  A.nur = n2;
});

test('doctor: sees briefing with dated history, saves notes, prescribes, completes; patient then sees the prescription', async () => {
  const d = await login('doctor1@sunrise.test'), p = d.p; await p.evaluate(() => { location.hash = '#doctor-queue'; }); await p.waitForSelector('[data-act=open-brief]'); await p.click('[data-act=open-brief]'); await p.waitForSelector('text=Doctor notes');
  assert.ok(await p.locator('text=/182\\/100/').first().isVisible()); await p.fill('#dn-dx', 'Tension headache'); await p.fill('#dn-text', 'Hydration; recheck BP'); await p.click('button:has-text("Save note")'); await p.waitForTimeout(700);
  const b = await bundle(d.c); assert.equal(Object.values(b.doctorNotes).length, 1);
  const rx = await d.c.request.post(`${BASE}/api/visits/${A.visit}/prescriptions`, { data: { diagnosis: 'Tension headache', items: [{ drug: 'Paracetamol', dose: '500 mg', freq: 'twice daily', days: 3 }] } }); assert.equal(rx.status(), 201);
  await p.click('[data-act=mark-reviewed]'); await p.click('[data-act=confirm-yes]'); await p.waitForTimeout(1200);
  const b2 = await bundle(d.c); assert.equal(Object.values(b2.cases)[0].status, 'reviewed');
  const pb = await bundle(A.pt.c); assert.equal(Object.values(pb.prescriptions).length, 1); assert.equal(Object.values(pb.cases)[0].status, 'reviewed');
  A.doc = d;
});

test('data survives a server restart and a fresh sign-in', async () => {
  for (const x of [A.pt, A.rec, A.nur, A.doc]) await x.c.close();
  srv.kill('SIGTERM'); await sleep(800); await start();
  const d = await login('doctor1@sunrise.test'); const b = await bundle(d.c);
  assert.equal(Object.values(b.cases)[0].status, 'reviewed'); assert.equal(Object.values(b.visits)[0].vitals.sys, 182); assert.equal(Object.values(b.doctorNotes)[0].diagnosis, 'Tension headache'); assert.equal(Object.values(b.aiReports).length, 1);
  assert.ok(Object.values(b.turns).length >= 12, 'transcript still there'); A.doc = d;
});

test('access matrix: admin sees operations only; other doctors, hospitals and patients see nothing', async () => {
  const a = await login('admin@zeptai.test'), ab = await bundle(a.c);
  const dump = JSON.stringify(ab); assert.ok(!/Priya|headache|182|Tension|Paracetamol/i.test(dump), 'admin bundle has no patient names or clinical content');
  assert.equal(ab.patientCount >= 4, true); assert.equal(Object.values(ab.cases)[0].patientId.startsWith('Patient #'), true);
  assert.ok((await a.c.request.get(`${BASE}/api/visits/${A.visit}`)).status() >= 403, 'admin cannot open a visit');
  const d2 = await login('doctor2@sunrise.test'); assert.equal(Object.keys((await bundle(d2.c)).cases).length, 0, 'another doctor in the same hospital');
  const g = await login('doctor@greenview.test'); assert.equal(Object.keys((await bundle(g.c)).cases).length, 0, 'a doctor at another hospital');
  assert.equal((await g.c.request.get(`${BASE}/api/visits/${A.visit}`)).status() >= 403, true);
  const other = await login('priya.nair2@example.test'), ob = await bundle(other.c); assert.equal(Object.keys(ob.cases).length + Object.keys(ob.conversations).length, 0, 'same-name patient is isolated');
  assert.equal((await other.c.request.get(`${BASE}/api/visits/${A.visit}`)).status() >= 403, true);
  const n2 = await login('nurse2@sunrise.test'); assert.equal(Object.keys((await bundle(n2.c)).cases).length, 0, 'a nurse the visit was not assigned to');
});

test('revoking a share removes the doctor\'s access at once', async () => {
  const pt = await login('priya.nair@example.test'); const r = await pt.c.request.delete(`${BASE}/api/visits/${A.visit}/share`); assert.equal(r.status(), 200);
  const d = A.doc; const b = await bundle(d.c); assert.equal(Object.keys(b.cases).length, 0, 'doctor lost the visit'); assert.equal((await d.c.request.get(`${BASE}/api/visits/${A.visit}`)).status() >= 403, true);
  assert.equal(errs.length, 0, 'no page errors: ' + errs.join(' | '));
});

test('booking: the issue is described to ZeptAI in a step BEFORE choosing the time, then the summary travels with the request', async () => {
  const pt = await login('ramesh@example.test'), p = pt.p; await p.evaluate(() => { location.hash = '#patient-appointments'; }); await p.click('[data-act=apt-new] >> nth=0');
  await p.waitForSelector('[data-act=bk-talk]'); assert.equal(await p.locator('#bkReason').count(), 0, 'step 1 shows the conversation option, not the time form');
  await p.click('[data-act=bk-talk]'); await p.waitForSelector('[data-act=start-chat-go]'); assert.ok(await p.locator('text=/before booking/i').first().isVisible());
  await p.click('[data-act=start-chat-go]'); await p.waitForSelector('#chatIn');
  for (const a of ['chest tightness when I climb stairs', 'two weeks', 'sweating', 'diabetes', 'metformin', 'none']) { await p.fill('#chatIn', a); await p.press('#chatIn', 'Enter'); await p.waitForTimeout(600); }
  await p.click('[data-act=chat-end]'); await p.click('[data-act=bk-resume]'); await p.waitForSelector('#bkReason'); assert.match(await p.inputValue('#bkReason'), /chest tightness/i, 'reason is prefilled from the summary');
  await p.locator('#overlay .slot:not([disabled])').first().click(); await p.click('#bkGo'); await p.waitForSelector('text=/summary was shared/i');
  const b = await bundle(pt.c); assert.equal(Object.values(b.appointments).length, 1); assert.ok(Object.values(b.appointments)[0].caseId, 'appointment is linked to the shared case');
  await p.click('[data-act=close]'); await p.waitForTimeout(300); assert.equal(await p.locator('text=/describing your issue before booking/i').count(), 0, 'the pre-booking banner is gone');
  assert.equal(errs.length, 0, 'no page errors: ' + errs.join(' | '));
  await pt.c.close();
});
