// Red-flag wording and emergency signals, stored per visit so every role can see them.
import { q, now } from './db.js';
const RED = [
  [/chest (pain|tight|pressure|discomfort)/i, 'Chest pain or tightness'],
  [/(can.?t|cannot|unable to) breathe|short(ness)? of breath|breathless/i, 'Breathing difficulty'],
  [/faint(ed|ing)?|passed out|unconscious|collapse/i, 'Fainting or collapse'],
  [/stroke|face droop|slurred speech|sudden weakness|one side/i, 'Possible stroke signs'],
  [/severe bleeding|vomit(ing)? blood|coughing (up )?blood|blood in (stool|urine)/i, 'Bleeding'],
  [/suicid|kill myself|end my life|self.?harm/i, 'Self-harm wording'],
  [/seizure|convuls/i, 'Seizure'],
];
export function detectFlags(text) { return RED.filter(([re]) => re.test(text)).map(([, l]) => l); }
export function addFlags(visitId, labels, source) {
  for (const l of labels) if (!q.get('SELECT 1 x FROM visit_flags WHERE visit_id=? AND flag=?', visitId, l)) q.run('INSERT INTO visit_flags(visit_id,flag,source,created_at) VALUES(?,?,?,?)', visitId, l, source, now());
}
export const flagsOf = (visitId) => q.all('SELECT flag,source,created_at FROM visit_flags WHERE visit_id=? ORDER BY id', visitId);
