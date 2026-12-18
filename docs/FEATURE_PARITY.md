# Feature parity with the HTML prototype

The earlier single-file prototype (`docs/prototype-reference/`) had every screen simulated in the browser. This table shows what the real app now does for each feature, and what was left out on purpose.

| Prototype feature | In this app | Notes |
|---|---|---|
| Sign in / sign up, 5 roles | Yes, real | Hashed passwords, cookie sessions, staff created only by admin |
| Patient: conversation (text) | Yes | Mock rules, supervisor's bot (`MYBOT_URL`) or Anthropic; saved, idempotent, retry-safe |
| Patient: conversation (voice) | Yes, in the browser | Uses the browser's speech recognition and read-aloud where available; falls back to typing. No server speech service |
| Summary and sharing with a clinic | Yes | Choose doctor and which reports to include; revoke any time |
| Reports library | Yes | PDF/PNG/JPEG up to 5 MB, type checked by content; staff can open only reports attached to a visit they are allowed to see; each open is logged. Files are not read or summarised |
| Profile (editable) | Yes | Validated; doctors see it only through an active share; reception and nurses never |
| Appointments | Yes | Request, move, cancel; reception confirms with a doctor (no double booking within 30 minutes) or declines with a note |
| Find care | Yes | Search by hospital, city, doctor, speciality; book or message from the result |
| Messages with the front desk | Yes | Threads, unread markers, close; reception sees only name and message |
| Access and revocation | Yes | Who can see what now, and who opened it (repeat opens within 10 minutes shown once) |
| Prescriptions | Yes | Written during a consultation; allergy warning needs confirmation; patient sees and can print them |
| Reception queue and check-in | Yes, stricter | Confirm identity, assign nurse and doctor |
| Nurse vitals | Yes (new) | Validation, drafts, revisions, edit-conflict protection |
| Doctor briefing | Yes, stricter | Versioned, sources, stale and regenerate, review record |
| Doctor prescriptions list | Yes | Only visits still shared |
| Admin: hospitals | Yes | Add and edit with phone, hours, address, specialities |
| Admin: people and access | Yes | Create staff (with speciality), staff list |
| Admin: all cases | Yes, privacy-preserving | Status and handler only; no names or clinical content |
| Admin: activity log | Yes | Audit tab |
| Admin: "open any workspace" | **Left out on purpose** | It would let an administrator read clinical data, which breaks the access rules |
| Simulated network/AI failure switches | Replaced | A test-only fault file triggers real failures in tests |
| Staff approval queue | **Not built** | Admins create staff directly |
| Notifications | **Not built** | Unread markers exist for messages only |
