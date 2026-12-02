/** Exam timetable: the office builds and publishes it, parents and teachers see it once it is published. Cleans up after itself. */
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const BASE = process.env.API_BASE || 'http://localhost:5000';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c || !d ? '' : '  -> ' + d}`); };
async function http(token, method, url, body) {
  const r = await fetch(BASE + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
}
const creds = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv'), 'utf8').trim().split('\n').slice(1).map((l) => { const [n, e, p] = l.split(','); return [e.split('@')[0].toLowerCase(), { e, p }]; }));
const login = async (e, p) => (await http(null, 'POST', '/auth/login', { email: e, password: p })).json.accessToken;
const TERM = 'ZZ Test Exam';
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  const admin = await login('admin@sns-erp.local', 'ChangeMe123!');
  const sneha = await login('sneha.nair@sns-erp.local', 'ChangeMe123!'); // 10-A
  const rohan = await login('rohan.joshi@sns-erp.local', 'ChangeMe123!'); // 9-A
  const sara = await login(creds.saraswathy.e, creds.saraswathy.p); // takes 10-A
  const saraId = (await prisma.user.findFirst({ where: { email: { startsWith: 'saraswathy@' } }, select: { id: true } })).id;
  try {
    const paper = (subject, d, t, extra = {}) => ({ subject, examDate: day(d), startTime: t, duration: 120, hall: 'Hall 1', ...extra });
    const bad1 = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', sections: ['A'], entries: [paper('English', 5, '09:00'), paper('Mathematics', 5, '10:30')] });
    ok('two papers that overlap on one day are refused', bad1.status === 400 && /overlap/i.test(JSON.stringify(bad1.json)), JSON.stringify(bad1.json).slice(0, 140));
    const bad2 = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', sections: ['A'], entries: [paper('English', -2, '09:00')] });
    ok('a date that has passed is refused', bad2.status === 400 && /passed/i.test(JSON.stringify(bad2.json)), JSON.stringify(bad2.json).slice(0, 140));
    const bad3 = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', sections: ['A'], entries: [paper('English', 5, '09:00'), paper('english', 6, '09:00')] });
    ok('the same subject twice is refused', bad3.status === 400, JSON.stringify(bad3.json).slice(0, 140));
    const bad4 = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', sections: ['A'], entries: [paper('English', 5, '9am')] });
    ok('a time that is not HH:MM is refused', bad4.status === 400);

    const saved = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', sections: ['A'], entries: [paper('English', 5, '09:00', { invigilatorId: saraId }), paper('Mathematics', 6, '09:00')] });
    ok('the office saves a date sheet as a draft', saved.status === 200 && saved.json.status === 'draft' && saved.json.entries.length === 2, JSON.stringify(saved.json).slice(0, 160));
    ok('a teacher cannot save a date sheet', (await http(sara, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', entries: [paper('Hindi', 7, '09:00')] })).status === 403);
    ok('a pupil cannot save a date sheet', (await http(sneha, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '10', entries: [paper('Hindi', 7, '09:00')] })).status === 403);

    const drafted = (rows) => rows.filter((r) => r.term === TERM).length;
    ok('a draft is hidden from the pupil', drafted((await http(sneha, 'GET', '/exams/schedule/mine')).json) === 0);
    ok('a draft is hidden from the older class read too', (await http(sneha, 'GET', `/exams/schedule?class=10&section=A&term=${encodeURIComponent(TERM)}`)).json.length === 0);
    ok('a draft is hidden from teachers', drafted((await http(sara, 'GET', '/exams/schedule/mine')).json) === 0);

    // the same invigilator cannot watch two rooms at once
    const clash = await http(admin, 'PUT', '/exams/schedule/sheet', { term: TERM, class: '9', sections: ['A'], entries: [paper('English', 5, '10:00', { invigilatorId: saraId })] });
    ok('an invigilator cannot be in two rooms at the same time', clash.status === 400 && /already watching/i.test(JSON.stringify(clash.json)), JSON.stringify(clash.json).slice(0, 160));

    const pub = await http(admin, 'POST', '/exams/schedule/publish', { term: TERM, class: '10', sections: ['A'] });
    ok('publishing makes the papers visible and counts who was told', pub.status === 201 && pub.json.published === 2 && pub.json.notified >= 2, JSON.stringify(pub.json));
    const mineP = (await http(sneha, 'GET', '/exams/schedule/mine')).json.filter((r) => r.term === TERM);
    ok('the pupil now sees both papers in date order', mineP.length === 2 && mineP[0].subject === 'English' && mineP[1].subject === 'Mathematics', JSON.stringify(mineP.map((r) => r.subject)));
    ok('a pupil of another class sees nothing of it', (await http(rohan, 'GET', '/exams/schedule/mine')).json.filter((r) => r.term === TERM).length === 0);
    const mineT = (await http(sara, 'GET', '/exams/schedule/mine')).json.filter((r) => r.term === TERM);
    ok('the teacher sees them, with her own invigilation marked', mineT.length === 2 && mineT.find((r) => r.subject === 'English')?.invigilating === true && mineT.find((r) => r.subject === 'Mathematics')?.invigilating === false, JSON.stringify(mineT.map((r) => [r.subject, r.invigilating])));
    const note = (await http(sneha, 'GET', '/notifications')).json.find((n) => /Exam timetable/.test(n.title) && /ZZ Test Exam/.test(n.message));
    ok('the pupil got a notification', Boolean(note), 'none found');
    const noteT = (await http(sara, 'GET', '/notifications')).json.find((n) => /Exam timetable/.test(n.title) && /ZZ Test Exam/.test(n.message));
    ok('the teacher got a notification', Boolean(noteT), 'none found');
    ok('publishing twice is refused', (await http(admin, 'POST', '/exams/schedule/publish', { term: TERM, class: '10', sections: ['A'] })).status === 400);
    const sheet = (await http(admin, 'GET', `/exams/schedule/sheet?class=10&term=${encodeURIComponent(TERM)}`)).json;
    ok('the sheet reports published', sheet.status === 'published', sheet.status);
  } finally {
    await prisma.examSchedule.deleteMany({ where: { term: TERM } });
    await prisma.notification.deleteMany({ where: { OR: [{ message: { contains: 'ZZ' } }, { title: { contains: 'ZZ' } }] } });
    await prisma.$disconnect();
  }
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.examSchedule.deleteMany({ where: { term: TERM } }).catch(() => {}); await prisma.$disconnect(); process.exit(2); });
