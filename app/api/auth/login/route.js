import { handle, json, body } from '@/lib/http.js';
import { login } from '@/lib/auth.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req)=>{ const b=await body(req); const t=login(b.email,b.password);
  return json({ok:true},200,{'set-cookie':`zs=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800`}); });
