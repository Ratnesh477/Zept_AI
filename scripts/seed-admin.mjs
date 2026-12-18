// Trusted bootstrap: creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD. Staff are then created by that admin.
import { db, q } from '../lib/db.js';
import { createUser } from '../lib/auth.js';
db();
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD'); process.exit(1); }
if (q.get("SELECT 1 x FROM users WHERE role='admin'")) { console.log('An admin already exists.'); process.exit(0); }
createUser({ email, name: 'Administrator', role: 'admin', password }); console.log('Admin created:', email);
