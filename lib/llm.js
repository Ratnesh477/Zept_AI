import { detectFlags } from './flags.js';
import { faultOnce } from './fault.js';
// Provider layer. LIVE = Anthropic API called server-side (key never reaches the browser).
// MOCK = deterministic rule-based fallback; every record stores which provider made it, and the UI shows the mode.
export const botMode = () => (process.env.MYBOT_URL ? 'mybot' : 'internal');
const gKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
// Provider choice: LLM_PROVIDER=anthropic|gemini|groq, otherwise whichever key is set (Anthropic, Gemini, Groq in that order).
// Speech-to-text uses its own key and provider (lib/speech.js), never this one.
const grKey = () => process.env.GROQ_LLM_API_KEY || '';
export const llmProvider = () => { const w = process.env.LLM_PROVIDER; if (w === 'gemini' && gKey()) return 'gemini'; if (w === 'groq' && grKey()) return 'groq'; if (w === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic'; return process.env.ANTHROPIC_API_KEY ? 'anthropic' : gKey() ? 'gemini' : grKey() ? 'groq' : null; };
export const llmMode = () => (llmProvider() ? 'live' : 'mock');

export const SLOTS = ['complaint', 'duration', 'symptoms', 'history', 'medications', 'allergies'];
const QUESTIONS = {
  complaint: 'What is the main problem that brought you in today?',
  duration: 'How long has this been going on?',
  symptoms: 'Are you having any other symptoms, such as fever, pain, nausea or breathlessness?',
  history: 'Do you have any past medical conditions or earlier surgeries I should note? Say "none" if not.',
  medications: 'Are you taking any medicines right now? Say "none" if not.',
  allergies: 'Do you have any allergies to medicines or foods? Say "none" if not.',
};
const SYMPTOMS = ['fever', 'cough', 'headache', 'chest pain', 'nausea', 'vomiting', 'dizziness', 'fatigue', 'shortness of breath', 'breathless', 'sore throat', 'rash', 'abdominal pain', 'stomach pain', 'back pain', 'joint pain', 'diarrhoea', 'diarrhea', 'cold', 'swelling', 'palpitations'];
const CONDITIONS = /(diabet\w*|hypertension|high blood pressure|asthma|thyroid\w*|heart (?:disease|attack|problem)|cancer|kidney \w+|epilepsy|migraine|surgery|operation)/gi;
const NEG = /^(no|none|nope|nothing|nil|not really|no,? none|no known\b.*|none that i know of|n\/a)\b[.!\s]*$/i;
const CORR = /\b(actually|correction|i meant|sorry,? (?:it'?s|it is|i meant)|let me correct|to correct that|wrong,)\b/i;

export function emptyFacts() { return {}; }

// Rule-based fact extraction; `asked` = slot the assistant asked last. Returns {slot:{status,value}} updates.
export function mockExtract(text, asked) {
  const t = text.trim(); const out = {};
  const lc = t.toLowerCase();
  const sy = SYMPTOMS.filter((s) => lc.includes(s));
  if (sy.length) out.symptoms = { status: 'answered', value: [...new Set(sy.map((s) => (s === 'diarrhea' ? 'diarrhoea' : s === 'breathless' ? 'shortness of breath' : s === 'stomach pain' ? 'abdominal pain' : s)))] };
  const d = /(\d+|a|an|one|two|three|four|five|six|seven|few|several)\s*(hours?|days?|weeks?|months?|years?)/i.exec(t) || /\bsince\s+([a-z0-9 ]{3,30})/i.exec(t);
  if (d) out.duration = { status: 'answered', value: d[0].trim() };
  const al = /(?:allergic to|allergy to|allergies? (?:to|are|is))\s+([^.;,]+(?:,\s*[^.;]+)?)/i.exec(t);
  if (al) out.allergies = { status: 'answered', value: al[1].trim() };
  else if (/\b(no (?:known )?(?:drug |medicine |food )?allerg\w*|not allergic)/i.test(t)) out.allergies = { status: 'denied', value: 'none reported' };
  const md = /(?:i(?:'m| am)? (?:taking|on)|i take|taking|prescribed|my (?:medicines?|medications?) (?:are|is))\s+([^.;]+)/i.exec(t);
  if (md && !/allerg/i.test(md[1])) out.medications = { status: 'answered', value: md[1].trim() };
  else if (/\b(no (?:regular )?(?:medicines?|medications?|tablets)|not taking any)/i.test(t)) out.medications = { status: 'denied', value: 'none reported' };
  const cs = [...new Set((t.match(CONDITIONS) || []).map((x) => x.toLowerCase()))];
  if (cs.length) out.history = { status: 'answered', value: cs.join(', ') };
  else if (/\bno (?:past |medical )?(?:history|conditions|illness)/i.test(t)) out.history = { status: 'denied', value: 'none reported' };
  // Direct answer to the question just asked (only when nothing else was understood, so a volunteered
  // fact or a correction is never also stored as the answer to an unrelated question)
  if (asked && !out[asked]) {
    if (NEG.test(t) && asked !== 'complaint' && asked !== 'duration') out[asked] = { status: 'denied', value: 'none reported' };
    else if (!NEG.test(t) && t.length > 1 && (asked === 'complaint' || Object.keys(out).length === 0)) out[asked] = { status: 'answered', value: t.slice(0, 300) };
  }
  return out;
}

export function mergeFacts(facts, updates, seq, correction) {
  const f = JSON.parse(JSON.stringify(facts));
  for (const [slot, u] of Object.entries(updates)) {
    if (!SLOTS.includes(slot)) continue;
    const cur = f[slot];
    if (!cur || correction || (cur.status === 'denied' && u.status === 'answered')) f[slot] = { status: u.status, value: u.value, turns: [seq], ...(cur ? { corrected: true } : {}) };
    else if (slot === 'symptoms' && u.status === 'answered') {
      const a = Array.isArray(cur.value) ? cur.value : [cur.value]; const b = Array.isArray(u.value) ? u.value : [u.value];
      f[slot] = { ...cur, value: [...new Set([...a, ...b])], turns: [...cur.turns, seq] };
    } // otherwise keep the earlier answer: a later chatty mention never overwrites it silently
  }
  return f;
}
export const nextSlot = (facts) => SLOTS.find((s) => !facts[s]);
export const progress = (facts) => ({ answered: SLOTS.filter((s) => facts[s]).length, total: SLOTS.length });

async function anthropic(system, messages, max) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5', max_tokens: max, system, messages }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error('LLM provider error ' + r.status);
  const j = await r.json();
  return (j.content || []).map((c) => c.text || '').join('');
}
async function gemini(system, messages, max) {
  const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey() },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: Math.max(max, 2048), temperature: 0.2, responseMimeType: 'application/json' } }),
    signal: AbortSignal.timeout(40000),
  });
  if (!r.ok) throw new Error('LLM provider error ' + r.status);
  const j = await r.json();
  return (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
}
// Groq (OpenAI-compatible) running a Llama model. This key is separate from the speech-to-text key.
async function groq(system, messages, max) {
  const base = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
  const model = process.env.GROQ_LLM_MODEL || 'openai/gpt-oss-120b';
  const msgs = [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))];
  const call = (json) => fetch(`${base}/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + grKey() },
    body: JSON.stringify({ model, temperature: 0.2, max_tokens: Math.max(max, 1500), ...(json ? { response_format: { type: 'json_object' } } : {}), ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}), messages: msgs }),
    signal: AbortSignal.timeout(40000),
  });
  let r = await call(true);
  if (r.status === 400) r = await call(false); // some models reject JSON mode; the prompt already demands JSON and parseJSON copes
  if (!r.ok) { const t = await r.text().catch(() => ''); console.error('[groq]', r.status, model, t.slice(0, 300)); throw new Error('LLM provider error ' + r.status); }
  const j = await r.json();
  return j.choices?.[0]?.message?.content || '';
}
// One entry point for every live call (chat turn, summary, briefing). All callers expect a JSON reply.
export const complete = (system, messages, max = 900) => { const p = llmProvider(); return p === 'gemini' ? gemini(system, messages, max) : p === 'groq' ? groq(system, messages, max) : anthropic(system, messages, max); };
const parseJSON = (s) => { const m = /\{[\s\S]*\}/.exec(s); if (!m) throw new Error('No JSON in model output'); return JSON.parse(m[0]); };

// One bot turn. Returns { reply, updates, correction, provider }. Throws on provider failure (caller keeps patient turn).
// Supervisor's bot (github.com/diwakardkk/mybot, FastAPI). Used only when MYBOT_URL is set.
async function mybotCall(path, body, convId) {
  const base = process.env.MYBOT_URL.replace(/\/$/, '');
  const r = await fetch(base + (process.env.MYBOT_API_PREFIX || '/api/v1') + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(convId ? { 'x-conversation-id': convId } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error('mybot error ' + r.status);
  return r.json();
}
export async function mybotStart(patientName) {
  const j = await mybotCall('/chat/start', { patient_name: patientName || null, language: 'en', voice_mode: false });
  return { botConversationId: j.conversation_id, greeting: j.greeting };
}
export async function mybotReply(botConversationId, text) {
  const j = await mybotCall('/chat/message', { conversation_id: botConversationId, message: text, voice_mode: false }, botConversationId);
  if (typeof j.response !== 'string' || !j.response.trim()) throw new Error('Empty mybot reply');
  return { reply: j.response.trim(), isEmergency: !!j.is_emergency, botState: j.state };
}

export async function botTurn({ hospitalName, turns, facts, text, askedSlot, seq, botReply }) {
  faultOnce('bot');
  const correction = CORR.test(text);
  if (botReply) {
    // Reply text comes from the supervisor's bot; facts for our summary are still extracted here.
    const updates = mockExtract(text, askedSlot);
    return { reply: botReply.reply, updates, correction, provider: 'mybot', emergency: botReply.isEmergency };
  }
  if (llmMode() === 'live') {
    const system = `You are a hospital intake assistant${hospitalName ? ' for ' + hospitalName : ''}. Collect: ${SLOTS.join(', ')}. Ask ONE short question at a time, never repeat a question already answered, accept facts the patient volunteers early, and apply corrections. Do not give medical advice or diagnoses. Reply ONLY JSON: {"reply":string,"updates":{"<slot>":{"status":"answered"|"denied","value":string|string[]}},"correction":boolean}. Known facts: ${JSON.stringify(facts)}.`;
    const msgs = turns.map((t) => ({ role: t.role === 'patient' ? 'user' : 'assistant', content: t.text })).concat([{ role: 'user', content: text }]);
    const j = parseJSON(await complete(system, msgs));
    const updates = {}; for (const [k, v] of Object.entries(j.updates || {})) if (SLOTS.includes(k) && ['answered', 'denied'].includes(v?.status)) updates[k] = { status: v.status, value: v.value };
    if (typeof j.reply !== 'string' || !j.reply.trim()) throw new Error('Empty model reply');
    return { reply: j.reply.trim(), updates, correction: !!j.correction || correction, provider: 'live' };
  }
  const updates = mockExtract(text, askedSlot);
  const f2 = mergeFacts(facts, updates, seq, correction);
  const ns = nextSlot(f2);
  const got = Object.keys(updates);
  const urgent = detectFlags(text).length ? 'If this feels like an emergency, please call your local emergency number now. ' : '';
  const ack = urgent + (correction && got.length ? 'Thanks, I have updated that. ' : got.length ? 'Thanks, noted. ' : '');
  const reply = ns ? ack + QUESTIONS[ns] : ack + 'That covers everything I need. You can add anything else, or press "Finish intake" to send your summary.';
  return { reply, updates, correction, provider: 'mock' };
}
export const firstQuestion = (hospitalName) => `Hello, I'm ZeptAI${hospitalName ? `, the intake assistant for ${hospitalName}` : ', your care assistant'}. ${QUESTIONS.complaint}`;
export const askedSlotFromReply = (facts) => nextSlot(facts);

const UNITS = { heightCm: 'cm', weightKg: 'kg', systolic: 'mmHg', diastolic: 'mmHg', glucoseMgDl: 'mg/dL', tempC: '°C', pulse: 'bpm', spo2: '%' };
export const VITAL_UNITS = UNITS;

export async function extractSummary({ facts, turns }) {
  faultOnce('summary');
  if (llmMode() === 'live') {
    const system = 'Extract a structured intake summary from this transcript. Distinguish explicitly denied from not asked/unknown. Reply ONLY JSON: {"items":{"complaint|duration|symptoms|history|medications|allergies":{"status":"answered"|"denied"|"not_asked","value":string|string[]|null,"sourceTurns":number[]}}}. Use turn numbers (seq) from the transcript.';
    const j = parseJSON(await complete(system, [{ role: 'user', content: turns.map((t) => `[${t.seq}] ${t.role}: ${t.text}`).join('\n') }], 1200));
    const items = {}; for (const s of SLOTS) { const v = j.items?.[s]; items[s] = v && ['answered', 'denied', 'not_asked'].includes(v.status) ? { status: v.status, value: v.value ?? null, sourceTurns: (v.sourceTurns || []).filter((n) => turns.some((t) => t.seq === n)) } : { status: 'not_asked', value: null, sourceTurns: [] }; }
    return { items, provider: 'live' };
  }
  const items = {}; for (const s of SLOTS) { const f = facts[s]; items[s] = f ? { status: f.status, value: f.value, sourceTurns: f.turns || [], ...(f.corrected ? { corrected: true } : {}) } : { status: 'not_asked', value: null, sourceTurns: [] }; }
  return { items, provider: 'mock' };
}
