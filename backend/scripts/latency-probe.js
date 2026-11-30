const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:5000';
(async () => {
  const login = async (e, p) => (await (await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).accessToken;
  const tpw = fs.readFileSync(path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv'), 'utf8').split('\n').find((l) => l.includes('saraswathy@')).trim().split(',')[2];
  const t = { admin: await login('admin@sns-erp.local', 'ChangeMe123!'), teacher: await login('saraswathy@sns-erp.local', tpw), student: await login('sneha.nair@sns-erp.local', 'ChangeMe123!') };
  const probes = [['teacher', '/attendance'], ['teacher', '/dashboard/teacher'], ['teacher', '/exams/sheet?class=10&section=A&term=Term%201'], ['teacher', '/messaging/groups'], ['admin', '/dashboard/overview'], ['admin', '/users/directory'], ['student', '/messaging/groups'], ['student', '/dashboard/parent/STD-2026-0002'], ['student', '/attendance/student/STD-2026-0002?month=2026-11'], ['student', '/homework?class=10&section=A'], ['student', '/notifications']];
  for (const [who, url] of probes) {
    const ms = [];
    for (let i = 0; i < 3; i++) { const t0 = performance.now(); const r = await fetch(BASE + url, { headers: { Authorization: `Bearer ${t[who]}` } }); await r.arrayBuffer(); ms.push(Math.round(performance.now() - t0)); }
    console.log(`${who.padEnd(8)} ${url.slice(0, 52).padEnd(54)} ${ms.join(' / ')} ms`);
  }
  // how long does one round trip to the database take from here?
  const { PrismaClient } = require('@prisma/client');
  const p = new PrismaClient();
  const r = [];
  for (let i = 0; i < 5; i++) { const a = performance.now(); await p.$queryRaw`SELECT 1`; r.push(Math.round(performance.now() - a)); }
  console.log('DB round trip (SELECT 1):', r.join(' / '), 'ms');
  await p.$disconnect();
})();
