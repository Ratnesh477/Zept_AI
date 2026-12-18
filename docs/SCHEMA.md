# Schema (SQLite, `lib/db.js`)

| Table | Key columns | Notes |
|---|---|---|
| hospitals | id, name, city | |
| users | id, email (unique), role, hospital_id, pw_hash | roles: patient, receptionist, nurse, doctor, admin. scrypt-hashed passwords. Staff only created by an admin (or seed). |
| sessions | token, user_id, expires_at | HttpOnly cookie `zs`, 8 h |
| patients | id, user_id (unique), name, dob | **stable patientId**; people are never matched by name |
| visits | id, patient_id, hospital_id, doctor_id, nurse_id, status | **new visitId per attendance** |
| grants | visit_id, hospital_id, doctor_id, active, revoked_at | patient sharing; staff access requires an active grant |
| conversations | visit_id, state (draft/finished), facts JSON | facts per slot: answered / denied; absent = not asked |
| turns | visit_id, seq, role, text, client_msg_id | ordered, `UNIQUE(visit_id, seq)`, unique client_msg_id => idempotent retries |
| summaries | visit_id, version, status (processing/ready/failed), content, source_turns, provider | `UNIQUE(visit_id, version)`: one initial summary per visit |
| vitals | visit_id, revision, status (draft/submitted), vals, measured_at, nurse_id, notes | revisions are append-only; patient-reported readings stay in the intake summary |
| briefings | visit_id, version, status (processing/ready/stale/failed), content, source_refs, input_hash, provider | new version when inputs change; old ones kept as `stale` |
| doctor_notes | visit_id, doctor_id, text | separate from generated text; survive regeneration |
| user_photos | user_id (PK), mime, bytes, updated_at | one profile photo per user (additive table, created with IF NOT EXISTS; no schema-version change). The browser crops it to 256×256 JPEG before upload, which also strips EXIF/location |
| jobs | id, kind (`briefing`), visit_id, status (`queued`/`running`/`done`/`failed`), retry, attempts, error, created_at, started_at, finished_at | durable background-job queue (additive table). `running` rows left by a crash are re-queued at start-up |
| audit | at, user_id, action, visit_id, detail | staff views/downloads (`visit.view`, `report.download`), uploads, attaches, profile changes |
| patient_profiles | patient_id (PK), phone, blood, height_cm, weight_kg, allergies, conditions, medications, updated_at | one row per patient; shown to staff only via an active share |
| reports | id, patient_id, name, mime, size, data (BLOB), uploaded_at, deleted | stored in the database; soft delete |
| visit_reports | visit_id, report_id | which reports the patient shared for which visit |
| prescriptions | id, visit_id, doctor_id, drug, dose, frequency, duration, instructions, allergy_ack | written during a consultation |
| hospital_info | hospital_id, phone, hours, address, tags | directory details |
| user_info | user_id, specialty | doctor specialty |
| appointments | id, patient_id, hospital_id, doctor_id, starts_at, reason, status (requested/confirmed/declined/cancelled), response | |
| inquiries / inquiry_messages | thread: patient, hospital, subject, status, unread flags; messages: sender_role, sender_id, text | patient <-> front desk |
| visit_flags | visit_id, flag, source | urgent wording found in the intake (e.g. chest pain) |
| reviews | visit_id (PK), doctor_id, briefing_version, briefing_status, reviewed_at | records that the doctor completed the consult, and which briefing version they saw |
| bot_sessions | visit_id (PK), bot_conversation_id | link to the external bot's conversation when `MYBOT_URL` is set |

Visit status flow: `intake` -> `intake_complete` -> (patient shares) `awaiting_checkin` -> (reception) `awaiting_vitals` -> (nurse submit) `briefing_pending` -> `ready_for_doctor` (or `briefing_failed`) -> `in_consult` -> `completed`.

Invariants enforced in code (tests in `tests/journey.test.mjs`)
* `ready_for_doctor` is set only after a briefing is saved successfully; no timers or sample reports.
* Vitals submission validates on the server, saves in one transaction with optimistic revision check, and only then starts generation.
* Access: patient = own visits; receptionist = own hospital + active grant; nurse = assigned + active grant; doctor = assigned + active grant; admin = no clinical content. Unauthorised visit ids return 404.
* Previous visits = same patientId, earlier, with an active grant to the doctor's hospital.
