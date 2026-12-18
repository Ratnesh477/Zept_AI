# API contract (JSON, cookie session `zs`)

Errors: `{"error": "message", ...}` with 400 invalid, 401 not signed in, 403 role not allowed, 404 not found **or not yours**, 409 state conflict, 422 validation (`errors` per field), 502 provider failure (`retry: true`).

| Method & path | Role | Purpose |
|---|---|---|
| GET `/api/health` | none | db + mode |
| POST `/api/auth/login` `{email,password}` / `signup` / `logout`; GET `/api/me` | any | patients sign in at once; `role: doctor|nurse|receptionist` + `hospitalId` creates a **pending request** (202) an admin must approve |
| GET `/api/hospitals` | patient | hospitals + doctors |
| POST `/api/intake/start` `{hospitalId, doctorId?}` | patient | creates visitId + conversation (resumes open draft) |
| GET `/api/visits/:id/intake` | patient | turns, progress, summary status |
| POST `/api/visits/:id/intake/message` `{text, clientMsgId}` | patient | idempotent per clientMsgId; 502 keeps the patient turn, retry same id |
| POST `/api/visits/:id/intake/finish` | patient | saves ONE summary; repeat returns the same; failure -> status `failed`, retry allowed |
| POST / DELETE `/api/visits/:id/share` `{doctorId?}` | patient | grant / revoke access for this visit |
| GET `/api/patient/visits` | patient | my visits |
| GET `/api/reception/queue` | receptionist | shared visits of this hospital + nurses/doctors |
| POST `/api/visits/:id/checkin` `{patientId, nurseId, doctorId?}` | receptionist | confirms patient, records arrival, assigns, routes to awaiting_vitals |
| GET `/api/nurse/queue` | nurse | my assigned visits |
| PUT `/api/visits/:id/vitals` | nurse | save draft (never triggers generation) |
| POST `/api/visits/:id/vitals` `{values, measuredAt, notes, expectedRevision}` | nurse | validate + save revision, then start briefing job. 409 if revision moved |
| POST `/api/visits/:id/briefing` | doctor, nurse | retry a failed job |
| GET `/api/doctor/queue` | doctor | assigned cases |
| GET `/api/visits/:id` | role-shaped | patient: intake+vitals; reception: header; nurse: summary+vitals; doctor: briefing, transcript, vitals, history, notes. Doctor reads refresh the briefing only if inputs changed |
| POST `/api/visits/:id/consult` `{action?: "complete"}` | doctor | start (default) / complete consultation |
| POST / PUT `/api/visits/:id/notes` | doctor | add / edit own note |
| GET / POST `/api/admin/staff` | admin | list staff+audit / create staff (optional `specialty`) |

Vitals fields (units fixed): heightCm, weightKg, systolic, diastolic (mmHg), glucoseMgDl, tempC, pulse (bpm), spo2 (% optional).

## Added features (all enforce the same role / grant rules; unauthorised -> 404)

| Method & path | Role | Purpose |
|---|---|---|
| GET `/api/patient/profile`, PUT same | patient | health profile (phone, blood group, height, weight, allergies, conditions, medications) + name/DOB/sex. 422 with per-field `errors`. Doctors read it only through an active share |
| POST/DELETE `/api/me/photo` | any signed-in | upload (multipart `photo`, ≤2 MB, type judged from the bytes: JPEG/PNG/WebP) or remove own profile photo. 415 bad type, 413 too large |
| GET `/api/users/{id}/photo` | any signed-in | own photo always; staff photos to anyone signed in; a patient's photo only to staff of a hospital holding a live share of that patient's visit (never admin, never other patients). ETag, `nosniff`, private cache; 404 otherwise |
| PUT `/api/me/profile` | doctor, nurse, reception, admin | edit own display name (doctors also speciality). 403 for patients (they use `/api/patient/profile`) |
| GET / POST `/api/patient/reports` (multipart `file`) | patient | list / upload PDF, PNG, JPEG, max 5 MB; type is sniffed from the bytes (415 / 413 otherwise) |
| GET / DELETE `/api/patient/reports/:rid` | patient | download / delete own report |
| GET / PUT `/api/visits/:id/reports` `{reportIds}` | patient (PUT), any authorised role (GET) | attach reports to one visit (replaces the set; max 20) |
| GET `/api/visits/:id/reports/:rid` | patient, assigned doctor, nurse | download; staff only when attached to this visit. Doctors may also open reports attached to an **authorised previous visit**. Every staff download is audited |
| GET `/api/patient/access` | patient | who shared with / who opened what (staff views and downloads) |
| GET / POST `/api/patient/appointments`; PUT / DELETE `/api/patient/appointments/:id` | patient | request, reschedule, cancel (limits and validation, 422) |
| GET `/api/reception/appointments`; POST `/api/reception/appointments/:id` `{action: confirm/decline, doctorId?, response?}` | receptionist | confirm with doctor clash check / decline; own hospital only |
| GET `/api/doctor/appointments` | doctor | confirmed appointments for me |
| GET / POST `/api/patient/inquiries`; GET / POST / DELETE `/api/inquiries/:id` | patient, receptionist | message threads with a hospital front desk; unread flags; DELETE closes |
| GET `/api/reception/inquiries` | receptionist | threads for this hospital |
| GET / POST `/api/visits/:id/prescriptions`; DELETE with `?pid=` | doctor (write), patient (read) | prescribe only during a started consultation; allergy hit needs `allergyAck:true` (409 otherwise) |
| GET `/api/patient/prescriptions`; GET `/api/doctor/prescriptions` | patient / doctor | my prescriptions (doctor: only visits with an active share) |
| GET `/api/admin/hospitals`; POST same; PUT `/api/admin/hospitals/:id` | admin | hospital directory details (phone, hours, address, tags) |
| GET `/api/admin/cases` | admin | operations metadata only (ids, status, counts) - no names, no clinical content |

Notes
* `GET /api/visits/:id` for a doctor also returns `flags` (urgent wording seen in the intake), `review` (outcome recorded when the consult is completed), `prescriptions`, `reports`, `patientProfile` and `history` items that contain `reports` and source ids such as `visit:12/report:3`. Files are **references only**: the briefing never reads their contents.
* Briefing inputs: intake summary, submitted vitals, patient profile (via the share), authorised previous visits (summary, vitals, notes, report references). Changing any of them changes the input hash, so the next doctor read regenerates the briefing as a new version.
* Vitals drafts: `PUT /api/visits/:id/vitals` (the nurse screen autosaves ~1.5 s after the last edit and also has Save draft); drafts never start generation.
* Bot provider: set `MYBOT_URL` to use the external FastAPI bot (`/api/v1/chat/start|message|summary/{id}`); the session id is kept in `bot_sessions`.

## Front-end endpoints (role-scoped)
| Route | Who | Meaning |
|---|---|---|
| GET `/api/public/hospitals` | anyone | `[{id,name,city}]` for the staff sign-up form |
| GET `/api/ui/bundle` | any signed-in role | everything that role may see, already filtered on the server: patient (own data), reception (arrivals, no clinical content), nurse (assigned visits: initial summary, vitals, draft), doctor (visits after check-in: briefing, transcript, reports, earlier authorised visits, own notes), admin (operations metadata and `Patient #id` only) |
| POST `/api/ui/share` | patient | share one conversation and chosen reports with a doctor; copies it into a new visit (a patient keeps one patientId, every attendance has its own visitId) |
| POST `/api/admin/staff/:id` `{action: approve|reject}` | admin | decide a pending staff request (409 if already decided) |
| PUT/POST `/api/visits/:id/vitals` | nurse | draft autosave / submit; `expectedRevision` is checked, a stale edit returns 409 with `currentRevision` |

The front end reloads the bundle after every change, so what is on screen is always what the server holds.

| POST `/api/speech/transcribe` multipart `audio` (<= 5 MB) | patient | `{text, raw, cleaned}`; `503 {code:'stt_off'}` when no `STT_API_KEY`; `502 {retry:true}` on provider failure; silence returns `text:''` |
| POST `/api/patient/appointments` + optional `conversationId` | patient | the patient described the issue first: the finished conversation is shared with the chosen doctor (30 days), linked to the appointment (`visitId`) and appears in reception's queue ahead of arrival. Checked before booking: unfinished or foreign conversation -> 409/404 and no booking is created |

## Background briefing jobs
* `POST /api/visits/{id}/vitals` saves the vitals, queues a briefing job and returns `201 {revision, briefing:{status:"processing"}}` at once.
* `POST /api/visits/{id}/briefing` (retry, nurse or doctor of the visit) queues a job and returns `202 {status:"processing"}`. Repeated clicks do not stack jobs.
* Poll the visit / `/api/ui/bundle`: status goes `briefing_pending` -> `ready_for_doctor` (job done) or `briefing_failed` (job failed, retry offered).
* If inputs change (new vitals revision, profile, access), the doctor opening the visit queues a new briefing version; the old one shows as out of date meanwhile.
* `GET /api/health` includes `jobs: {queued, running, failed, worker}`.
