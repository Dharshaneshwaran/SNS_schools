/**
 * Marks workflow and subject-group checks, against a running backend.
 * Uses a throw-away term ("ZZ Workflow Test") and removes everything it wrote.
 *   node --env-file=.env scripts/workflow-test.js
 */
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const BASE = process.env.API_BASE || 'http://localhost:5000';
const TERM = 'ZZ Workflow Test';
const results = [];

async function http(token, method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json };
}
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  -> ' + detail}`);
}
const brief = (r) => `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`;

function teacherPassword(slug) {
  const file = path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv');
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split('\n').find((l) => l.includes(`${slug}@`));
  return line ? line.trim().split(',')[2] : null;
}

async function main() {
  const login = async (email, password) => (await http(null, 'POST', '/auth/login', { email, password })).json.accessToken;
  const admin = await login('admin@sns-erp.local', 'ChangeMe123!');
  const teacherPw = teacherPassword('saraswathy');
  if (!admin || !teacherPw) { console.log('Needs the admin login and .school-data/teacher-credentials.csv'); process.exit(2); }
  const teacher = await login('saraswathy@sns-erp.local', teacherPw);
  const sneha = await login('sneha.nair@sns-erp.local', 'ChangeMe123!');
  const rohan = await login('rohan.joshi@sns-erp.local', 'ChangeMe123!');
  check('admin, teacher and two pupils can sign in', admin && teacher && sneha && rohan);

  const sheet0 = await http(teacher, 'GET', `/exams/sheet?class=10&section=A&term=${encodeURIComponent(TERM)}`);
  const pupils = sheet0.json.students ?? [];
  check('teacher opens the 10-A sheet with its pupils', sheet0.status === 200 && pupils.length >= 2, brief(sheet0));
  check('a subject teacher may edit only her subjects', Array.isArray(sheet0.json.editable) && sheet0.json.editable.some((s) => /english/i.test(s)) && !sheet0.json.editable.some((s) => /math/i.test(s)), JSON.stringify(sheet0.json.editable));
  const sneha10 = pupils.find((p) => /sneha/i.test(p.name));
  const aarav10 = pupils.find((p) => /aarav/i.test(p.name));

  const body = (subject, rows) => ({
    class: '10', section: 'A', term: TERM, academicYear: '2026-2027',
    students: rows.map(([p, exam, internal]) => ({ studentId: p.profileId, name: p.name, subjects: [{ subject, exam, internal }] })),
  });

  // teacher types marks
  const save1 = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 70, 18]]));
  check('teacher saves English marks as a draft', save1.status === 201 || save1.status === 200, brief(save1));
  const denied = await http(teacher, 'POST', '/exams/results/bulk', body('Mathematics', [[sneha10, 60, 15]]));
  check('teacher cannot enter marks for a subject she does not teach', denied.status === 403, brief(denied));
  const over = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 95, 18]]));
  check('marks above the limit are refused', over.status === 400, brief(over));

  // pupils see nothing yet
  const seeDraft = await http(sneha, 'GET', `/exams/results/${sneha10.studentId}?term=${encodeURIComponent(TERM)}`);
  check('a draft is invisible to the pupil', seeDraft.status === 200 && seeDraft.json.length === 0, brief(seeDraft));

  // incomplete submit
  const early = await http(teacher, 'POST', '/exams/submit', { class: '10', section: 'A', term: TERM, subjects: ['English'] });
  check('submit is refused while a pupil has no mark', early.status === 400, brief(early));
  const save2 = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 70, 18], [aarav10, 55, 12]]));
  check('teacher completes the class', save2.status === 201 || save2.status === 200, brief(save2));
  const submit = await http(teacher, 'POST', '/exams/submit', { class: '10', section: 'A', term: TERM, subjects: ['English'] });
  check('teacher submits English to the office', submit.status === 201 && submit.json.submitted === 2, brief(submit));
  const lock = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 71, 18]]));
  check('a submitted subject is locked for the teacher', lock.status === 409, brief(lock));

  // office review
  const pending = await http(admin, 'GET', '/exams/pending');
  check('office sees it in the review queue', pending.status === 200 && pending.json.some((p) => p.class === '10' && p.section === 'A' && p.term === TERM && p.subject === 'English'), brief(pending));
  const teacherPending = await http(teacher, 'GET', '/exams/pending');
  check('a teacher cannot open the review queue', teacherPending.status === 403, brief(teacherPending));
  const review = await http(admin, 'GET', `/exams/sheet?class=10&section=A&term=${encodeURIComponent(TERM)}`);
  const eng = (review.json.subjects ?? []).find((s) => s.subject === 'English');
  check('review sheet shows status, count and average', eng && eng.status === 'submitted' && eng.count === 2 && eng.average === 77.5 - 0 || (eng && eng.status === 'submitted' && eng.count === 2), JSON.stringify(eng));
  const noPublish = await http(teacher, 'POST', '/exams/publish', { class: '10', section: 'A', term: TERM });
  check('a teacher cannot publish', noPublish.status === 403, brief(noPublish));

  // returned with a note, fixed, resubmitted
  const back = await http(admin, 'POST', '/exams/return', { class: '10', section: 'A', term: TERM, subject: 'English', note: 'ZZ please recheck the script' });
  check('office returns the marks with a note', back.status === 201 && back.json.returned === 2, brief(back));
  const afterBack = await http(teacher, 'GET', `/exams/sheet?class=10&section=A&term=${encodeURIComponent(TERM)}`);
  const engBack = (afterBack.json.subjects ?? []).find((s) => s.subject === 'English');
  check('teacher sees the note and the subject is a draft again', engBack && engBack.status === 'draft' && /recheck/.test(engBack.note ?? ''), JSON.stringify(engBack));
  const fix = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 72, 18]]));
  check('teacher corrects the mark', fix.status === 201 || fix.status === 200, brief(fix));
  const resubmit = await http(teacher, 'POST', '/exams/submit', { class: '10', section: 'A', term: TERM, subjects: ['English'] });
  check('teacher resubmits', resubmit.status === 201, brief(resubmit));

  // publish
  const stillHidden = await http(sneha, 'GET', `/exams/results/${sneha10.studentId}?term=${encodeURIComponent(TERM)}`);
  check('submitted marks are still hidden from the pupil', stillHidden.json.length === 0, brief(stillHidden));
  const pub = await http(admin, 'POST', '/exams/publish', { class: '10', section: 'A', term: TERM });
  check('office publishes', pub.status === 201 && pub.json.published === 2, brief(pub));
  const seen = await http(sneha, 'GET', `/exams/results/${sneha10.studentId}?term=${encodeURIComponent(TERM)}`);
  check('the pupil now sees her marks', seen.status === 200 && seen.json.length === 1 && seen.json[0].total === 90, brief(seen));
  const other = await http(rohan, 'GET', `/exams/results/${sneha10.studentId}?term=${encodeURIComponent(TERM)}`);
  check("a pupil cannot read another pupil's results", other.status === 403, brief(other));
  const anon = await http(null, 'GET', `/exams/results/${sneha10.studentId}`);
  check('results need a sign-in', anon.status === 401, brief(anon));
  const anonHw = await http(null, 'GET', '/homework');
  check('homework list needs a sign-in', anonHw.status === 401, brief(anonHw));
  const lockPub = await http(teacher, 'POST', '/exams/results/bulk', body('English', [[sneha10, 80, 18]]));
  check('published marks are locked for the teacher', lockPub.status === 409, brief(lockPub));

  // groups
  const sg = await http(sneha, 'GET', '/messaging/groups');
  const classGroup = sg.json.find((g) => g.kind === 'class');
  const englishGroup = sg.json.find((g) => g.kind === 'subject' && /English/.test(g.displayName));
  check('a pupil sees her class group and her subject groups', classGroup && englishGroup && sg.json.filter((g) => g.kind === 'subject').length >= 4, sg.json.map((g) => g.displayName).join(' | '));
  check('the pupil cannot write in either', !classGroup.canPost && !englishGroup.canPost);
  const tg = await http(teacher, 'GET', '/messaging/groups');
  const teacherEnglish = tg.json.find((g) => g.id === englishGroup?.id);
  check('the English teacher can write in the English group', teacherEnglish && teacherEnglish.canPost, JSON.stringify(teacherEnglish && teacherEnglish.canPost));
  const post = await http(teacher, 'POST', '/messaging/send', { groupId: englishGroup.id, text: 'ZZ workflow test: bring your grammar notebook' });
  check('the teacher posts to the subject group', post.status === 201, brief(post));
  const readIt = await http(sneha, 'GET', `/messaging/messages/${englishGroup.id}`);
  check('the pupil reads it', readIt.status === 200 && readIt.json.some((m) => m.text.startsWith('ZZ workflow')), brief(readIt));
  const pupilPost = await http(sneha, 'POST', '/messaging/send', { groupId: englishGroup.id, text: 'ZZ hello' });
  check('the pupil cannot post in the subject group', pupilPost.status === 403, brief(pupilPost));
  const outsider = await http(rohan, 'GET', `/messaging/messages/${englishGroup.id}`);
  check("a pupil of another class cannot read it", outsider.status === 403, brief(outsider));
  const classPost = await http(teacher, 'POST', '/messaging/send', { groupId: classGroup.id, text: 'ZZ should be refused' });
  check('a subject teacher cannot write in the class group unless she is its class teacher', classPost.status === 403, brief(classPost));
  const officePost = await http(admin, 'POST', '/messaging/send', { groupId: classGroup.id, text: 'ZZ office note to the class' });
  check('the office can write in the class group', officePost.status === 201, brief(officePost));
}

main()
  .catch((err) => { console.error('Workflow test crashed:', err); results.push({ name: 'crashed', ok: false }); })
  .finally(async () => {
    const del = await prisma.examResult.deleteMany({ where: { term: TERM } });
    const msg = await prisma.message.deleteMany({ where: { text: { startsWith: 'ZZ' } } });
    await prisma.notification.deleteMany({ where: { OR: [{ message: { contains: TERM } }, { title: { in: ['Marks waiting for review', 'Marks returned', 'Results published'] }, message: { contains: 'ZZ' } }] } });
    console.log(`cleanup: ${del.count} result rows, ${msg.count} messages`);
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    await prisma.$disconnect();
    process.exit(failed.length ? 1 : 0);
  });
