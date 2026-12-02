/** Who sees which classes: the office, a class teacher, a subject teacher and a wing coordinator. Cleans up after itself. */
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
const creds = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv'), 'utf8').trim().split('\n').slice(1).map((l) => { const [name, email, pw] = l.split(','); return [email.split('@')[0].toLowerCase(), { email, pw }]; }));
const login = async (email, pw) => (await http(null, 'POST', '/auth/login', { email, password: pw })).json;
const labelsOf = (a) => Object.keys(a.studentsAttendance).sort();

(async () => {
  const admin = (await login('admin@sns-erp.local', 'ChangeMe123!')).accessToken;
  const pupil = await login('sneha.nair@sns-erp.local', 'ChangeMe123!');
  const full = (await http(admin, 'GET', '/attendance')).json;
  ok('the office sees every class', labelsOf(full).length >= 35 && full.scope?.all === true, String(labelsOf(full).length));
  ok('a pupil cannot read the school attendance list', (await http(pupil.accessToken, 'GET', '/attendance')).status === 403);

  // Wing coordinators are linked in Academic Structure
  const wings = await prisma.wing.findMany({ where: { coordinatorId: { not: null } }, select: { name: true, coordinator: { select: { id: true, name: true, email: true } }, classes: { select: { code: true, sections: { select: { name: true } } } } } });
  const byPerson = new Map();
  for (const w of wings) {
    const e = byPerson.get(w.coordinator.id) ?? { person: w.coordinator, labels: new Set(), wings: [] };
    w.classes.forEach((c) => c.sections.forEach((s) => e.labels.add(`${c.code}-${s.name}`)));
    e.wings.push(w.name); byPerson.set(w.coordinator.id, e);
  }
  let checkedCoordinator = false;
  for (const { person, labels, wings: names } of byPerson.values()) {
    const c = creds[person.email.split('@')[0].toLowerCase()];
    if (!c) continue;
    const tok = (await login(c.email, c.pw)).accessToken;
    const a = (await http(tok, 'GET', '/attendance')).json;
    const seen = labelsOf(a);
    const own = [...labels].sort();
    ok(`${person.name} (coordinator of ${names.join(' and ')}) sees every class of her wing`, own.every((l) => seen.includes(l)), `missing ${own.filter((l) => !seen.includes(l)).join(',')}`);
    ok(`${person.name} is marked as a coordinator`, a.scope?.coordinator === true);
    ok(`${person.name} cannot read staff attendance`, a.teachers.length === 0);
    const hw = await http(tok, 'GET', '/homework');
    ok(`${person.name} reads only homework of her classes`, Array.isArray(hw.json) && hw.json.every((h) => seen.some((l) => l.toLowerCase() === `${h.class}-${h.section}`.toLowerCase())), `rows ${hw.json.length}`);
    checkedCoordinator = true;
  }
  ok('at least one wing coordinator could be tested', checkedCoordinator);

  // A subject teacher sees only what she takes; a class teacher her own class
  const sara = creds.saraswathy; const saraTok = (await login(sara.email, sara.pw)).accessToken;
  const taught = (await http(saraTok, 'GET', '/timetable/mine')).json.map((e) => `${e.class}-${e.section}`);
  const a2 = (await http(saraTok, 'GET', '/attendance')).json;
  const seen2 = labelsOf(a2);
  ok('a teacher sees only classes she takes (or her own class)', seen2.length > 0 && seen2.length < labelsOf(full).length && seen2.every((l) => taught.includes(l) || a2.scope.classTeacherOf.includes(l)), `${seen2.length} classes`);
  ok('her totals are for her classes only', a2.summary.present + a2.summary.onLeave <= Object.values(a2.studentsAttendance).flat().length);
  const otherClass = labelsOf(full).find((l) => !seen2.includes(l));
  ok('a teacher cannot mark a class outside her scope', otherClass && (await http(saraTok, 'POST', '/attendance/mark', { date: new Date().toISOString().slice(0, 10), class: otherClass.split('-')[0], section: otherClass.split('-')[1], records: [{ studentId: 'ZZ-none', status: 'P' }] })).status === 403, otherClass);
  const classTeacherRow = await prisma.classSection.findFirst({ where: { classTeacherId: { not: null } }, select: { name: true, class: { select: { code: true } }, classTeacher: { select: { email: true } } } });
  if (classTeacherRow && creds[classTeacherRow.classTeacher.email.split('@')[0].toLowerCase()]) {
    const c = creds[classTeacherRow.classTeacher.email.split('@')[0].toLowerCase()];
    const tok = (await login(c.email, c.pw)).accessToken;
    const a = (await http(tok, 'GET', '/attendance')).json;
    ok(`the class teacher of ${classTeacherRow.class.code}-${classTeacherRow.name} sees that class`, labelsOf(a).includes(`${classTeacherRow.class.code}-${classTeacherRow.name}`) && a.scope.classTeacherOf.length >= 1);
  }

  // Leave requests: a coordinator answers for her wing, other teachers cannot
  const reason = 'ZZ scope test';
  const leave = await http(pupil.accessToken, 'POST', '/leaves', { studentName: 'ZZ Scope Pupil', class: '10', section: 'A', startDate: '2031-01-05', endDate: '2031-01-05', reason });
  ok('a pupil can apply for leave', leave.status === 201, JSON.stringify(leave.json).slice(0, 120));
  const id = leave.json.id;
  const notMine = await http(saraTok, 'PATCH', `/leaves/${id}`, { status: 'rejected' });
  ok('a teacher who is not the coordinator cannot answer a leave request', notMine.status === 403, String(notMine.status));
  const sindhu = creds.sindhu;
  if (sindhu && id) {
    const sTok = (await login(sindhu.email, sindhu.pw)).accessToken;
    const list = await http(sTok, 'GET', '/leaves');
    ok('the coordinator sees the leave request of her wing', Array.isArray(list.json) && list.json.some((l) => l.id === id));
    const saraList = await http(saraTok, 'GET', '/leaves');
    const answered = await http(sTok, 'PATCH', `/leaves/${id}`, { status: 'rejected', adminNote: 'ZZ test' });
    ok('the coordinator can answer it', answered.status === 200, String(answered.status));
  }

  // clean up
  await prisma.leaveApplication.deleteMany({ where: { reason } });
  await prisma.attendance.deleteMany({ where: { OR: [{ date: '2031-01-05' }, { studentId: 'ZZ-none' }] } });
  await prisma.notification.deleteMany({ where: { OR: [{ message: { contains: 'ZZ' } }, { title: { contains: 'ZZ' } }] } });
  await prisma.$disconnect();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(2); });
