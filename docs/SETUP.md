# Setup

Requirements: Node 22.5+ (uses built-in `node:sqlite`, no native build), npm.

```bash
npm install
cp .env.example .env          # edit if needed
npm run seed                  # synthetic hospitals, staff and patients (password ZeptAI-2026, or SEED_PASSWORD=...)
npm run build && npm start    # http://localhost:3000   (or `npm run dev`)
npm test                      # builds nothing: run `npm run build` first; starts its own server + temp database
```

Environment variables (server only; secrets never reach the browser)

| Variable | Meaning |
|---|---|
| `DB_PATH` | SQLite file, default `./data/zeptai.db` |
| `ANTHROPIC_API_KEY` | empty = **MOCK** provider; set = **LIVE** provider for bot, summary and briefing |
| `ANTHROPIC_MODEL` | model id for LIVE mode |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | used only by `npm run seed:admin` (production bootstrap) |
| `ZEPT_FAULT_FILE` | **test hook only**: file whose content `bot`, `summary` or `briefing` makes the next call fail once |

Mode is shown on every page (yellow = MOCK, green = LIVE) and returned by `GET /api/health`. Each stored summary and briefing records which provider produced it.

Production bootstrap (no demo data): `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed:admin`, sign in, create hospitals' staff on the Admin page. Hospitals themselves are inserted with SQL or a future admin screen (known limitation).

Health check: `GET /api/health` -> `{ok, db, mode}`.

## Using the supervisor's bot (github.com/diwakardkk/mybot)

Run mybot (needs `OPENAI_API_KEY`; `uvicorn app.main:app --port 8000`), then set in `.env`:

```
MYBOT_URL=http://localhost:8000
# MYBOT_API_PREFIX=/api/v1   (default)
```

`/api/health` then reports `"bot":"mybot"`. Behaviour: each visit gets one mybot session
(`bot_sessions` table), created on the first patient message with no patient name sent. Reply text
comes from mybot `/chat/message`; ZeptAI still stores every turn, enforces idempotent `clientMsgId`
retries (mybot failure -> 502, patient turn kept, retry safe) and extracts slot facts locally for the summary.
Not run live here (no OpenAI key): tested against a stand-in server mimicking mybot's contract
(`tests/mybot.test.mjs`). Known limits: mybot's own session is in its DB, so a retry after a lost
reply may advance mybot one question; `is_emergency` is not yet surfaced in the UI.

## Live AI provider (optional)
Without a key the app runs in **mock** mode (rule-based bot, template summary and briefing; the banner says so).
* Google Gemini: `GEMINI_API_KEY=... npm start` (`GOOGLE_API_KEY` also works). Model: `GEMINI_MODEL` (default `gemini-2.5-flash`). Get a key at aistudio.google.com/apikey.
* Anthropic: `ANTHROPIC_API_KEY=... npm start` (`ANTHROPIC_MODEL` optional).
* If both are set, Anthropic is used unless `LLM_PROVIDER=gemini`.
* `/api/health` shows `mode` and `provider`. Keep keys in the environment or `.env.local`, never in git.
* Tested only against stand-in servers (`tests/gemini.test.mjs`); a real key needs one manual run of the full journey.

## Sample logins (created by `npm run seed`; password `ZeptAI-2026` unless `SEED_PASSWORD` is set)

| Role | Email |
|---|---|
| Admin | admin@zeptai.test |
| Sunrise Multispeciality (Bengaluru) | reception@sunrise.test, nurse1@sunrise.test, nurse2@sunrise.test, doctor1@sunrise.test (Dr. Anjali Rao), doctor2@sunrise.test (Dr. Vikram Shah), doctor3@sunrise.test (Dr. Rahul Menon) |
| Greenview Heart & Care (Hyderabad) | reception@greenview.test, nurse@greenview.test, doctor@greenview.test (Dr. Sanjay Iyer), doctor2@greenview.test (Dr. Pooja Bhat) |
| CityCare Clinic (Bengaluru) | reception@citycare.test, nurse@citycare.test, doctor@citycare.test (Dr. Neha Kapoor), doctor2@citycare.test (Dr. Farah Khan) |
| Patients | priya.nair@example.test, priya.nair2@example.test (same name, different person), ramesh@example.test, arjun@example.test |

These are test accounts with a shared password. Change or remove them (and use `npm run seed:admin`) before any real use.

## Accounts and approval
* Patients sign up themselves (name, age, email, password: at least 8 characters with a letter and a digit) and sign in at once.
* Doctors, nurses and receptionists can *request* an account on the sign-up page (choose a hospital). The request is stored as `pending` and cannot sign in until an administrator approves it under People & access. The admin can also add staff directly with a temporary password.
* The administrator sees operations data only: hospitals, staff, visit stages and an activity log. No patient names, reports or clinical content.

## Voice: speech-to-text and the chat model are separate
Two independent settings (put them in `.env.local`, never in git):

| Job | Variable | Notes |
|---|---|---|
| Speech to text (Whisper on Groq) | `STT_API_KEY` | free key from console.groq.com. Optional `STT_MODEL`, `STT_CLEANUP=0` to skip the filler-word tidy-up |
| Chat replies, summary, briefing | one of `GROQ_LLM_API_KEY` (Llama), `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | `LLM_PROVIDER=groq|gemini|anthropic` picks one if several are set |

With no `STT_API_KEY` the app uses the browser's own speech recognition (Chrome/Edge/Safari). `GET /api/health` shows `speech` (`groq` or `browser`) and `provider`.

**Hands-free conversation.** In a voice conversation one tap starts it. The microphone stays open, the end of each answer is detected from silence (about 1.3 s), the recording is sent to `/api/speech/transcribe`, the text is sent to the bot, the reply is read aloud, and listening resumes. Pause (or End) stops listening and releases the microphone; three silent rounds pause it automatically. Audio is never stored. The tidy-up step is checked: if it drops a number or rewrites the length too much, the raw words are used.

Not verified with a real Groq key or a real microphone: the browser test uses a fake microphone and a stand-in speech server.

## Prove the real services work (run this on your machine)

```
npm run check:live
```
It reads `.env.local`, makes one real call to your AI model, a real intake turn, your speech key, and the supervisor's bot (if `MYBOT_URL` is set), and prints PASS/FAIL with the reason (rejected key, retired model, bot unreachable). It never prints a key. See `docs/MYBOT_CONFIRMATION.md` for what to confirm with the supervisor.

## Background job worker
Final briefings are generated by a background job. The worker starts with the server (`instrumentation.js`) and re-queues interrupted jobs after a restart. `JOB_POLL_MS` (default 400) sets how often it looks for work.
