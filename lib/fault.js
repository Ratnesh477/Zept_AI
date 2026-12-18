// Test hook for failure-path tests: if ZEPT_FAULT_FILE points to a file whose content is the given kind, throw once and consume it.
// Never set in normal operation; documented in docs/SETUP.md.
import fs from 'node:fs';
export function faultOnce(kind) {
  const f = process.env.ZEPT_FAULT_FILE;
  if (!f) return;
  try { if (fs.readFileSync(f, 'utf8').trim() === kind) { fs.unlinkSync(f); throw new Error('Injected fault: ' + kind); } }
  catch (e) { if (String(e.message).startsWith('Injected')) throw e; }
}
