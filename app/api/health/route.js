import { json } from '@/lib/http.js';
import { q } from '@/lib/db.js';
import { sttProvider } from '@/lib/speech.js';
import { queueStats } from '@/lib/jobs.js';
import { llmMode, llmProvider, botMode } from '@/lib/llm.js';
export const dynamic='force-dynamic';
export async function GET(){ try{ q.get('SELECT 1 x'); return json({ok:true,db:'up',mode:llmMode(),provider:llmProvider(),bot:botMode(),speech:sttProvider()||'browser',jobs:queueStats(),time:new Date().toISOString()}); }catch(e){ return json({ok:false,db:'down',mode:llmMode()},503);} }
