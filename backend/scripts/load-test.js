/**
 * Load test: students, teachers and the office using the app at the same time.
 *   node scripts/load-test.js [students=30] [teachers=10] [admins=3] [seconds=30]
 * Reports latency (p50 / p95 / max) and errors per route.
 */
const fs = require('fs');
const path = require('path');
const BASE = process.env.API_BASE || 'http://localhost:5000';
const [students, teachers, admins, seconds] = [30, 10, 3, 30].map((d, i) => Number(process.argv[2 + i] ?? d));

async function raw(token, url) {
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    await res.arrayBuffer();
    return { ms: performance.now() - t0, status: res.status };
  } catch (e) {
    return { ms: performance.now() - t0, status: 0 };
  }
}

const stats = new Map();
function record(name, r) {
  const s = stats.get(name) ?? { ms: [], errors: 0, n: 0 };
  s.ms.push(r.ms); s.n++;
  if (r.status < 200 || r.status >= 300) s.errors++;
  stats.set(name, s);
}
const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; };

async function login(email, password) {
  const res = await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return (await res.json()).accessToken;
}

async function main() {
  const tpw = fs.readFileSync(path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv'), 'utf8').split('\n').find((l) => l.includes('saraswathy@')).trim().split(',')[2];
  const tokens = {
    admin: await login('admin@sns-erp.local', 'ChangeMe123!'),
    teacher: await login('saraswathy@sns-erp.local', tpw),
    student: await login('sneha.nair@sns-erp.local', 'ChangeMe123!'),
  };
  const me = await (await fetch(BASE + '/auth/me', { headers: { Authorization: `Bearer ${tokens.student}` } })).json();
  const sid = me.studentProfile.studentId;

  const flows = {
    student: [
      ['GET /dashboard/parent/:id', `/dashboard/parent/${sid}`], ['GET /timetable/student', '/timetable/student?class=10&section=A'],
      ['GET /homework?class', '/homework?class=10&section=A'], ['GET /attendance/student/:id', `/attendance/student/${sid}?month=2026-11`],
      ['GET /exams/results/:id', `/exams/results/${sid}`], ['GET /messaging/groups', '/messaging/groups'],
      ['GET /notifications', '/notifications'], ['GET /announcements', '/announcements?skip=0&take=30'], ['GET /calendar/upcoming', '/calendar/upcoming'],
    ],
    teacher: [
      ['GET /dashboard/teacher', '/dashboard/teacher'], ['GET /timetable/mine', '/timetable/mine'], ['GET /attendance', '/attendance'],
      ['GET /homework', '/homework'], ['GET /messaging/groups', '/messaging/groups'], ['GET /exams/sheet', '/exams/sheet?class=10&section=A&term=Term%201'],
    ],
    admin: [
      ['GET /dashboard/overview', '/dashboard/overview'], ['GET /users/directory', '/users/directory'], ['GET /attendance', '/attendance'],
      ['GET /messaging/groups', '/messaging/groups'], ['GET /exams/pending', '/exams/pending'], ['GET /dashboard/counts', '/dashboard/counts'],
    ],
  };

  const stopAt = Date.now() + seconds * 1000;
  async function user(kind, i) {
    const list = flows[kind];
    let k = i % list.length; // stagger so users do not all hit the same route at once
    while (Date.now() < stopAt) {
      const [name, url] = list[k % list.length]; k++;
      record(`${kind}: ${name}`, await raw(tokens[kind], url));
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 800)); // reading time between taps
    }
  }
  const t0 = Date.now();
  const users = [];
  for (let i = 0; i < students; i++) users.push(user('student', i));
  for (let i = 0; i < teachers; i++) users.push(user('teacher', i));
  for (let i = 0; i < admins; i++) users.push(user('admin', i));
  await Promise.all(users);
  const elapsed = (Date.now() - t0) / 1000;

  let total = 0, errors = 0;
  console.log(`\n${students} students + ${teachers} teachers + ${admins} office users for ${seconds}s\n`);
  console.log('route'.padEnd(46), 'n'.padStart(5), 'p50'.padStart(7), 'p95'.padStart(7), 'max'.padStart(7), 'errors'.padStart(7));
  for (const [name, s] of [...stats].sort((a, b) => pct(b[1].ms, 0.95) - pct(a[1].ms, 0.95))) {
    total += s.n; errors += s.errors;
    console.log(name.padEnd(46), String(s.n).padStart(5), String(Math.round(pct(s.ms, 0.5))).padStart(7), String(Math.round(pct(s.ms, 0.95))).padStart(7), String(Math.round(Math.max(...s.ms))).padStart(7), String(s.errors).padStart(7));
  }
  console.log(`\n${total} requests in ${elapsed.toFixed(0)}s = ${(total / elapsed).toFixed(1)} req/s, ${errors} errors`);
  process.exit(errors > total * 0.01 ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
