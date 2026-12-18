import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export const dynamic = 'force-dynamic';
// The single-page front end lives in ui/index.html and talks to /api/*.
export function GET() {
  const html = readFileSync(join(process.cwd(), 'ui', 'index.html'), 'utf8');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}
