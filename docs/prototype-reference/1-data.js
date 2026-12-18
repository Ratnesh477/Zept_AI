'use strict';
/* ===== Data layer: in-memory stand-in for the Firestore collections in the project's data model ===== */
const NOW = Date.now(), H = 36e5, D = 864e5;
let SEQ = 100;
const uid = p => p + (++SEQ).toString(36) + Math.random().toString(36).slice(2, 5);
const HOSPITALS = {
  h1: { id: 'h1', name: 'Sunrise Multispeciality Hospital', city: 'Bengaluru', area: 'Indiranagar', phone: '+91 80 4000 1100', hours: '8:00 am – 8:00 pm', tags: ['General medicine', 'Cardiology', 'Pulmonology', 'Radiology'] },
  h2: { id: 'h2', name: 'CityCare Clinic', city: 'Bengaluru', area: 'Koramangala', phone: '+91 80 4100 2200', hours: '9:00 am – 6:00 pm', tags: ['Endocrinology', 'Dermatology', 'Diabetes care'] },
  h3: { id: 'h3', name: 'Greenview Heart & Care Centre', city: 'Hyderabad', area: 'Banjara Hills', phone: '+91 40 4200 3300', hours: '8:00 am – 7:00 pm', tags: ['Cardiology', 'Paediatrics', 'Heart clinic'] }
};
const DOCTORS = {
  d1: { id: 'd1', name: 'Dr. Anjali Rao', spec: 'General Physician', hospitalId: 'h1' },
  d2: { id: 'd2', name: 'Dr. Vikram Shah', spec: 'Cardiologist', hospitalId: 'h1' },
  d4: { id: 'd4', name: 'Dr. Rahul Menon', spec: 'Pulmonologist', hospitalId: 'h1' },
  d3: { id: 'd3', name: 'Dr. Neha Kapoor', spec: 'Endocrinologist', hospitalId: 'h2' },
  d5: { id: 'd5', name: 'Dr. Farah Khan', spec: 'Dermatologist', hospitalId: 'h2' },
  d6: { id: 'd6', name: 'Dr. Sanjay Iyer', spec: 'Cardiologist', hospitalId: 'h3' },
  d7: { id: 'd7', name: 'Dr. Pooja Bhat', spec: 'Paediatrician', hospitalId: 'h3' }
};
const docsOf = hid => Object.values(DOCTORS).filter(d => d.hospitalId === hid);
const ME = { patient: 'ppriya', receptionist: 'Ramesh Kulkarni', doctor: 'd1' };
/* Demo accounts: each person has their own login, role and data scope (production uses Firebase Auth + security rules) */
const DEMO_PASSWORD = 'ZeptAI-2026';
const ACCOUNTS = [
  { id: 'u0', role: 'admin', name: 'Aditi Verma', email: 'admin@zeptai.example.com' },
  { id: 'u1', role: 'patient', name: 'Priya Nair', email: 'priya.nair@example.com', patientId: 'ppriya' },
  { id: 'u2', role: 'patient', name: 'Arjun Mehta', email: 'arjun.m@example.com', patientId: 'parjun' },
  { id: 'u3', role: 'patient', name: 'Meera Iyer', email: 'meera.i@example.com', patientId: 'pmeera' },
  { id: 'u4', role: 'receptionist', name: 'Ramesh Kulkarni', email: 'ramesh@sunrise.example.com', hospitalId: 'h1' },
  { id: 'u5', role: 'receptionist', name: 'Anita Desai', email: 'anita@citycare.example.com', hospitalId: 'h2' },
  { id: 'u6', role: 'doctor', name: 'Dr. Anjali Rao', email: 'anjali.rao@sunrise.example.com', doctorId: 'd1' },
  { id: 'u7', role: 'doctor', name: 'Dr. Vikram Shah', email: 'vikram.shah@sunrise.example.com', doctorId: 'd2' },
  { id: 'u8', role: 'doctor', name: 'Dr. Neha Kapoor', email: 'neha.kapoor@citycare.example.com', doctorId: 'd3' },
  { id: 'u9', role: 'receptionist', name: 'Karthik Reddy', email: 'karthik@greenview.example.com', hospitalId: 'h3' },
  { id: 'u10', role: 'doctor', name: 'Dr. Rahul Menon', email: 'rahul.menon@sunrise.example.com', doctorId: 'd4' },
  { id: 'u11', role: 'doctor', name: 'Dr. Farah Khan', email: 'farah.khan@citycare.example.com', doctorId: 'd5' },
  { id: 'u12', role: 'doctor', name: 'Dr. Sanjay Iyer', email: 'sanjay.iyer@greenview.example.com', doctorId: 'd6' },
  { id: 'u13', role: 'doctor', name: 'Dr. Pooja Bhat', email: 'pooja.bhat@greenview.example.com', doctorId: 'd7' }
];
const CAPS = [
  ['Upload and manage my own reports', [1, 0, 0]], ['Share records and revoke access', [1, 0, 0]], ['Start ZeptAI conversations', [1, 0, 0]],
  ['See cases shared with my hospital', [0, 1, 0]], ['Check in patients and record vitals', [0, 1, 0]], ['Start or retry the AI report', [0, 1, 0]],
  ['Open the AI clinical brief', [0, 0, 1]], ['Add notes and mark a case reviewed', [0, 0, 1]], ['See data a patient has not shared', [0, 0, 0]]
];
const ROLE_IDX = { patient: 0, receptionist: 1, doctor: 2 };

/* Case status pipeline (Week 2 sitemap / queue columns) */
const STATUS = {
  shared:            { label: 'Awaiting check-in', kind: 'info', icon: 'clock' },
  checked_in:        { label: 'Checked in',        kind: 'warn', icon: 'userCheck' },
  vitals_submitted:  { label: 'Vitals submitted',  kind: 'info', icon: 'activity' },
  ai_processing:     { label: 'AI report processing', kind: 'ai', icon: 'spinner' },
  ready_for_doctor:  { label: 'Ready for doctor',  kind: 'good', icon: 'check' },
  reviewed:          { label: 'Reviewed',          kind: 'neu',  icon: 'checks' },
  ai_failed:         { label: 'AI report failed',  kind: 'crit', icon: 'alert' },
  revoked:           { label: 'Access revoked',    kind: 'crit', icon: 'lock' }
};
const PIPE = ['shared', 'checked_in', 'vitals_submitted', 'ai_processing', 'ready_for_doctor', 'reviewed'];

/* Reference ranges used by validation, flags and charts */
const REF = {
  sys:   { label: 'Systolic BP', unit: 'mmHg', lo: 90,  hi: 129, hard: [60, 260] },
  dia:   { label: 'Diastolic BP', unit: 'mmHg', lo: 60, hi: 84,  hard: [30, 160] },
  pulse: { label: 'Pulse', unit: 'bpm', lo: 60, hi: 100, hard: [20, 220] },
  temp:  { label: 'Temperature', unit: '°C', lo: 36.1, hi: 37.5, hard: [33, 43] },
  spo2:  { label: 'SpO₂', unit: '%', lo: 95, hi: 100, hard: [50, 100] },
  sugar: { label: 'Blood sugar', unit: 'mg/dL', lo: 70, hi: 140, hard: [20, 600] },
  weightKg: { label: 'Weight', unit: 'kg', lo: 0, hi: 999, hard: [2, 350] },
  heightCm: { label: 'Height', unit: 'cm', lo: 0, hi: 999, hard: [50, 250] },
  bmi:   { label: 'BMI', unit: 'kg/m²', lo: 18.5, hi: 24.9, hard: [5, 80] }
};

let DB;
const bmiOf = (h, w) => h && w ? +(w / Math.pow(h / 100, 2)).toFixed(1) : null;
const lab = (test, value, unit, lo, hi) => ({ test, value, unit, ref: lo != null && hi != null ? lo + '–' + hi : (hi != null ? '< ' + hi : '> ' + lo), flag: (lo != null && value < lo) ? 'Low' : (hi != null && value > hi) ? 'High' : '' });

function seed() {
  SEQ = 100;
  DB = { patients: {}, reports: {}, conversations: {}, turns: {}, accessGrants: {}, cases: {}, visits: {}, aiReportJobs: {}, aiReports: {}, doctorNotes: {}, audit: [], reads: {}, appointments: {}, meds: {}, prescriptions: {}, inquiries: {} };
  const P = (id, o) => DB.patients[id] = { id, ...o };
  P('ppriya', { name: 'Priya Nair', age: 34, sex: 'Female', phone: '+91 98450 11223', email: 'priya.nair@example.com', blood: 'B+', heightCm: 162, weightKg: 61, allergies: 'Penicillin', conditions: 'Mild iron-deficiency anaemia', medications: 'Ferrous ascorbate 100 mg daily', emergencyName: 'Rohan Nair', emergencyPhone: '+91 98450 99880' });
  P('parjun', { name: 'Arjun Mehta', age: 52, sex: 'Male', phone: '+91 99000 21345', email: 'arjun.m@example.com', blood: 'O+', heightCm: 172, weightKg: 88, allergies: 'None known', conditions: 'Type 2 diabetes, Hypertension', medications: 'Metformin 500 mg BD, Amlodipine 5 mg OD', emergencyName: 'Sunita Mehta', emergencyPhone: '+91 99000 21999' });
  P('psuresh', { name: 'Suresh Babu', age: 61, sex: 'Male', phone: '+91 98660 44120', email: 'suresh.b@example.com', blood: 'A+', heightCm: 168, weightKg: 66, allergies: 'Sulfa drugs', conditions: 'COPD, ex-smoker', medications: 'Tiotropium inhaler', emergencyName: 'Lakshmi Babu', emergencyPhone: '+91 98660 44777' });
  P('pkavya', { name: 'Kavya Reddy', age: 41, sex: 'Female', phone: '+91 97010 55231', email: 'kavya.r@example.com', blood: 'AB+', heightCm: 158, weightKg: 58, allergies: 'None known', conditions: 'Vitamin D deficiency', medications: 'Cholecalciferol weekly', emergencyName: 'Anil Reddy', emergencyPhone: '+91 97010 55000' });
  P('pmeera', { name: 'Meera Iyer', age: 29, sex: 'Female', phone: '+91 98480 77612', email: 'meera.i@example.com', blood: 'O-', heightCm: 165, weightKg: 70, allergies: 'Dust, pollen', conditions: 'Hypothyroidism', medications: 'Levothyroxine 50 mcg', emergencyName: 'Ganesh Iyer', emergencyPhone: '+91 98480 77000' });
  P('pimran', { name: 'Imran Sheikh', age: 47, sex: 'Male', phone: '+91 90300 66218', email: 'imran.s@example.com', blood: 'B+', heightCm: 175, weightKg: 92, allergies: 'None known', conditions: 'High cholesterol', medications: 'Atorvastatin 20 mg', emergencyName: 'Nazia Sheikh', emergencyPhone: '+91 90300 66000' });
  P('pananya', { name: 'Ananya Das', age: 38, sex: 'Female', phone: '+91 98850 31478', email: 'ananya.d@example.com', blood: 'A-', heightCm: 160, weightKg: 54, allergies: 'None known', conditions: 'None recorded', medications: 'None', emergencyName: 'Soumya Das', emergencyPhone: '+91 98850 31000' });
  P('prohit', { name: 'Rohit Verma', age: 56, sex: 'Male', phone: '+91 99890 12873', email: 'rohit.v@example.com', blood: 'O+', heightCm: 170, weightKg: 79, allergies: 'None known', conditions: 'Hypertension', medications: 'Telmisartan 40 mg OD', emergencyName: 'Rekha Verma', emergencyPhone: '+91 99890 12000' });
  P('plakshmi', { name: 'Lakshmi Devi', age: 45, sex: 'Female', phone: '+91 96660 80345', email: 'lakshmi.d@example.com', blood: 'B+', heightCm: 154, weightKg: 73, allergies: 'None known', conditions: 'Pre-diabetes', medications: 'None', emergencyName: 'Ravi Kumar', emergencyPhone: '+91 96660 80000' });

  const R = (id, pid, o) => DB.reports[id] = { id, patientId: pid, source: 'patient', uploadedAt: o.date, fileType: 'application/pdf', size: 180000 + (id.length * 9137) % 400000, ...o, fileName: o.fileName || (o.title.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '.pdf') };
  const txt = (...s) => ({ kind: 'text', sections: s });
  R('rpCbc', 'ppriya', { title: 'Complete blood count', type: 'Lab', provider: 'Apollo Diagnostics', date: NOW - 21 * D, body: { kind: 'lab', rows: [lab('Haemoglobin', 10.8, 'g/dL', 12, 15), lab('MCV', 74, 'fL', 80, 100), lab('WBC count', 6.9, '×10³/µL', 4, 11), lab('Platelets', 250, '×10³/µL', 150, 410), lab('Ferritin', 9, 'ng/mL', 15, 150)] } });
  R('rpCbc0', 'ppriya', { title: 'Complete blood count (baseline)', type: 'Lab', provider: 'Apollo Diagnostics', date: NOW - 75 * D, body: { kind: 'lab', rows: [lab('Haemoglobin', 10.1, 'g/dL', 12, 15), lab('MCV', 72, 'fL', 80, 100), lab('WBC count', 7.2, '×10³/µL', 4, 11), lab('Platelets', 262, '×10³/µL', 150, 410), lab('Ferritin', 6, 'ng/mL', 15, 150)] } });
  R('rpLip', 'ppriya', { title: 'Lipid profile', type: 'Lab', provider: 'Apollo Diagnostics', date: NOW - 48 * D, body: { kind: 'lab', rows: [lab('Total cholesterol', 182, 'mg/dL', null, 200), lab('LDL', 104, 'mg/dL', null, 130), lab('HDL', 52, 'mg/dL', 40, null), lab('Triglycerides', 128, 'mg/dL', null, 150)] } });
  R('rpThy', 'ppriya', { title: 'Thyroid profile', type: 'Lab', provider: 'Lal PathLabs', date: NOW - 60 * D, body: { kind: 'lab', rows: [lab('TSH', 3.1, 'µIU/mL', 0.4, 4.2), lab('Free T4', 1.2, 'ng/dL', 0.8, 1.8)] } });
  R('rpCxr', 'ppriya', { title: 'Chest X-ray (PA view)', type: 'Imaging', provider: 'Sunrise Radiology', date: NOW - 90 * D, fileType: 'image/jpeg', fileName: 'chest_xray_pa.jpg', body: txt(['Findings', 'Lungs clear. No consolidation or effusion. Heart size normal.'], ['Impression', 'Normal chest radiograph.']) });
  R('rpRx', 'ppriya', { title: 'Prescription — iron therapy', type: 'Prescription', provider: 'Dr. Anjali Rao', date: NOW - 45 * D, body: txt(['Medication', 'Ferrous ascorbate 100 mg once daily after food for 3 months.'], ['Advice', 'Repeat haemoglobin and ferritin after 8 weeks. Take with vitamin C source.']) });
  R('rpInbox', 'ppriya', { title: 'Follow-up haemoglobin', type: 'Lab', provider: 'Sunrise Multispeciality Hospital', source: 'hospital', date: NOW - 2 * D, body: { kind: 'lab', rows: [lab('Haemoglobin', 11.4, 'g/dL', 12, 15), lab('Ferritin', 22, 'ng/mL', 15, 150)] } });

  R('raHba', 'parjun', { title: 'HbA1c and fasting glucose', type: 'Lab', provider: 'Metropolis Labs', date: NOW - 6 * D, body: { kind: 'lab', rows: [lab('HbA1c', 8.4, '%', 4, 5.6), lab('Fasting glucose', 168, 'mg/dL', 70, 99), lab('Post-prandial glucose', 242, 'mg/dL', 70, 140)] } });
  R('raKid', 'parjun', { title: 'Kidney function and lipids', type: 'Lab', provider: 'Metropolis Labs', date: NOW - 6 * D, body: { kind: 'lab', rows: [lab('Creatinine', 1.3, 'mg/dL', 0.7, 1.2), lab('eGFR', 68, 'mL/min', 90, null), lab('LDL', 148, 'mg/dL', null, 100), lab('HDL', 38, 'mg/dL', 40, null), lab('Triglycerides', 212, 'mg/dL', null, 150)] } });
  R('raEcg', 'parjun', { title: 'Resting ECG', type: 'Imaging', provider: 'Sunrise Cardiology', date: NOW - 30 * D, fileType: 'image/png', fileName: 'ecg_12lead.png', body: txt(['Findings', 'Sinus rhythm, rate 82/min. Voltage criteria borderline for left ventricular hypertrophy. No acute ST-T changes.'], ['Impression', 'Borderline LVH; correlate with blood pressure control.']) });
  R('rsSpi', 'psuresh', { title: 'Spirometry', type: 'Lab', provider: 'Sunrise Pulmonology', date: NOW - 14 * D, body: { kind: 'lab', rows: [lab('FEV1', 1.4, 'L', 2.2, null), lab('FVC', 2.3, 'L', 2.8, null), lab('FEV1/FVC', 0.61, 'ratio', 0.7, null)] } });
  R('rsCxr', 'psuresh', { title: 'Chest X-ray', type: 'Imaging', provider: 'Sunrise Radiology', date: NOW - 14 * D, fileType: 'image/jpeg', fileName: 'chest_xray.jpg', body: txt(['Findings', 'Hyperinflated lungs with flattened diaphragms. No focal consolidation.'], ['Impression', 'Changes of chronic obstructive airway disease.']) });
  R('rkVit', 'pkavya', { title: 'Haemogram and vitamin D', type: 'Lab', provider: 'Thyrocare', date: NOW - 9 * D, body: { kind: 'lab', rows: [lab('Haemoglobin', 11.2, 'g/dL', 12, 15), lab('25-OH Vitamin D', 14, 'ng/mL', 30, 100)] } });
  R('rmThy', 'pmeera', { title: 'Thyroid profile', type: 'Lab', provider: 'Lal PathLabs', date: NOW - 4 * D, body: { kind: 'lab', rows: [lab('TSH', 6.8, 'µIU/mL', 0.4, 4.2), lab('Free T4', 0.9, 'ng/dL', 0.8, 1.8)] } });
  R('rmUsg', 'pmeera', { title: 'Ultrasound abdomen', type: 'Imaging', provider: 'Sunrise Radiology', date: NOW - 20 * D, fileName: 'usg_abdomen.pdf', body: txt(['Findings', 'Liver, gallbladder, pancreas, spleen and kidneys appear normal.'], ['Impression', 'No abnormality detected.']) });
  R('riLip', 'pimran', { title: 'Lipid profile', type: 'Lab', provider: 'Metropolis Labs', date: NOW - 12 * D, body: { kind: 'lab', rows: [lab('Total cholesterol', 246, 'mg/dL', null, 200), lab('LDL', 162, 'mg/dL', null, 130), lab('HDL', 36, 'mg/dL', 40, null), lab('Triglycerides', 238, 'mg/dL', null, 150)] } });
  R('rrBp', 'prohit', { title: 'Home BP log summary', type: 'Other', provider: 'Self recorded', date: NOW - 5 * D, body: txt(['Summary', 'Morning average 152/94 mmHg over 14 days. Evening average 148/92 mmHg.']) });
  R('rlGlu', 'plakshmi', { title: 'Fasting glucose and HbA1c', type: 'Lab', provider: 'Thyrocare', date: NOW - 3 * D, body: { kind: 'lab', rows: [lab('Fasting glucose', 112, 'mg/dL', 70, 99), lab('HbA1c', 6.0, '%', 4, 5.6)] } });
  R('raaDis', 'pananya', { title: 'Discharge summary — viral fever', type: 'Discharge', provider: 'Sunrise Multispeciality Hospital', date: NOW - 70 * D, body: txt(['Diagnosis', 'Viral fever, resolved.'], ['Advice', 'Hydration, rest, paracetamol as needed.']) });

  /* conversations: spec -> turns + summary */
  const conv = (id, pid, mode, hoursAgo, s) => {
    DB.conversations[id] = { id, patientId: pid, mode, startedAt: NOW - hoursAgo * H, endedAt: NOW - hoursAgo * H + 6 * 60e3, status: 'completed', title: s.chief, tags: s.tags, summary: { chiefComplaint: s.chief, duration: s.dur, severity: s.sev, symptoms: s.tags, medications: s.meds, redFlags: s.red || [] } };
    const lines = [['bot', BOT_FLOW[0].q], ['me', s.chief], ['bot', BOT_FLOW[1].q], ['me', s.dur], ['bot', BOT_FLOW[2].q], ['me', s.sev + ' out of 10. ' + (s.sevNote || '')], ['bot', BOT_FLOW[3].q], ['me', s.assoc], ['bot', BOT_FLOW[4].q], ['me', s.meds], ['bot', 'Thank you. I have prepared a summary for your doctor.']];
    lines.forEach((l, i) => { const t = uid('t'); DB.turns[t] = { id: t, conversationId: id, role: l[0], text: l[1], at: NOW - hoursAgo * H + i * 30e3, via: mode }; });
  };
  conv('cvPriya1', 'ppriya', 'text', 26, { chief: 'Feeling tired and light-headed for the past two weeks', dur: 'About two weeks, it started slowly and gets worse by evening.', sev: 4, sevNote: 'Mostly when I climb stairs.', assoc: 'I get short of breath on stairs, and my hair has been falling more than usual. No fever or chest pain.', meds: 'Iron tablet daily, though I missed some days. Allergic to penicillin.', tags: ['fatigue', 'dizziness', 'breathlessness'] });
  conv('cvPriya2', 'ppriya', 'voice', 24 * 12, { chief: 'Mild headache on and off', dur: 'Three days, comes in the afternoon.', sev: 3, assoc: 'No vomiting or vision problems. Sleeping about five hours.', meds: 'Paracetamol once. Iron tablet.', tags: ['headache'] });
  conv('cvArjun', 'parjun', 'text', 9, { chief: 'Frequent thirst, urination and blurred vision', dur: 'Around three weeks and increasing.', sev: 6, sevNote: 'Waking up twice a night to pass urine.', assoc: 'Feeling tired. Occasional headache in the morning. No chest pain.', meds: 'Metformin and amlodipine. Missed metformin for about ten days.', tags: ['thirst', 'frequent urination', 'blurred vision', 'headache', 'fatigue'] });
  conv('cvSuresh', 'psuresh', 'voice', 7, { chief: 'Worsening cough and breathlessness', dur: 'Five days, worse at night.', sev: 7, sevNote: 'I cannot finish a sentence without stopping.', assoc: 'Yellowish phlegm, mild fever last night, wheeze. No chest pain.', meds: 'Tiotropium inhaler, ran out four days ago. Allergic to sulfa.', tags: ['cough', 'breathlessness', 'wheeze', 'fever'], red: ['Breathlessness at rest while speaking'] });
  conv('cvKavya', 'pkavya', 'text', 5, { chief: 'Body ache and weakness', dur: 'One month.', sev: 4, assoc: 'Pain in knees and back, feeling low on energy.', meds: 'Vitamin D weekly, not regular.', tags: ['fatigue', 'joint pain'] });
  conv('cvMeera', 'pmeera', 'text', 4, { chief: 'Weight gain and feeling cold', dur: 'About two months.', sev: 3, assoc: 'Dry skin, constipation, hair thinning.', meds: 'Levothyroxine 50 mcg, sometimes forget the dose.', tags: ['weight gain', 'fatigue'] });
  conv('cvImran', 'pimran', 'text', 10, { chief: 'Chest tightness while walking uphill', dur: 'Ten days, settles with rest in a few minutes.', sev: 5, assoc: 'Mild sweating once. Father had a heart attack at 55.', meds: 'Atorvastatin, not taken for two weeks.', tags: ['chest pain', 'sweating'], red: ['Exertional chest tightness'] });
  conv('cvRohit', 'prohit', 'text', 30, { chief: 'Headaches and high home BP readings', dur: 'One week.', sev: 5, assoc: 'Pounding headache in mornings. No vision loss.', meds: 'Telmisartan daily.', tags: ['headache'] });
  conv('cvLak', 'plakshmi', 'text', 3, { chief: 'Feeling thirsty and tired, family history of diabetes', dur: 'A month.', sev: 3, assoc: 'No weight loss. Occasional tingling in feet.', meds: 'None.', tags: ['thirst', 'fatigue'] });
  conv('cvAnanya', 'pananya', 'text', 24 * 6, { chief: 'Fever and sore throat', dur: 'Two days.', sev: 4, assoc: 'Body ache, mild cough.', meds: 'Paracetamol.', tags: ['fever', 'cough'] });
  R('rpMri', 'ppriya', { title: 'MRI brain (headache work-up)', type: 'MRI', provider: 'Sunrise Radiology', date: NOW - 44 * D, body: txt(['Findings', 'No intracranial mass, bleed or midline shift. Ventricles and sulci are normal for age.'], ['Impression', 'Normal MRI brain.']) });
  R('rpUsg', 'ppriya', { title: 'Ultrasound neck (thyroid)', type: 'Ultrasound', provider: 'Lal PathLabs Imaging', date: NOW - 58 * D, body: txt(['Findings', 'Thyroid gland normal in size and echotexture. No nodules.'], ['Impression', 'Normal thyroid ultrasound.']) });
  R('rpEcg', 'ppriya', { title: 'Resting ECG', type: 'ECG', provider: 'Sunrise Cardiology', date: NOW - 33 * D, fileType: 'image/png', fileName: 'ecg_resting.png', body: txt(['Findings', 'Sinus rhythm, rate 84/min. Normal axis. No ST-T changes.'], ['Impression', 'Normal ECG.']) });
  Object.values(DB.reports).forEach(r => { if (r.type === 'Lab') r.type = 'Blood Test'; else if (r.type === 'Discharge') r.type = 'Other'; else if (r.type === 'Imaging') r.type = /ecg/i.test(r.title) ? 'ECG' : /x-ray/i.test(r.title) ? 'X-Ray' : /ultrasound|usg/i.test(r.title) ? 'Ultrasound' : /mri/i.test(r.title) ? 'MRI' : 'Other'; if (r.title === 'Spirometry') r.type = 'Other'; });

  /* visits: history + case visits */
  const V = (id, pid, caseId, daysAgo, v, notes) => DB.visits[id] = { id, caseId, patientId: pid, at: NOW - daysAgo * D, vitals: { ...v, bmi: bmiOf(v.heightCm, v.weightKg) }, notes: notes || '', recordedBy: 'Ramesh Kulkarni' };
  const hist = (pid, base, drift) => [1, 2, 3].forEach(i => { const v = {}; Object.keys(base).forEach(k => v[k] = +(base[k] - (drift[k] || 0) * (4 - i)).toFixed(k === 'temp' ? 1 : 0)); V(uid('v'), pid, null, i * 55 + 20, { ...v, sugarType: base.sugarType || 'Random' }); });
  const bv = (h, w, sys, dia, pulse, temp, spo2, sugar, st) => ({ heightCm: h, weightKg: w, sys, dia, pulse, temp, spo2, sugar, sugarType: st || 'Random' });
  hist('ppriya', bv(162, 61, 108, 70, 88, 36.8, 98, 94, 'Fasting'), { weightKg: 1, pulse: -2, sys: -2 });
  hist('parjun', bv(172, 88, 146, 92, 82, 36.8, 97, 176), { sys: -3, sugar: -14, weightKg: -1 });
  hist('psuresh', bv(168, 66, 128, 80, 92, 36.9, 93, 118), { spo2: 1, pulse: -2 });
  hist('pkavya', bv(158, 58, 112, 72, 78, 36.7, 98, 92, 'Fasting'), {});
  hist('pmeera', bv(165, 70, 112, 74, 70, 36.5, 98, 88, 'Fasting'), { weightKg: 2, pulse: 3 });
  hist('pimran', bv(175, 92, 136, 86, 78, 36.8, 98, 104, 'Fasting'), { sys: -4, weightKg: -1 });
  hist('pananya', bv(160, 54, 106, 68, 74, 36.7, 99, 88, 'Fasting'), {});
  hist('prohit', bv(170, 79, 152, 94, 80, 36.8, 98, 112), { sys: -4, dia: -2 });
  hist('plakshmi', bv(154, 73, 126, 82, 78, 36.7, 98, 104, 'Fasting'), { sugar: -4, weightKg: -2 });

  const C = (id, o) => DB.cases[id] = { id, hospitalId: 'h1', doctorId: 'd1', status: 'shared', reportIds: [], conversationIds: [], concern: '', sharedAt: NOW - H, token: null, grantId: null, visitId: null, aiReportId: null, jobId: null, ...o };
  const G = (id, pid, caseId, o) => DB.accessGrants[id] = { id, patientId: pid, caseId, status: 'active', grantedAt: NOW - H, revokedAt: null, expires: 'Until revoked', ...o };
  const grantFor = (cid, o) => { const c = DB.cases[cid]; const gid = 'g' + cid; c.grantId = gid; G(gid, c.patientId, cid, { hospitalId: c.hospitalId, doctorId: c.doctorId, reportIds: c.reportIds, conversationIds: c.conversationIds, grantedAt: c.sharedAt, ...o }); };

  C('cArjun', { patientId: 'parjun', status: 'ready_for_doctor', reportIds: ['raHba', 'raKid', 'raEcg'], conversationIds: ['cvArjun'], concern: 'Sugar levels high, tired and thirsty', sharedAt: NOW - 3 * H, token: 'Q-007', checkedInAt: NOW - 2 * H });
  C('cSuresh', { patientId: 'psuresh', status: 'ready_for_doctor', reportIds: ['rsSpi', 'rsCxr'], conversationIds: ['cvSuresh'], concern: 'Breathless and coughing, inhaler finished', sharedAt: NOW - 2.5 * H, token: 'Q-008', checkedInAt: NOW - 1.5 * H });
  C('cImran', { patientId: 'pimran', doctorId: 'd2', status: 'ai_failed', reportIds: ['riLip'], conversationIds: ['cvImran'], concern: 'Chest tightness on exertion', sharedAt: NOW - 2 * H, token: 'Q-009', checkedInAt: NOW - 1.2 * H });
  C('cKavya', { patientId: 'pkavya', status: 'checked_in', reportIds: ['rkVit'], conversationIds: ['cvKavya'], concern: 'Body ache and weakness for a month', sharedAt: NOW - 1.5 * H, token: 'Q-010', checkedInAt: NOW - 20 * 60e3 });
  C('cMeera', { patientId: 'pmeera', status: 'shared', reportIds: ['rmThy', 'rmUsg'], conversationIds: ['cvMeera'], concern: 'Weight gain, thyroid review', sharedAt: NOW - 50 * 60e3 });
  C('cLak', { patientId: 'plakshmi', hospitalId: 'h2', doctorId: 'd3', status: 'shared', reportIds: ['rlGlu'], conversationIds: ['cvLak'], concern: 'Pre-diabetes follow up', sharedAt: NOW - 35 * 60e3 });
  C('cRohit', { patientId: 'prohit', status: 'revoked', reportIds: ['rrBp'], conversationIds: ['cvRohit'], concern: 'Persistent high BP readings', sharedAt: NOW - 28 * H, revokedAt: NOW - 20 * H });
  C('cAnanya', { patientId: 'pananya', status: 'reviewed', reportIds: ['raaDis'], conversationIds: ['cvAnanya'], concern: 'Fever and sore throat', sharedAt: NOW - 6 * D, token: 'Q-002', checkedInAt: NOW - 6 * D + H, reviewedAt: NOW - 6 * D + 3 * H });
  C('cAnanya2', { patientId: 'pananya', hospitalId: 'h3', doctorId: 'd6', status: 'shared', reportIds: ['raaDis'], conversationIds: [], concern: 'Palpitations on and off for a week', sharedAt: NOW - 40 * 60e3 });
  C('cPriyaOld', { patientId: 'ppriya', status: 'reviewed', reportIds: ['rpCbc', 'rpRx'], conversationIds: ['cvPriya2'], concern: 'Headache and tiredness', sharedAt: NOW - 45 * D, token: 'Q-014', checkedInAt: NOW - 45 * D + H, reviewedAt: NOW - 45 * D + 3 * H });
  C('cPriyaH2', { patientId: 'ppriya', hospitalId: 'h2', doctorId: 'd3', status: 'shared', reportIds: ['rpThy'], conversationIds: [], concern: 'Second opinion on thyroid results', sharedAt: NOW - 10 * D });

  /* appointments + medications (patient portal) */
  const day0 = new Date(NOW); day0.setHours(0, 0, 0, 0);
  const AT = (days, hh, mm = 0) => day0.getTime() + days * D + (hh * 60 + mm) * 6e4;
  const A = (id, pid, did, at, type, reason, status, extra) => DB.appointments[id] = { id, patientId: pid, doctorId: did, hospitalId: DOCTORS[did].hospitalId, at, type, reason, status, caseId: null, ...extra };
  A('apPriya1', 'ppriya', 'd3', AT(3, 10, 30), 'In-person', 'Second opinion on thyroid results', 'confirmed', { caseId: 'cPriyaH2' });
  A('apPriya2', 'ppriya', 'd1', AT(9, 17, 0), 'Follow-up', 'Repeat blood count and iron review', 'confirmed');
  A('apPriya3', 'ppriya', 'd1', NOW - 45 * D, 'In-person', 'Headache and tiredness', 'completed', { caseId: 'cPriyaOld' });
  A('apPriya4', 'ppriya', 'd1', NOW - 90 * D, 'In-person', 'Annual health check', 'completed');
  A('apArjun', 'parjun', 'd1', AT(1, 11, 0), 'In-person', 'Diabetes review', 'confirmed');
  A('apMeera', 'pmeera', 'd1', AT(2, 16, 30), 'Video', 'Thyroid follow-up', 'confirmed');
  A('apT1', 'pkavya', 'd1', AT(0, 9, 30), 'In-person', 'Body ache and weakness', 'confirmed');
  A('apT2', 'parjun', 'd1', AT(0, 11, 15), 'In-person', 'Sugar levels high', 'confirmed');
  A('apT3', 'psuresh', 'd1', AT(0, 14, 0), 'In-person', 'Breathless and coughing', 'confirmed');
  A('apT4', 'pimran', 'd2', AT(0, 15, 30), 'In-person', 'Chest tightness on exertion', 'confirmed');
  A('apT5', 'pmeera', 'd1', AT(0, 17, 0), 'In-person', 'Weight gain, thyroid review', 'confirmed');
  A('apT6', 'plakshmi', 'd3', AT(0, 12, 0), 'In-person', 'Pre-diabetes follow up', 'confirmed');
  A('apT7', 'pananya', 'd6', AT(0, 10, 0), 'In-person', 'Palpitations check', 'confirmed');
  A('apT8', 'pmeera', 'd1', AT(2, 11, 30), 'In-person', 'Weight review', 'requested');
  const X = (id, pid, did, daysAgo, o) => { const d = DOCTORS[did]; DB.prescriptions[id] = { id, patientId: pid, doctorId: did, hospitalId: d.hospitalId, caseId: null, at: NOW - daysAgo * D, findings: '', advice: '', followUp: null, reportId: null, ...o }; };
  X('pxP1', 'ppriya', 'd1', 45, { caseId: 'cPriyaOld', reportId: 'rpRx', diagnosis: 'Iron-deficiency anaemia', findings: 'Mild pallor. Haemoglobin 10.8 g/dL, ferritin 9 ng/mL. Tired on stairs for two weeks.', items: [{ drug: 'Ferrous ascorbate', dose: '100 mg', freq: 'Once daily after food', days: 90 }, { drug: 'Vitamin C', dose: '500 mg', freq: 'Once daily with iron', days: 90 }], advice: 'Take iron away from tea and coffee. Repeat CBC and ferritin in 8 weeks.', followUp: NOW + 9 * D });
  X('pxP2', 'ppriya', 'd1', 90, { diagnosis: 'Vitamin D insufficiency', findings: 'Annual health check. Routine vitals normal. Vitamin D 21 ng/mL.', items: [{ drug: 'Cholecalciferol', dose: '60,000 IU', freq: 'Once a week', days: 56 }], advice: 'Morning sunlight for 15 minutes. Recheck vitamin D after 2 months.' });
  X('pxP3', 'ppriya', 'd2', 130, { diagnosis: 'Palpitations, benign', findings: 'ECG normal. No structural concern on examination.', items: [{ drug: 'Magnesium glycinate', dose: '250 mg', freq: 'Once daily at night', days: 30 }], advice: 'Reduce caffeine. Return if palpitations last more than 10 minutes.' });
  X('pxA1', 'parjun', 'd1', 40, { diagnosis: 'Type 2 diabetes with hypertension', findings: 'Fasting sugar 176. BP 146/92.', items: [{ drug: 'Metformin', dose: '500 mg', freq: 'Twice daily after meals', days: 90 }, { drug: 'Amlodipine', dose: '5 mg', freq: 'Once daily in the morning', days: 90 }], advice: 'Low-sugar diet, 30 minutes walking daily. HbA1c after 3 months.' });
  X('pxM1', 'pmeera', 'd1', 60, { diagnosis: 'Hypothyroidism', findings: 'TSH mildly raised. Weight stable.', items: [{ drug: 'Levothyroxine', dose: '50 mcg', freq: 'Once daily, empty stomach', days: 90 }], advice: 'Take 30 minutes before breakfast. Repeat TSH in 6 weeks.' });
  X('pxAn1', 'pananya', 'd1', 6, { caseId: 'cAnanya', diagnosis: 'Viral upper respiratory infection', findings: 'Temp 38.4 °C, throat congested. Chest clear.', items: [{ drug: 'Paracetamol', dose: '650 mg', freq: 'Three times daily if fever', days: 3 }], advice: 'Fluids and rest. Review if fever continues beyond 3 days.' });
  X('pxS1', 'psuresh', 'd1', 30, { diagnosis: 'COPD, stable', findings: 'Mild wheeze. SpO2 93%.', items: [{ drug: 'Tiotropium inhaler', dose: '18 mcg', freq: 'Once daily', days: 60 }], advice: 'Rinse mouth after use. Avoid smoke exposure.' });
  Object.values(DB.prescriptions).forEach(px => { if (!px.reportId) rxToReport(px); });
  const I = (id, pid, hid, topic, message, hrs, replies) => DB.inquiries[id] = { id, patientId: pid, hospitalId: hid, doctorId: null, topic, message, at: NOW - hrs * H, status: replies.length ? 'answered' : 'open', replies, patientUnread: replies.length > 0 };
  I('inqP1', 'ppriya', 'h1', 'Reports', 'Can I get a copy of last year’s blood count report sent to my account? I need it for my insurance claim.', 30, [{ by: 'Ramesh Kulkarni', role: 'receptionist', text: 'Hello Priya, we have uploaded the report to your records. You can find it under Reports. Let us know if the insurer needs a stamped copy.', at: NOW - 26 * H }]);
  I('inqM1', 'pmeera', 'h1', 'Appointment', 'I might be late for my visit on Thursday. Is it possible to move it to the evening?', 5, []);
  I('inqA1', 'parjun', 'h1', 'Billing', 'Could you share the fee for a diabetes review with Dr. Rao? Do you accept cashless insurance?', 3, []);
  const M = (id, pid, name, dose, when, label, log) => DB.meds[id] = { id, patientId: pid, name, dose, when, label, log, takenToday: false };
  M('mdP1', 'ppriya', 'Ferrous ascorbate', '100 mg', 'After breakfast', 'Iron for anaemia', [1, 1, 0, 1, 1, 1, 0]);
  M('mdP2', 'ppriya', 'Vitamin C', '500 mg', 'With iron tablet', 'Helps iron absorption', [1, 1, 1, 1, 0, 1, 1]);
  M('mdP3', 'ppriya', 'Folic acid', '5 mg', 'After dinner', 'Supports red blood cells', [1, 0, 1, 1, 1, 1, 1]);
  M('mdA1', 'parjun', 'Metformin', '500 mg', 'Morning', 'Blood sugar', [1, 0, 0, 1, 1, 0, 1]);
  M('mdA2', 'parjun', 'Metformin', '500 mg', 'Night', 'Blood sugar', [1, 1, 0, 1, 0, 0, 1]);
  M('mdA3', 'parjun', 'Amlodipine', '5 mg', 'Morning', 'Blood pressure', [1, 1, 1, 1, 1, 0, 1]);
  M('mdM1', 'pmeera', 'Levothyroxine', '50 mcg', 'Empty stomach', 'Thyroid', [1, 0, 1, 1, 0, 1, 1]);

  Object.keys(DB.cases).forEach(id => grantFor(id, id === 'cRohit' ? { status: 'revoked', revokedAt: NOW - 20 * H } : {}));
  DB.accessGrants.gcPriyaH2.expires = '30 days';

  V('vArjun', 'parjun', 'cArjun', 0.09, bv(172, 88, 158, 96, 96, 36.9, 97, 192, 'Random'), 'Patient reports missing metformin for ten days.');
  V('vSuresh', 'psuresh', 'cSuresh', 0.06, bv(168, 65, 134, 84, 112, 37.9, 89, 126, 'Random'), 'Speaking in short sentences. Wheeze audible.');
  V('vImran', 'pimran', 'cImran', 0.05, bv(175, 93, 148, 94, 88, 36.8, 98, 112, 'Fasting'));
  V('vAnanya', 'pananya', 'cAnanya', 6, bv(160, 54, 108, 70, 82, 38.4, 98, 90, 'Random'));
  V('vPriyaOld', 'ppriya', 'cPriyaOld', 45, bv(162, 62, 106, 68, 84, 36.7, 98, 92, 'Fasting'), 'Mild pallor noted.');
  DB.cases.cArjun.visitId = 'vArjun'; DB.cases.cSuresh.visitId = 'vSuresh'; DB.cases.cImran.visitId = 'vImran'; DB.cases.cAnanya.visitId = 'vAnanya'; DB.cases.cPriyaOld.visitId = 'vPriyaOld';
  ['cArjun', 'cSuresh', 'cAnanya', 'cPriyaOld'].forEach(id => { const c = DB.cases[id]; const rep = generateAiReport(c); c.aiReportId = rep.id; });
  DB.aiReportJobs.jImran = { id: 'jImran', caseId: 'cImran', status: 'failed', step: 2, progress: 50, error: 'The report service timed out while reading the lipid profile. Nothing was lost; retry to run it again.', startedAt: NOW - H };
  DB.cases.cImran.jobId = 'jImran';
  DB.doctorNotes.nAnanya = { id: 'nAnanya', caseId: 'cAnanya', doctorId: 'd1', at: NOW - 6 * D + 3 * H, diagnosis: 'Viral upper respiratory infection', text: 'Supportive care, paracetamol for fever, review if fever persists beyond 3 days.' };
  DB.doctorNotes.nPriya = { id: 'nPriya', caseId: 'cPriyaOld', doctorId: 'd1', at: NOW - 45 * D + 3 * H, diagnosis: 'Iron-deficiency anaemia', text: 'Started oral iron. Repeat CBC and ferritin in 8 weeks.' };

  const au = (who, role, action, detail, ago) => DB.audit.push({ id: uid('a'), at: NOW - ago, who, role, action, detail, pid: 'ppriya' });
  au('Priya Nair', 'patient', 'granted', 'Shared Thyroid profile with Dr. Neha Kapoor, CityCare Clinic', 10 * D);
  au('Priya Nair', 'patient', 'granted', 'Shared 2 reports and 1 conversation with Dr. Anjali Rao, Sunrise', 45 * D);
  au('Priya Nair', 'patient', 'revoked', 'Access ended for Sunrise Multispeciality Hospital (case Q-014 completed)', 40 * D);
  DB.accessGrants.gcPriyaOld.status = 'revoked'; DB.accessGrants.gcPriyaOld.revokedAt = NOW - 40 * D;
  au('Dr. Anjali Rao', 'doctor', 'viewed', 'Opened shared reports for Priya Nair (case Q-014)', 45 * D - 2 * H);
}

/* ===== Mock AI report generator (stands in for the GPT report job) ===== */
function flagsOf(v, p) {
  const out = {};
  [['sys'], ['dia'], ['pulse'], ['temp'], ['spo2']].forEach(([k]) => { const r = REF[k]; out[k] = v[k] > r.hi ? 'High' : v[k] < r.lo ? 'Low' : ''; });
  const sugarHi = v.sugarType === 'Fasting' ? 100 : 140;
  out.sugar = v.sugar > sugarHi + (v.sugarType === 'Fasting' ? 25 : 60) ? 'High' : v.sugar > sugarHi ? 'Mid' : v.sugar < 70 ? 'Low' : '';
  out.bmi = v.bmi >= 30 ? 'High' : v.bmi >= 25 ? 'Mid' : v.bmi < 18.5 ? 'Low' : '';
  return out;
}
function generateAiReport(c) {
  const p = DB.patients[c.patientId], v = DB.visits[c.visitId].vitals;
  const rev = DB.accessGrants[c.grantId] && DB.accessGrants[c.grantId].status === 'revoked' && c.status !== 'reviewed';
  const reps = rev ? [] : c.reportIds.map(i => DB.reports[i]).filter(Boolean);
  const convs = rev ? [] : c.conversationIds.map(i => DB.conversations[i]).filter(Boolean);
  const tags = [...new Set(convs.flatMap(x => x.tags || []))];
  const has = t => tags.some(x => x.includes(t));
  const cond = (p.conditions || '').toLowerCase();
  const labFlags = reps.flatMap(r => (r.body && r.body.rows || []).filter(x => x.flag).map(x => ({ ...x, rep: r.title })));
  const lf = n => labFlags.find(x => x.test.toLowerCase().includes(n.toLowerCase()));
  const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
  let cv = 10, met = 8, resp = 5, inf = 5;
  if (v.sys >= 180 || v.dia >= 120) cv += 60; else if (v.sys >= 140 || v.dia >= 90) cv += 38; else if (v.sys >= 130 || v.dia >= 85) cv += 18;
  if (v.pulse > 110 || v.pulse < 50) cv += 18; else if (v.pulse > 100) cv += 10;
  if (p.age >= 50) cv += 10; if (cond.includes('hypertens')) cv += 10; if (has('chest')) cv += 28; if (has('palpit')) cv += 10; if (lf('LDL')) cv += 8;
  const hiSugar = v.sugarType === 'Fasting' ? v.sugar >= 126 : v.sugar >= 200, midSugar = v.sugarType === 'Fasting' ? v.sugar >= 100 : v.sugar >= 140;
  if (hiSugar) met += 40; else if (midSugar) met += 18;
  if (v.bmi >= 30) met += 18; else if (v.bmi >= 25) met += 8; if (cond.includes('diabet')) met += 14; if (lf('HbA1c')) met += 20; if (has('thirst')) met += 10;
  if (v.spo2 < 90) resp += 65; else if (v.spo2 < 94) resp += 40; else if (v.spo2 < 96) resp += 12;
  if (cond.includes('copd')) resp += 15; if (has('cough')) resp += 12; if (has('breath')) resp += 18; if (lf('FEV1')) resp += 12;
  if (v.temp >= 39) inf += 55; else if (v.temp >= 38) inf += 38; else if (v.temp >= 37.6) inf += 15; if (has('fever')) inf += 12;
  const lab_ = 5 + 9 * labFlags.length;
  const breakdown = [['Cardiovascular', cv], ['Metabolic', met], ['Respiratory', resp], ['Infection', inf], ['Lab abnormalities', lab_]].map(([label, s]) => ({ label, score: clamp(s) }));
  const sc = breakdown.map(b => b.score); let overall = clamp(0.55 * Math.max(...sc) + 0.45 * (sc.reduce((a, b) => a + b, 0) / sc.length));
  const flags = [], recs = [];
  const F = (sev, text, src) => flags.push({ sev, text, src });
  const Rc = t => recs.push({ id: uid('r'), text: t });
  if (v.spo2 < 94) { F(v.spo2 < 90 ? 'crit' : 'warn', `SpO₂ ${v.spo2}% is below the expected 95%+`, 'Vitals'); Rc('Assess work of breathing now; consider oxygen and nebulised bronchodilator'); }
  if (v.sys >= 140 || v.dia >= 90) { F(v.sys >= 180 ? 'crit' : 'warn', `Blood pressure ${v.sys}/${v.dia} mmHg is above target`, 'Vitals'); Rc('Repeat BP after 5 minutes of rest and review antihypertensive regimen'); }
  if (v.temp >= 37.6) { F(v.temp >= 38 ? 'warn' : 'warn', `Temperature ${v.temp} °C indicates fever`, 'Vitals'); Rc('Look for a source of infection; consider CBC and CRP'); }
  if (v.pulse > 100) { F('warn', `Pulse ${v.pulse} bpm is above 100`, 'Vitals'); }
  if (hiSugar) { F('warn', `${v.sugarType} glucose ${v.sugar} mg/dL is above the target`, 'Vitals'); Rc('Review diabetes medication adherence and consider HbA1c-guided adjustment'); }
  if (v.bmi >= 30) F('warn', `BMI ${v.bmi} is in the obese range`, 'Vitals');
  labFlags.slice(0, 4).forEach(l => F('warn', `${l.test} ${l.value} ${l.unit} is ${l.flag.toLowerCase()} (ref ${l.ref})`, l.rep));
  convs.forEach(cv_ => (cv_.summary.redFlags || []).forEach(r => F('crit', r + ' reported in conversation', 'Conversation')));
  if (has('chest')) { Rc('Perform 12-lead ECG today and assess for exertional angina; consider stress testing'); }
  if (lf('Haemoglobin')) Rc('Check iron studies and review iron adherence; repeat haemoglobin in 4–8 weeks');
  if (lf('TSH')) Rc('Review levothyroxine dose and adherence; repeat TSH in 6 weeks');
  if (lf('LDL')) Rc('Review lipid-lowering therapy and cardiovascular risk score');
  if (lf('Creatinine')) Rc('Monitor renal function; review nephrotoxic drugs and metformin dosing');
  if (lf('FEV1') || has('wheeze')) Rc('Restart controller inhaler and check inhaler technique');
  if (p.allergies && !noAllergy(p.allergies)) Rc(`Confirm allergy before prescribing: ${p.allergies}`);
  if (!recs.length) Rc('No urgent action identified; continue routine follow-up and lifestyle advice');
  if (flags.some(f => f.sev === 'crit')) overall = Math.max(overall, 62);
  const chief = convs[0] ? convs[0].summary.chiefComplaint : (c.concern || 'a general review');
  const vit = `BP ${v.sys}/${v.dia} mmHg, pulse ${v.pulse} bpm, SpO₂ ${v.spo2}%, temperature ${v.temp} °C, ${v.sugarType.toLowerCase()} glucose ${v.sugar} mg/dL`;
  const top = flags.filter(f => f.sev === 'crit').length ? 'Priority concerns need attention before routine consultation.' : flags.length ? 'No emergencies identified; several findings need follow-up.' : 'No abnormal findings in the shared data.';
  const summary = `${p.name}, ${p.age}${p.sex[0]}, presents with ${chief.charAt(0).toLowerCase() + chief.slice(1)}${convs[0] ? ' (' + convs[0].summary.duration.replace(/\.$/, '').toLowerCase() + ')' : ''}. Known: ${p.conditions}. Today: ${vit}. ${top}`;
  const id = uid('ar');
  DB.aiReports[id] = { id, caseId: c.id, patientId: p.id, generatedAt: Date.now(), riskScore: overall, breakdown, summary, flags, recs, sources: { reports: reps.length, conversations: convs.length, visits: 1 + Object.values(DB.visits).filter(x => x.patientId === p.id && !x.caseId).length } };
  return DB.aiReports[id];
}

/* ===== Bot script for the conversation placeholder ===== */
const BOT_FLOW = [
  { q: 'Hello, I am ZeptAI. What is the main problem that brings you to the doctor today?', key: 'chief' },
  { q: 'Thanks. How long have you had this, and did it start suddenly or slowly?', key: 'duration' },
  { q: 'On a scale of 1 to 10, how severe is it right now?', key: 'severity' },
  { q: 'Have you noticed anything else, such as fever, cough, breathlessness, chest discomfort, dizziness or tiredness?', key: 'assoc' },
  { q: 'Are you taking any regular medicines or supplements, and do you have any allergies?', key: 'meds' },
  { q: 'Thank you. I have enough to prepare a summary for your doctor. Add anything else, or choose End and summarise.', key: null }
];
const TAGWORDS = [['headache', /head ?ache|migraine/], ['fever', /fever|temperature|chills/], ['cough', /cough|phlegm/], ['chest pain', /chest (pain|tight|discomfort)|angina/], ['breathlessness', /breath|wheez/], ['dizziness', /dizz|light-?headed|faint/], ['fatigue', /tired|fatigue|weak|exhaust/], ['thirst', /thirst|urinat/], ['nausea', /nausea|vomit/], ['palpitations', /palpitat|racing heart/], ['joint pain', /joint|knee|back pain/], ['sore throat', /sore throat/]];
const RED = [[/chest (pain|tight|discomfort)/, 'Chest pain or tightness'], [/can.?t breathe|cannot breathe|short of breath at rest|breathless at rest/, 'Breathlessness at rest'], [/faint|passed out|blackout/, 'Fainting episode'], [/blood/, 'Bleeding mentioned']];

/* ===== prescriptions -> patient report (shared by seed + doctor "Prescribe" tab) ===== */
function rxToReport(px) {
  const d = DOCTORS[px.doctorId], id = uid('rx');
  DB.reports[id] = { id, patientId: px.patientId, source: 'hospital', title: 'Prescription — ' + px.diagnosis, type: 'Prescription', provider: d.name + ', ' + HOSPITALS[d.hospitalId].name, date: px.at, uploadedAt: px.at, fileType: 'application/pdf', size: 90000, fileName: 'prescription_' + id + '.pdf', body: { kind: 'rx', px: px.id } };
  px.reportId = id; return DB.reports[id];
}
const REPORT_CATS = ['Blood Test', 'MRI', 'X-Ray', 'ECG', 'Ultrasound', 'Prescription', 'Other'];
const guessCat = t => { t = String(t || '').toLowerCase(); return /blood|cbc|haemo|hemo|lipid|thyroid|tsh|glucose|hba1c|sugar|vitamin|kidney|liver|lab|urine/.test(t) ? 'Blood Test' : /mri|magnetic/.test(t) ? 'MRI' : /x-?ray|chest pa|radiograph/.test(t) ? 'X-Ray' : /ecg|ekg|electrocardio/.test(t) ? 'ECG' : /ultrasound|usg|sonograph|doppler/.test(t) ? 'Ultrasound' : /prescription|rx|tablet|medicine/.test(t) ? 'Prescription' : 'Other'; };
