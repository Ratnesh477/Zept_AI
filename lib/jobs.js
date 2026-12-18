import { q, now } from './db.js';
// A small durable job queue for final-briefing generation.
//  - enqueue() writes a row and returns at once; the HTTP request never waits for the AI.
//  - one in-process worker claims queued jobs (atomic UPDATE), runs them, and records done/failed.
//  - jobs left 'running' by a crash or restart are put back in the queue when the worker starts.
//  - at most one open job per visit: repeated clicks/submits do not stack duplicates.
const g = globalThis;
const POLL_MS = Number(process.env.JOB_POLL_MS || 400);

export function enqueue(kind, visitId, { retry = false } = {}) {
  const open = q.get("SELECT id FROM jobs WHERE kind=? AND visit_id=? AND status IN('queued','running') ORDER BY id DESC", kind, visitId);
  if (open) { if (retry) q.run('UPDATE jobs SET retry=1 WHERE id=? AND status=?', open.id, 'queued'); startWorker(); return open.id; }
  const id = Number(q.run("INSERT INTO jobs(kind,visit_id,status,retry,created_at) VALUES(?,?, 'queued',?,?)", kind, visitId, retry ? 1 : 0, now()).lastInsertRowid);
  startWorker(); return id;
}
export function hasOpenJob(kind, visitId) { return !!q.get("SELECT 1 x FROM jobs WHERE kind=? AND visit_id=? AND status IN('queued','running')", kind, visitId); }
export function queueStats() { const r = q.get("SELECT SUM(status='queued') queued, SUM(status='running') running, SUM(status='failed') failed FROM jobs"); return { queued: r?.queued || 0, running: r?.running || 0, failed: r?.failed || 0, worker: !!g.__zeptWorker }; }

async function runOne() {
  const job = q.get("SELECT * FROM jobs WHERE status='queued' ORDER BY id LIMIT 1");
  if (!job) return false;
  // claim: only one worker/tick can flip it
  const c = q.run("UPDATE jobs SET status='running', attempts=attempts+1, started_at=? WHERE id=? AND status='queued'", now(), job.id);
  if (!c.changes) return true;
  try {
    const visit = q.get('SELECT * FROM visits WHERE id=?', job.visit_id);
    if (!visit) throw new Error('visit missing');
    const { ensureBriefing } = await import('./briefing.js');
    const b = await ensureBriefing(visit, { retry: !!job.retry });
    const failed = b && b.status === 'failed';
    q.run('UPDATE jobs SET status=?, error=?, finished_at=? WHERE id=?', failed ? 'failed' : 'done', failed ? (b.error || 'failed') : null, now(), job.id);
  } catch (e) {
    console.error('[jobs] job', job.id, 'failed:', e && e.message);
    q.run("UPDATE jobs SET status='failed', error=?, finished_at=? WHERE id=?", String(e && e.message || e).slice(0, 300), now(), job.id);
    q.run("UPDATE visits SET status='briefing_failed' WHERE id=? AND status='briefing_pending'", job.visit_id);
  }
  return true;
}
export function startWorker() {
  if (g.__zeptWorker) return;
  q.run("UPDATE jobs SET status='queued' WHERE status='running'"); // recover jobs interrupted by a crash or restart
  let busy = false;
  g.__zeptWorker = setInterval(async () => { if (busy) return; busy = true; try { while (await runOne()); } catch (e) { console.error('[jobs] tick', e && e.message); } finally { busy = false; } }, POLL_MS);
  g.__zeptWorker.unref?.();
}
