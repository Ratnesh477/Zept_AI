import { handle, json } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
import { bundleFor } from '@/lib/ui.js';
export const dynamic='force-dynamic';
// Everything the signed-in role may see, in one response. Built on the server from the access rules; nothing is filtered in the browser.
export const GET=handle(async(req)=>json(await bundleFor(requireUser(req)),200,{'cache-control':'private, no-store'}));
