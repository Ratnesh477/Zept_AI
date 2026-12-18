// Synthetic demo data (no real patients). Usage: npm run seed   (DB_PATH selects the file)
import { db, q } from '../lib/db.js';
import { createUser } from '../lib/auth.js';
db();
if (q.get('SELECT COUNT(*) n FROM users').n > 0) { console.log('Database already has users; nothing seeded.'); process.exit(0); }
const H = (name, city, phone, hours, area, tags) => { const id = Number(q.run('INSERT INTO hospitals(name,city) VALUES(?,?)', name, city).lastInsertRowid); q.run('INSERT INTO hospital_info(hospital_id,phone,hours,address,tags) VALUES(?,?,?,?,?)', id, phone, hours, area, JSON.stringify(tags)); return id; };
const h1 = H('Sunrise Multispeciality Hospital', 'Bengaluru', '+91 80 4000 1100', '8:00 am - 8:00 pm', 'Indiranagar', ['General medicine', 'Cardiology', 'Pulmonology', 'Radiology']);
const h2 = H('Greenview Heart & Care Centre', 'Hyderabad', '+91 40 4200 3300', '8:00 am - 7:00 pm', 'Banjara Hills', ['Cardiology', 'Paediatrics', 'Heart clinic']);
const h3 = H('CityCare Clinic', 'Bengaluru', '+91 80 4100 2200', '9:00 am - 6:00 pm', 'Koramangala', ['Endocrinology', 'Dermatology', 'Diabetes care']);
// First-run password for the synthetic accounts below. Override with SEED_PASSWORD. Change it for any shared deployment.
const pw = process.env.SEED_PASSWORD || 'ZeptAI-2026';
const SP = (id, spec) => q.run('INSERT INTO user_info(user_id,specialty) VALUES(?,?)', id, spec);
const U = (email, name, role, hospitalId, extra = {}) => createUser({ email, name, role, hospitalId, password: pw, ...extra });
U('admin@zeptai.test', 'Aditi Verma', 'admin', null);
U('reception@sunrise.test', 'Ramesh Kulkarni', 'receptionist', h1);
U('nurse1@sunrise.test', 'Nurse Meera Das', 'nurse', h1);
U('nurse2@sunrise.test', 'Nurse Joseph Paul', 'nurse', h1);
SP(U('doctor1@sunrise.test', 'Dr. Anjali Rao', 'doctor', h1), 'General Physician');
SP(U('doctor2@sunrise.test', 'Dr. Vikram Shah', 'doctor', h1), 'Cardiologist');
SP(U('doctor3@sunrise.test', 'Dr. Rahul Menon', 'doctor', h1), 'Pulmonologist');
U('reception@greenview.test', 'Karthik Reddy', 'receptionist', h2);
U('nurse@greenview.test', 'Nurse Latha Iyer', 'nurse', h2);
SP(U('doctor@greenview.test', 'Dr. Sanjay Iyer', 'doctor', h2), 'Cardiologist');
SP(U('doctor2@greenview.test', 'Dr. Pooja Bhat', 'doctor', h2), 'Paediatrician');
U('reception@citycare.test', 'Anita Desai', 'receptionist', h3);
U('nurse@citycare.test', 'Nurse Sunil Joseph', 'nurse', h3);
SP(U('doctor@citycare.test', 'Dr. Neha Kapoor', 'doctor', h3), 'Endocrinologist');
SP(U('doctor2@citycare.test', 'Dr. Farah Khan', 'doctor', h3), 'Dermatologist');
U('priya.nair@example.test', 'Priya Nair', 'patient', null, { age: 34, sex: 'Female' });
U('priya.nair2@example.test', 'Priya Nair', 'patient', null, { age: 52, sex: 'Female' }); // same name, different person
U('ramesh@example.test', 'Ramesh Kumar', 'patient', null, { age: 55, sex: 'Male' });
U('arjun@example.test', 'Arjun Mehta', 'patient', null, { age: 52, sex: 'Male' });
console.log('Seeded 3 hospitals, 14 staff, 4 patients (no clinical records). Password for all: ' + pw);
