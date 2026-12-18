// Runs once when the Next.js server starts. Starts the worker that generates final briefings in the background,
// and re-queues any job that was interrupted by a crash or restart.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startWorker } = await import('./lib/jobs.js');
    startWorker();
  }
}
