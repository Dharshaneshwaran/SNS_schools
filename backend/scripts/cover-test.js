/** A substitution shows up in the class timetable, the substitute's own timetable and the pupils' timetable. Cleans up after itself. */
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
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const creds = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv'), 'utf8').trim().split('\n').slice(1).map((l) => { const [name, email, pw] = l.split(','); return [email.split('@')[0].toLowerCase(), { email, pw }]; }));
const login = async (email, pw) => (await http(null, 'POST', '/auth/login', { email, password: pw })).json;

(async () => {
  const admin = (await login('admin@sns-erp.local', 'ChangeMe123!')).accessToken;
  const pupil = (await login('sneha.nair@sns-erp.local', 'ChangeMe123!')).accessToken;
  const absent = await prisma.user.findFirst({ where: { email: { startsWith: 'saraswathy@' } } });
  const slot = await prisma.timetableEntry.findFirst({ where: { teacherId: absent.id, class: '10', section: 'A' }, orderBy: [{ day: 'asc' }, { period: 'asc' }] });
  // the date of that weekday in the current school week
  const today = new Date(); const dow = (today.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - dow));
  const date = new Date(monday.getTime() + DAYS.indexOf(slot.day) * 86400000).toISOString().slice(0, 10);
  // a colleague who is free at that period
  const busy = (await prisma.timetableEntry.findMany({ where: { day: slot.day, period: slot.period }, select: { teacherId: true } })).map((x) => x.teacherId);
  const sub = await prisma.user.findFirst({ where: { role: 'teacher', status: 'active', id: { notIn: busy }, name: { not: { startsWith: 'ZZ' } } } });
  console.log(`cover: ${absent.name} absent ${slot.day} period ${slot.period} (${date}), ${sub.name} covers 10-A ${slot.subject}`);

  const made = await http(admin, 'POST', '/substitutions', { date, period: slot.period, absentTeacherId: absent.id, substituteTeacherId: sub.id, notes: 'ZZ cover test' });
  ok('the substitution is saved', made.status === 201, JSON.stringify(made.json).slice(0, 160));
  try {
    const cls = (await http(admin, 'GET', '/timetable?class=10-A')).json;
    const cell = cls.schedule.find((d) => d.day === slot.day).periods.find((p) => p.period === slot.period && p.teacherId === absent.id);
    ok('the class timetable shows the substitute instead of the absent teacher', cell && /\(cover\)/.test(cell.teacher) && cell.teacher.includes(sub.name), JSON.stringify(cell?.teacher));
    ok('the slot is marked as covered', cell?.cover?.kind === 'covered' && cell.cover.by === sub.name);

    const theirs = (await http(admin, 'GET', `/timetable?teacher=${sub.id}`)).json;
    const day = theirs.schedule.find((d) => d.day === slot.day);
    const extra = day.periods.find((p) => p.period === slot.period && p.cover?.kind === 'covering');
    ok('the substitute\'s week shows the period she covers', Boolean(extra), JSON.stringify(day.periods.map((p) => p.period + ':' + (p.cover?.kind ?? '-'))));
    ok('the cover names the class', extra?.grade === '10-A');

    const subTok = (await login(creds[sub.email.split('@')[0].toLowerCase()]?.email ?? '', creds[sub.email.split('@')[0].toLowerCase()]?.pw ?? '')).accessToken;
    if (subTok) {
      const mine = (await http(subTok, 'GET', '/timetable/mine')).json;
      ok('her own timetable (phone and web) lists it', mine.some((e) => e.day === slot.day && e.period === slot.period && /cover for/i.test(e.subject)));
    }
    const stud = (await http(pupil, 'GET', '/timetable/student?class=10&section=A')).json;
    const row = stud.find((e) => e.day === slot.day && e.period === slot.period && e.teacherId === absent.id);
    ok('the pupils\' timetable shows the substitute', row && /cover/.test(row.teacher.name) && row.teacher.name.includes(sub.name), JSON.stringify(row?.teacher));
    const pupilMaster = await http(pupil, 'GET', '/timetable');
    ok('pupils and parents cannot open the master timetable', pupilMaster.status === 403, String(pupilMaster.status));
  } finally {
    await prisma.substitution.deleteMany({ where: { notes: 'ZZ cover test' } });
    await prisma.notification.deleteMany({ where: { OR: [{ message: { contains: 'ZZ' } }, { title: { contains: 'ZZ' } }] } });
  }
  const after = (await http(admin, 'GET', '/timetable?class=10-A')).json;
  const back = after.schedule.find((d) => d.day === slot.day).periods.find((p) => p.period === slot.period && p.teacherId === absent.id);
  ok('after removing the substitution the timetable is normal again', back && !back.cover && back.teacher === absent.name);
  await prisma.$disconnect();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.substitution.deleteMany({ where: { notes: 'ZZ cover test' } }).catch(() => {}); await prisma.$disconnect(); process.exit(2); });
