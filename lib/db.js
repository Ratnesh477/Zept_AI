// SQLite persistence (node:sqlite, no native build). One connection per process.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 3;
const SCHEMA = `
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS hospitals(id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('patient','receptionist','nurse','doctor','admin')),
  hospital_id INTEGER REFERENCES hospitals(id), pw_hash TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','pending','rejected')), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
-- stable patientId: one row per person, never matched by name
CREATE TABLE IF NOT EXISTS patients(id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL REFERENCES users(id), name TEXT NOT NULL, dob TEXT, age INTEGER, sex TEXT);
-- new visitId per attendance
CREATE TABLE IF NOT EXISTS visits(
  id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id),
  hospital_id INTEGER REFERENCES hospitals(id),
  doctor_id INTEGER REFERENCES users(id), nurse_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL, created_at TEXT NOT NULL, arrived_at TEXT, completed_at TEXT,
  concern TEXT, token TEXT, walk_in INTEGER NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT 'text', title TEXT,
  intake_kind TEXT NOT NULL DEFAULT 'chat', source_visit_id INTEGER, shared_at TEXT);
CREATE TABLE IF NOT EXISTS grants(
  id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), patient_id INTEGER NOT NULL,
  hospital_id INTEGER NOT NULL, doctor_id INTEGER, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, revoked_at TEXT, expires_at TEXT);
CREATE TABLE IF NOT EXISTS patient_profiles(patient_id INTEGER PRIMARY KEY REFERENCES patients(id), phone TEXT, blood TEXT, height_cm REAL, weight_kg REAL, allergies TEXT, conditions TEXT, medications TEXT, emergency_name TEXT, emergency_phone TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prescriptions(id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), doctor_id INTEGER NOT NULL, diagnosis TEXT NOT NULL, findings TEXT, advice TEXT, follow_up_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prescription_items(id INTEGER PRIMARY KEY, prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE, drug TEXT NOT NULL, dose TEXT NOT NULL, frequency TEXT NOT NULL, days INTEGER NOT NULL, allergy_ack INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS meds(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id), name TEXT NOT NULL, dose TEXT, when_text TEXT, label TEXT, prescription_id INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS med_logs(med_id INTEGER NOT NULL REFERENCES meds(id) ON DELETE CASCADE, day TEXT NOT NULL, taken INTEGER NOT NULL, PRIMARY KEY(med_id,day));
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id), name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, uploaded_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, title TEXT, category TEXT, provider TEXT, report_date TEXT);
CREATE TABLE IF NOT EXISTS visit_reports(visit_id INTEGER NOT NULL REFERENCES visits(id), report_id INTEGER NOT NULL REFERENCES reports(id), PRIMARY KEY(visit_id,report_id));
CREATE TABLE IF NOT EXISTS hospital_info(hospital_id INTEGER PRIMARY KEY REFERENCES hospitals(id), phone TEXT, hours TEXT, address TEXT, tags TEXT);
CREATE TABLE IF NOT EXISTS user_info(user_id INTEGER PRIMARY KEY REFERENCES users(id), specialty TEXT);
CREATE TABLE IF NOT EXISTS appointments(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id), hospital_id INTEGER NOT NULL REFERENCES hospitals(id), doctor_id INTEGER REFERENCES users(id),
  starts_at TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('requested','confirmed','declined','cancelled','completed')), type TEXT NOT NULL DEFAULT 'In-person', visit_id INTEGER, response TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS appt_hosp ON appointments(hospital_id,starts_at);
CREATE TABLE IF NOT EXISTS inquiries(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id), hospital_id INTEGER NOT NULL REFERENCES hospitals(id), subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN('open','answered','closed')) DEFAULT 'open', patient_unread INTEGER NOT NULL DEFAULT 0, staff_unread INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inquiry_messages(id INTEGER PRIMARY KEY, inquiry_id INTEGER NOT NULL REFERENCES inquiries(id), sender_role TEXT NOT NULL, sender_id INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visit_flags(id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), flag TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reviews(visit_id INTEGER PRIMARY KEY REFERENCES visits(id), doctor_id INTEGER NOT NULL, briefing_version INTEGER, briefing_status TEXT, reviewed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bot_sessions(visit_id INTEGER PRIMARY KEY REFERENCES visits(id), bot_conversation_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations(visit_id INTEGER PRIMARY KEY REFERENCES visits(id), state TEXT NOT NULL DEFAULT 'draft', facts TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS turns(
  id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), seq INTEGER NOT NULL,
  role TEXT NOT NULL CHECK(role IN('patient','assistant')), text TEXT NOT NULL, client_msg_id TEXT,
  provider TEXT, created_at TEXT NOT NULL, UNIQUE(visit_id,seq));
CREATE UNIQUE INDEX IF NOT EXISTS turns_cmid ON turns(visit_id,client_msg_id) WHERE client_msg_id IS NOT NULL AND role='patient';
-- one initial summary per visit (idempotent finish)
CREATE TABLE IF NOT EXISTS summaries(
  id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK(status IN('processing','ready','failed')), content TEXT, source_turns TEXT,
  provider TEXT, error TEXT, generated_at TEXT, UNIQUE(visit_id,version));
CREATE TABLE IF NOT EXISTS vitals(
  id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN('draft','submitted')), vals TEXT NOT NULL, measured_at TEXT,
  nurse_id INTEGER NOT NULL REFERENCES users(id), notes TEXT, created_at TEXT NOT NULL, UNIQUE(visit_id,revision));
CREATE TABLE IF NOT EXISTS briefings(
  id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN('processing','ready','stale','failed')), content TEXT, source_refs TEXT,
  input_hash TEXT, provider TEXT, error TEXT, generated_at TEXT, UNIQUE(visit_id,version));
CREATE TABLE IF NOT EXISTS doctor_notes(id INTEGER PRIMARY KEY, diagnosis TEXT, visit_id INTEGER NOT NULL REFERENCES visits(id), doctor_id INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
-- profile photos (additive: no schema-version bump). One small image per user, stored in the database.
CREATE TABLE IF NOT EXISTS user_photos(user_id INTEGER PRIMARY KEY REFERENCES users(id), mime TEXT NOT NULL, bytes BLOB NOT NULL, updated_at TEXT NOT NULL);
-- durable background jobs (additive: no schema-version bump). The worker claims one queued job at a time; a crash leaves 'running' rows that are re-queued at start-up.
CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, visit_id INTEGER NOT NULL REFERENCES visits(id), status TEXT NOT NULL CHECK(status IN('queued','running','done','failed')), retry INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT);
CREATE INDEX IF NOT EXISTS jobs_open ON jobs(status, id);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, action TEXT NOT NULL, visit_id INTEGER, detail TEXT);
`;

const g = globalThis;
export function db() {
  if (!g.__zdb) {
    const file = process.env.DB_PATH || path.join(process.cwd(), 'data', 'zeptai.db');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const d = new DatabaseSync(file);
    const ver = d.prepare('PRAGMA user_version').get().user_version;
    const hasUsers = d.prepare("SELECT 1 x FROM sqlite_master WHERE name='users'").get();
    if (hasUsers && ver !== SCHEMA_VERSION) throw new Error(`Database ${file} was created by an older version of ZeptAI (schema ${ver}, need ${SCHEMA_VERSION}). Delete the file and run "npm run seed" again.`);
    d.exec(SCHEMA);
    d.exec('PRAGMA user_version=' + SCHEMA_VERSION);
    g.__zdb = d;
  }
  return g.__zdb;
}
export const now = () => new Date().toISOString();
export const q = {
  get: (sql, ...a) => db().prepare(sql).get(...a),
  all: (sql, ...a) => db().prepare(sql).all(...a),
  run: (sql, ...a) => db().prepare(sql).run(...a),
};
// Atomic transaction; rolls back on throw so a failed save never leaves partial state.
export function tx(fn) {
  const d = db();
  d.exec('BEGIN IMMEDIATE');
  try { const r = fn(); d.exec('COMMIT'); return r; }
  catch (e) { try { d.exec('ROLLBACK'); } catch {} throw e; }
}
export const audit = (userId, action, visitId, detail) =>
  q.run('INSERT INTO audit(at,user_id,action,visit_id,detail) VALUES(?,?,?,?,?)', now(), userId ?? null, action, visitId ?? null, detail ? JSON.stringify(detail) : null);
export const J = (s) => (s ? JSON.parse(s) : null);
