# ZeptAI - intake to consultation (UROP further work)

Real, persistent workflow: **patient conversation -> saved initial summary -> reception check-in -> nurse vitals -> final briefing with previous history -> doctor consultation.**

* Front end: one page, `ui/index.html`, served at `/`. Talks only to `/api/*`. No demo logins or demo controls.
* Back end: Next.js 14 route handlers + SQLite (Node `node:sqlite`), hashed passwords (scrypt), HttpOnly cookie sessions, server-side role checks on every route.
* `docs/SETUP.md` install, run, seed logins, test
* `docs/SCHEMA.md` tables and invariants
* `docs/API.md` API contract (including the role-scoped `/api/ui/*` endpoints the front end uses)
* `docs/TASK_STATUS.md` brief task-by-task status, live vs mock, limitations
* `docs/evidence/` test output and screenshots
* `docs/prototype-reference/` the earlier simulated prototype (reference only)

Start: `npm install && cp .env.example .env && npm run seed && npm run build && npm start` then open http://localhost:3000.
Sample logins are printed by `npm run seed` and listed in `docs/SETUP.md`.
