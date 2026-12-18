import { handle, json } from '@/lib/http.js';
import { userFromRequest } from '@/lib/auth.js';
import { llmMode } from '@/lib/llm.js';
export const dynamic='force-dynamic';
export const GET=handle(async(req)=>json({user:userFromRequest(req),mode:llmMode()}));
