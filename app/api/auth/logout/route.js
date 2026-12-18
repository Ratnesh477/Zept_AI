import { handle, json } from '@/lib/http.js';
import { logout } from '@/lib/auth.js';
export const dynamic='force-dynamic';
export const POST=handle(async(req)=>{ logout(req); return json({ok:true},200,{'set-cookie':'zs=; Path=/; Max-Age=0'}); });
