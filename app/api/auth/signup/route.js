import { handle, json, body } from '@/lib/http.js';
import { createUser, login } from '@/lib/auth.js';
import { requestStaffAccount } from '@/lib/staff.js';
export const dynamic='force-dynamic';
// Public sign-up: patients get an account and sign in at once. Doctors, nurses and receptionists only create a REQUEST
// (role: doctor|nurse|receptionist) that an administrator must approve; nobody can give themselves a staff role.
export const POST=handle(async(req)=>{ const b=await body(req);
  if(b.role && b.role!=='patient'){ requestStaffAccount(b); return json({ok:true,pending:true},202); }
  createUser({email:b.email,name:b.name,password:b.password,age:b.age,sex:b.sex||null,role:'patient'});
  const t=login(b.email,b.password);
  return json({ok:true},201,{'set-cookie':`zs=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800`}); });
