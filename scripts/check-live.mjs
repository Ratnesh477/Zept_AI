// Live check: run this on YOUR machine with your real keys to prove the real services work.
//   npm run check:live
// It reads .env.local, calls each configured service once, and prints a plain pass/fail with the reason.
// It never prints a key. Nothing is written to the database.
import fs from 'node:fs';
if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
const { llmProvider, llmMode, complete, botTurn, botMode, mybotStart, mybotReply } = await import('../lib/llm.js');
let bad = 0;
const ok = (m) => console.log('  PASS  ' + m), no = (m, hint) => { bad++; console.log('  FAIL  ' + m + (hint ? '\n        -> ' + hint : '')); };
const hint = (e) => { const m = /error (\d{3})/.exec(e.message || ''), c = m ? +m[1] : 0; return c === 401 || c === 403 ? 'the provider rejected the key: re-copy it into .env.local (no spaces or quotes)' : c === 429 ? 'rate limit: wait a minute and run again' : c === 400 || c === 404 ? 'the provider rejected the request: check the model name (GROQ_LLM_MODEL / STT_MODEL)' : /timeout|abort/i.test(e.message + e.name) ? 'timed out: check your internet connection' : e.message; };
const timed = async (f) => { const t = Date.now(); const r = await f(); return [r, Date.now() - t]; };

console.log('\n1. Reply and summary model  (mode: ' + llmMode() + ', provider: ' + (llmProvider() || 'none') + ')');
if (!llmProvider()) no('no AI key found', 'set GROQ_LLM_API_KEY (and LLM_PROVIDER=groq), or GEMINI_API_KEY, or ANTHROPIC_API_KEY in .env.local');
else {
  try { const [raw, ms] = await timed(() => complete('Reply ONLY with JSON: {"ok":true,"word":"hello"}', [{ role: 'user', content: 'say hello' }], 200)); /\{[\s\S]*\}/.test(raw) ? ok(`model answers in JSON (${ms} ms)`) : no('model replied but not in JSON: ' + String(raw).slice(0, 80)); }
  catch (e) { no('model call failed (' + e.message + ')', hint(e)); }
  try { const [r, ms] = await timed(() => botTurn({ hospitalName: 'Test Hospital', turns: [], facts: {}, text: 'I have a rash on my hand for three days and I am allergic to penicillin', askedSlot: 'complaint', seq: 1 })); r.reply && typeof r.reply === 'string' ? ok(`real intake turn works (${ms} ms): "${r.reply.slice(0, 70)}"`) : no('intake turn returned no reply'); const u = Object.keys(r.updates || {}); u.length ? ok('facts extracted: ' + u.join(', ')) : no('no facts extracted from a message that contains several', 'the model may be ignoring the JSON instructions; try a larger model'); }
  catch (e) { no('intake turn failed (' + e.message + ')', hint(e)); }
}

console.log('\n2. Speech-to-text  (' + (process.env.STT_API_KEY ? 'Groq Whisper' : 'not configured: the browser\'s own speech is used') + ')');
if (process.env.STT_API_KEY) {
  const base = (process.env.STT_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''), model = process.env.STT_MODEL || 'whisper-large-v3-turbo';
  try { const r = await fetch(base + '/models', { headers: { authorization: 'Bearer ' + process.env.STT_API_KEY }, signal: AbortSignal.timeout(15000) }); if (!r.ok) no('key check failed (HTTP ' + r.status + ')', r.status === 401 ? 'the STT key was rejected: re-copy STT_API_KEY' : 'unexpected response'); else { ok('STT key accepted'); const ids = ((await r.json()).data || []).map((m) => m.id); ids.includes(model) ? ok('model available: ' + model) : no('model "' + model + '" is not in your account\'s list', 'set STT_MODEL to one of: ' + ids.filter((x) => /whisper/.test(x)).join(', ')); } }
  catch (e) { no('could not reach the speech service', hint(e)); }
}

console.log('\n3. Supervisor\'s bot  (' + (botMode() === 'mybot' ? process.env.MYBOT_URL : 'not configured: the built-in assistant is used') + ')');
if (botMode() === 'mybot') {
  try {
    const st = await mybotStart(null); st.botConversationId ? ok('POST ' + (process.env.MYBOT_API_PREFIX || '/api/v1') + '/chat/start returns a conversation_id') : no('start returned no conversation_id', 'ask the supervisor for the exact response shape');
    if (st.greeting) ok('greeting present: "' + String(st.greeting).slice(0, 60) + '"');
    const m = await mybotReply(st.botConversationId, 'I have had a fever for two days'); m.reply ? ok('POST /chat/message returns "response": "' + m.reply.slice(0, 60) + '"') : no('message returned an empty response');
    console.log('        (is_emergency: ' + m.isEmergency + ', state: ' + JSON.stringify(m.botState) + ')');
  } catch (e) { no('bot call failed (' + e.message + ')', /ECONNREFUSED|fetch failed/.test(e.message + (e.cause?.code || '')) ? 'cannot connect: is the bot running at MYBOT_URL?' : 'confirm the endpoint paths and prefix with the supervisor (docs/MYBOT_CONFIRMATION.md)'); }
}
console.log(bad ? `\n${bad} check(s) failed. Fix the lines marked FAIL and run again.\n` : '\nAll configured services work.\n');
process.exit(bad ? 1 : 0);
