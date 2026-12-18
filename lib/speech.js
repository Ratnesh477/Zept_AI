// Speech-to-text: its OWN provider and key, separate from the chat/summary model (lib/llm.js).
// STT_PROVIDER=groq (Whisper) with STT_API_KEY. Without a key the browser's own recognition is used by the front end.
import { faultOnce } from './fault.js';
import { HttpError } from './auth.js';
const key = () => process.env.STT_API_KEY || '';
export const sttProvider = () => (key() ? 'groq' : null);
const base = () => process.env.STT_BASE_URL || 'https://api.groq.com/openai/v1';
export const MAX_AUDIO = 5 * 1024 * 1024;
const HINT = 'A patient describing symptoms, medicines and allergies to a hospital assistant. Terms: paracetamol, ibuprofen, metformin, insulin, hypertension, diabetes, asthma, migraine, nausea, breathlessness.';

// Whisper sometimes invents a polite phrase for near-silence; ignore those.
const PHANTOM = /^(thank you[.! ]*|thanks for watching[.! ]*|you[.! ]*|bye[.! ]*|\.+|)$/i;

async function whisper(file, name, type) {
  const fd = new FormData();
  fd.append('file', new Blob([file], { type }), name);
  fd.append('model', process.env.STT_MODEL || 'whisper-large-v3-turbo');
  fd.append('language', process.env.STT_LANGUAGE || 'en');
  fd.append('response_format', 'json'); fd.append('temperature', '0'); fd.append('prompt', HINT);
  const r = await fetch(base() + '/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + key() }, body: fd, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('Speech provider error ' + r.status);
  return ((await r.json()).text || '').trim();
}
// Wispr-style tidy-up: remove fillers and false starts, fix punctuation. It must never add, drop or change a medical fact.
async function tidy(raw) {
  if (process.env.STT_CLEANUP === '0' || raw.length < 12) return raw;
  try {
    const r = await fetch(base() + '/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key() },
      body: JSON.stringify({ model: process.env.STT_CLEANUP_MODEL || 'openai/gpt-oss-20b', temperature: 0, max_tokens: 800, ...(/gpt-oss/.test(process.env.STT_CLEANUP_MODEL || 'openai/gpt-oss-20b') ? { reasoning_effort: 'low' } : {}), messages: [
        { role: 'system', content: 'You clean up dictated speech. Remove filler words (um, uh, like, you know), repeated words and false starts, and fix punctuation and capitalisation. Keep the speaker\'s meaning and every fact, number, drug name, duration and negation exactly as said. Do not add anything, do not answer, do not explain. If the speaker corrects themselves, keep only the corrected version. Reply with the cleaned text only.' },
        { role: 'user', content: raw }] }),
      signal: AbortSignal.timeout(8000) });
    if (!r.ok) return raw;
    const t = ((await r.json()).choices?.[0]?.message?.content || '').trim().replace(/^["']|["']$/g, '');
    // reject a rewrite that drifted: far longer, empty, or dropped every digit that was said
    if (!t || t.length > raw.length * 1.3 + 20 || (/\d/.test(raw) && ![...raw.matchAll(/\d+/g)].every((m) => t.includes(m[0])))) return raw;
    return t;
  } catch { return raw; }
}
export async function transcribe(buf, name, type) {
  if (!sttProvider()) throw new HttpError(503, 'Speech service is not configured', { code: 'stt_off' });
  if (!buf.length) throw new HttpError(422, 'No audio received');
  if (buf.length > MAX_AUDIO) throw new HttpError(413, 'Recording is too long. Say a little at a time.');
  let raw; try { faultOnce('stt'); raw = await whisper(buf, name, type); } catch (e) { throw new HttpError(502, 'We could not transcribe that. Try again or type.', { retry: true }); }
  if (PHANTOM.test(raw)) return { text: '', raw, cleaned: false };
  const text = await tidy(raw);
  return { text, raw, cleaned: text !== raw };
}
