# Status against the brief (live vs mock is explicit)

| # | Task | Status | Evidence |
|---|---|---|---|
| 1 | One runnable app | Done: Next.js 14 + SQLite, one startup path, health check, mode banner | `npm run build`, `/api/health` |
| 2 | Identity, visits, access | Done: sessions, 5 roles, staff only via admin, patientId/visitId, backend access rules | tests 2,3,8,9 |
| 3 | Real conversational bot | Mock rules work and are tested. Supervisor's bot (mybot) connects through `MYBOT_URL` and is tested against a stand-in server; **the real bot and the live Anthropic path have not been run (no keys here)**. Text only; speech is browser-based only. Urgent wording is flagged for every role with a safety reply | tests 4, 12; mybot.test |
| 4 | Initial summary | Done (mock extractor); idempotent; processing/ready/failed + retry; denied vs not-asked; source turns | test 5 |
| 5 | Reception + nurse | Done: queue, confirm + assign, nurse workspace, validation, drafts, revisions, optimistic concurrency, generation only after save | tests 6,7 |
| 6 | Previous visits | Done: by patientId, authorised, dated, source refs; same-name isolation | tests 7,8,9 |
| 7 | Final briefing | Done: versioned, hash of inputs, stale + regenerate, retry; **mock template unless LIVE**; no risk scores | tests 6,7,9 |
| 8 | Doctor workspace | Done: briefing, vitals, history, searchable transcript, separate notes, start/complete, **review record** (who, when, which briefing version), recently completed cases stay reachable, sources that disappear (revoked) are called out | tests 6,7,11; ui.test |
| 9 | Validation |31 tests: HTTP integration (restart, duplicates, failures, revocation, unauthorised, flags, review record), mybot contract, and a real-browser run of the full journey through every role's screens; saved evidence in `docs/evidence/`; **demo recording not made** | `npm test` |

Feature parity with the prototype: see `docs/FEATURE_PARITY.md`.

Known limitations
* Briefing generation is a **durable background job** (table `jobs`, one in-process worker started with the server). The nurse's submit returns at once; the job survives a restart; one open job per visit. The worker lives in the web process, so a multi-server deployment would move it to its own process.
* An urgent-wording alert is shown to the patient and recorded, but the hospital sees it only after the patient shares the visit; there is no push/phone escalation.
* Drafts: patient intake saves every message; nurse vitals autosave ~1.5 s after the last edit plus a Save draft button; a closed browser keeps the draft.
* Briefing inputs include the patient profile (via the share) and earlier visits' shared reports as references (file names/ids, never contents); authorised doctors can open those files.
* No demo recording was made.
* `npm run check:live` (see docs/SETUP.md) proves the real AI, speech and bot connections on your machine. It passes against stand-ins in the test suite; **run it with your real keys and the supervisor's bot address and record the result.** The supervisor's confirmation list is in docs/MYBOT_CONFIRMATION.md.
* The screens are the supplied front end, wired to the real API. Accessibility was designed in (labels, focus rings, live regions) but not audited with a screen reader.
* Speech works only through the browser's own speech features (no server speech service). Reports can be uploaded and attached but are not read or summarised.
* LIVE provider calls are untested here; prompts are validated (JSON shape, source ids) but need a trial with a real key.
* Hospitals are editable by the admin (UI + API); sessions are cookie-based without CSRF tokens (SameSite=Lax); no rate limiting; no email verification (sign-in is password only).
* SQLite single file: fine for a demo, not for multi-server deployment.
* Vitals reference ranges are generic adult values and only flag, never diagnose.

## Added in the front-end/back-end integration
* The supplied front end (`ZeptAI_Clinical_Dashboards`) is now the real UI. Its simulated data, demo logins, demo popover, fake delays and simulated AI were removed; every screen reads the server's role-scoped bundle and writes through the API.
* Roles are enforced on the server (not by hiding buttons): reception never receives summaries, transcripts or reports; nurses get the initial summary and vitals only; doctors get nothing before check-in; admin gets no patient names or clinical content. `tests/ui.test.mjs` asserts each of these from the real responses.
* Test suite: 31 tests (API journey, features, bot stand-ins, and a real-browser journey with restart and access matrix). All pass.
* The prototype's numeric risk score was removed: the doctor queue is ordered by recorded flags, as the brief requires.
* Not done / not run live: the real mybot and real Gemini/Anthropic keys were never called (stand-in servers only); no demo recording was made;  speech needs a browser that supports the Web Speech API (typing is the fallback); no push escalation for urgent wording.

## Voice and booking update
* Appointment booking now starts with a step *before* choosing a time: talk to ZeptAI (type or speak), pick an earlier finished conversation, or skip. The summary is shared with the chosen doctor with the request and reaches reception ahead of arrival.
* Voice conversation is continuous after one tap (voice-activity detection, auto-send, replies read aloud, auto-resume, Pause). Speech-to-text has its own provider/key (Groq Whisper), separate from the chat/summary model (Groq Llama, Gemini or Anthropic).
* Tests: 40 (adds speech provider stand-in tests, a fake-microphone browser test of the continuous loop, and the booking flow). Real Groq calls and a real microphone were not tested.
