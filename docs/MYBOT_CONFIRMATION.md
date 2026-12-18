# Confirming the supervisor's bot (mybot)

The app talks to the supervisor's FastAPI bot only when `MYBOT_URL` is set. Everything below was built from the bot's published
repository and tested against a stand-in server that behaves the same way. **Only the supervisor can confirm the real, deployed bot
matches.** This page is the exact list to confirm, and a one-command check to run once the bot is reachable.

## What the app assumes

| Step | Request | Expected response |
|---|---|---|
| Start | `POST {MYBOT_URL}/api/v1/chat/start` with `{"patient_name": null, "language": "en", "voice_mode": false}` | JSON with `conversation_id` (string) and optionally `greeting` |
| Each patient message | `POST {MYBOT_URL}/api/v1/chat/message` with `{"conversation_id", "message", "voice_mode": false}` and header `x-conversation-id` | JSON with `response` (non-empty string); optional `is_emergency` (bool) and `state` |
| Prefix | `/api/v1` by default; change with `MYBOT_API_PREFIX` | |
| Privacy | the patient's name is **not** sent to the bot (`patient_name: null`) | |
| Timeout | 30 s per call; a failure keeps the patient's message and shows a retry | |

## Questions for the supervisor

1. Is the base URL and `/api/v1` prefix above correct for the deployed bot? Is any authentication (API key, header) needed?
2. Is `response` the field that holds the assistant's reply, and are `conversation_id`, `is_emergency` and `state` as named?
3. Does the bot keep its own conversation state per `conversation_id`, or should the app send the history every time?
4. Should the bot receive the patient's name? (Currently no, to keep identity out of an external service.)
5. Who hosts the bot for the demonstration, and will it be reachable from the machine running this app?
6. How does the bot flag an emergency, and should the app escalate to staff when `is_emergency` is true? (Currently it is saved as a red flag on the visit.)

## Check it in one command

1. Put `MYBOT_URL=<the address the supervisor gives you>` in `.env.local` (add `MYBOT_API_PREFIX` if different).
2. Run `npm run check:live`.
3. Section 3 prints PASS/FAIL for start and message, with the exact reason if it fails (cannot connect, wrong path, empty reply).
4. If it passes, run one full conversation through the app and note the result in `docs/evidence/`.

## Draft message to the supervisor

> Hello sir, the app is ready to connect to the bot. Could you confirm: (1) the deployed base URL and whether the endpoints are
> `/api/v1/chat/start` and `/api/v1/chat/message`, (2) whether any API key or header is needed, (3) that the reply field is
> `response` and the emergency field is `is_emergency`, and (4) who will host it for the demonstration. Once I have the URL I
> will run our connection check and send you the result.
