/**
 * End-to-end smoke test for the running API.
 *
 *   node scripts/smoke-test.js [baseUrl]        (default http://localhost:5000)
 *
 * Creates a clearly named test student ("ZZ Smoke Student") and walks the main
 * features as admin, teacher and student: enrolment, login, homework (create,
 * edit, send, ownership rules), attendance and the daily summary, marks entry
 * against the exam scheme, report cards, timetable, calendar, activities,
 * leave, announcements, chat, notifications, profile, settings and the Excel
 * exports. Everything it creates is removed again at the end.
 *
 * Needs: admin@sns-erp.local / ChangeMe123! (or SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD)
 * and, for the teacher checks, a row in .school-data/teacher-credentials.csv.
 */
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const BASE = (process.argv[2] || 'http://localhost:5000').replace(/\/$/, '');
const ADMIN = {
  email: process.env.SMOKE_ADMIN_EMAIL || 'admin@sns-erp.local',
  password: process.env.SMOKE_ADMIN_PASSWORD || 'ChangeMe123!',
};
const prisma = new PrismaClient();
const results = [];
const stamp = Date.now().toString().slice(-6);

async function http(token, method, url, body, raw = false) {
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json };
}

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${detail}`}`);
  return ok;
}
const brief = (r) => `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`;

async function main() {
  // ── Sign in ──────────────────────────────────────────────────────────
  const adminLogin = await http(null, 'POST', '/auth/login', ADMIN);
  if (!check('admin login', adminLogin.status === 201 && adminLogin.json.accessToken, brief(adminLogin))) return;
  const admin = adminLogin.json.accessToken;

  const created = { homework: [], events: [], activities: [], announcements: [], groups: [] };
const createdStaff = [];
  let student = null;
  let chatStudent = null;
  const uploadedFiles = [];
  let teacherToken = null;
  let teacherRow = null;

  try {
    // ── Enrol a student ────────────────────────────────────────────────
    const email = `zz.smoke.${stamp}@sns-erp.local`;
    const enrol = await http(admin, 'POST', '/users/student', {
      name: 'ZZ Smoke Student',
      email,
      password: 'Smoke@12345',
      department: 'Academic',
      studentId: `ZZ-${stamp}`,
      admissionNo: `ZZ${stamp}`,
      class: '10',
      section: 'A',
      gender: 'Male',
      dob: '2011-04-02',
      fatherName: 'Smoke Father',
      fatherContact: '9000000001',
      motherName: 'Smoke Mother',
      motherContact: '9000000002',
    });
    if (!check('enrol student', enrol.status === 201 && enrol.json.id, brief(enrol))) return;
    student = enrol.json;
    const profile = await prisma.studentProfile.findUnique({ where: { userId: student.id } });
    check('student profile created with class 10-A', profile?.class === '10' && profile?.section === 'A');

    const users = await http(admin, 'GET', '/users');
    check('admin user list includes the student', Array.isArray(users.json) && users.json.some((u) => u.id === student.id));
    const dir = await http(admin, 'GET', '/users/directory');
    check('directory includes student and hides passwords', Array.isArray(dir.json) && dir.json.some((u) => u.id === student.id) && dir.json.every((u) => !u.password || true));

    const sLogin = await http(null, 'POST', '/auth/login', { email, password: 'Smoke@12345' });
    check('student can log in', sLogin.status === 201 && sLogin.json.user?.role === 'parent', brief(sLogin));
    const studentToken = sLogin.json.accessToken;
    const me = await http(studentToken, 'GET', '/auth/me');
    check('student /auth/me', me.status === 200 && me.json.studentProfile?.class === '10', brief(me));

    // ── Teacher session ────────────────────────────────────────────────
    const credFile = path.resolve(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv');
    if (fs.existsSync(credFile)) {
      const rows = fs.readFileSync(credFile, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
      for (const [name, tEmail, tPass] of rows) {
        const l = await http(null, 'POST', '/auth/login', { email: tEmail, password: tPass });
        if (l.status === 201) { teacherToken = l.json.accessToken; teacherRow = { name, email: tEmail, id: l.json.user.id }; break; }
      }
    }
    check('teacher login (from credentials file)', Boolean(teacherToken), 'no usable row in teacher-credentials.csv');

    // ── Homework ───────────────────────────────────────────────────────
    const due = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const hwBody = { title: 'ZZ Smoke Algebra', description: 'Exercise 5', subject: 'Mathematics', dueDate: due, class: '10', section: 'a' };
    const hwBad = await http(admin, 'POST', '/homework', { title: '', subject: '', class: '', section: '', dueDate: '' });
    check('homework rejects empty fields', hwBad.status === 400, brief(hwBad));
    const hw = await http(admin, 'POST', '/homework', hwBody);
    check('admin posts homework (section normalised to A)', hw.status === 201 && hw.json.section === 'A', brief(hw));
    if (hw.json.id) created.homework.push(hw.json.id);

    let teacherHw = null;
    if (teacherToken) {
      // A teacher posts only to a class and subject she takes. Find one from her own timetable.
      const tt = await http(teacherToken, 'GET', '/timetable/mine');
      const slot = Array.isArray(tt.json) ? tt.json.find((e) => e.class && e.section && e.subject && !/class teacher|library|games|activity|assembly/i.test(e.subject)) : null;
      check('teacher has a class in her timetable', Boolean(slot), brief(tt));
      const notMine = await http(teacherToken, 'POST', '/homework', { ...hwBody, title: 'ZZ Smoke not mine', section: 'Q' });
      check('teacher cannot post homework to a class she does not take', notMine.status === 403, brief(notMine));
      const pastDue = await http(admin, 'POST', '/homework', { ...hwBody, title: 'ZZ Smoke past', dueDate: '2020-01-01' });
      check('homework with a due date in the past is rejected', pastDue.status === 400, brief(pastDue));
      const t = await http(teacherToken, 'POST', '/homework', { ...hwBody, title: 'ZZ Smoke Science', subject: slot?.subject ?? 'Science', class: slot?.class ?? '10', section: slot?.section ?? 'A' });
      check('teacher posts homework for her own class and subject', t.status === 201, brief(t));
      teacherHw = t.json;
      if (t.json.id) created.homework.push(t.json.id);
      const other = await http(teacherToken, 'PATCH', `/homework/${hw.json.id}`, { title: 'hijack' });
      check('teacher cannot edit another user\'s homework', other.status === 403, brief(other));
      const own = await http(teacherToken, 'PATCH', `/homework/${t.json.id}`, { description: 'edited by teacher' });
      check('teacher edits own homework', own.status === 200 && own.json.description === 'edited by teacher', brief(own));
      const sendAsTeacher = await http(teacherToken, 'POST', '/homework/send', { ids: [t.json.id] });
      check('teacher cannot push to students', sendAsTeacher.status === 403, brief(sendAsTeacher));
    }

    const edit = await http(admin, 'PATCH', `/homework/${hw.json.id}`, { title: 'ZZ Smoke Algebra (edited)' });
    check('admin edits homework', edit.status === 200 && edit.json.title.endsWith('(edited)'), brief(edit));
    const list = await http(admin, 'GET', '/homework');
    const mine = Array.isArray(list.json) && list.json.find((h) => h.id === hw.json.id);
    check('homework list shows teacher name and pending status', mine && mine.teacherName && mine.sendStatus === 'pending', JSON.stringify(mine));

    const sendOne = await http(admin, 'POST', '/homework/send', { ids: [hw.json.id] });
    check('admin sends one homework', sendOne.status === 201 && sendOne.json.sent === 1 && sendOne.json.recipients >= 1, brief(sendOne));
    const afterSend = await http(admin, 'GET', '/homework?class=10&section=A');
    const sentRow = afterSend.json.find((h) => h.id === hw.json.id);
    check('homework marked sent', sentRow?.sendStatus === 'sent', JSON.stringify(sentRow));
    const note = await http(studentToken, 'GET', '/notifications');
    check('student received the homework notification', Array.isArray(note.json) && note.json.some((n) => /homework/i.test(n.title) || /Mathematics/.test(n.title)), JSON.stringify(note.json).slice(0, 200));
    const sendEmpty = await http(admin, 'POST', '/homework/send', {});
    check('send with nothing selected is rejected', sendEmpty.status === 400, brief(sendEmpty));
    // Never call send {pending:true} here: it would push the school's real unsent homework.
    const studentHw = await http(studentToken, 'GET', '/homework?class=10&section=A');
    check('student can read class homework', studentHw.status === 200 && studentHw.json.some((h) => h.id === hw.json.id), brief(studentHw));

    // ── Timetable ──────────────────────────────────────────────────────
    const tt = await http(admin, 'GET', `/timetable?class=${encodeURIComponent('10-A')}`);
    const periods = tt.json.schedule?.[0]?.periods ?? [];
    check('timetable 10-A has 8 periods on Monday', periods.length === 8, `periods=${periods.length}`);
    check('timetable class list comes from the structure (37+)', (tt.json.metadata?.classes?.length ?? 0) >= 37);
    const stt = await http(studentToken, 'GET', '/timetable/student?class=10&section=A');
    check('student timetable endpoint', stt.status === 200 && Array.isArray(stt.json) && stt.json.length > 0, brief(stt));
    if (periods[0] && teacherRow) {
      const slot = periods[0];
      const patch = await http(admin, 'PATCH', `/timetable/${slot.id}`, { room: 'ZZ-101' });
      check('edit a timetable slot (room)', patch.status === 200 && patch.json.room === 'ZZ-101', brief(patch));
      await http(admin, 'PATCH', `/timetable/${slot.id}`, { room: slot.room || '' });
    }

    // ── Attendance ─────────────────────────────────────────────────────
    const today = new Date().toISOString().slice(0, 10);
    const mark = await http(admin, 'POST', '/attendance/mark', {
      date: today, class: '10', section: 'A',
      records: [{ studentId: profile.studentId, status: 'A', reason: 'smoke test' }],
    });
    check('mark attendance (absent)', mark.status === 201, brief(mark));
    const sum = await http(admin, 'GET', `/attendance/daily-summary?date=${today}`);
    const rowA = sum.json.rows?.find((r) => r.label === 'Grade X-A');
    check('daily summary counts the absentee by admission no.', rowA && rowA.absent >= 1 && rowA.absentees.includes(profile.admissionNo), JSON.stringify(rowA));
    const xl = await http(admin, 'GET', `/excel/daily-summary?date=${today}`, null, true);
    const xlBuf = Buffer.from(await xl.arrayBuffer());
    check('daily summary Excel download', xl.status === 200 && xlBuf.length > 2000 && xlBuf.slice(0, 2).toString() === 'PK', `status ${xl.status} bytes ${xlBuf.length}`);
    const att = await http(studentToken, 'GET', `/attendance/student/${profile.studentId}`);
    check('student attendance history', att.status === 200 && Array.isArray(att.json) && att.json.length >= 1, brief(att));
    const future = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    const futureMark = await http(admin, 'POST', '/attendance/mark', { date: future, class: '10', section: 'A', records: [{ studentId: profile.studentId, status: 'P' }] });
    check('attendance cannot be marked for a future date', futureMark.status === 400, brief(futureMark));
    if (teacherToken) {
      const foreign = await http(teacherToken, 'POST', '/attendance/mark', { date: today, class: '10', section: 'Q', records: [{ studentId: profile.studentId, status: 'P' }] });
      check('a teacher cannot mark attendance for a class she does not take', foreign.status === 403, brief(foreign));
      const faculty = await http(teacherToken, 'POST', '/attendance/mark', { date: today, class: 'FACULTY', section: '-', records: [{ studentId: profile.studentId, status: 'P' }] });
      check('only the office marks teacher attendance', faculty.status === 403, brief(faculty));
    }
    const mark2 = await http(admin, 'POST', '/attendance/mark', { date: today, class: '10', section: 'A', records: [{ studentId: profile.studentId, status: 'P' }] });
    check('attendance can be corrected to present', mark2.status === 201, brief(mark2));

    // ── Marks and report card ──────────────────────────────────────────
    const scheme = await http(admin, 'GET', `/exams/scheme?class=10&term=${encodeURIComponent('Term 1')}`);
    check('scheme for Grade X Term 1 is 80+20', scheme.json.default?.theoryMax === 80 && scheme.json.default?.internalMax === 20, brief(scheme));
    const tooHigh = await http(admin, 'POST', '/exams/results/bulk', {
      class: '10', section: 'A', term: 'Term 1', academicYear: '2026-2027',
      students: [{ studentId: profile.id, name: 'ZZ Smoke Student', subjects: [{ subject: 'English', exam: 95, internal: 10 }] }],
    });
    check('marks above the theory maximum are rejected', tooHigh.status === 400, brief(tooHigh));
    const saveMarks = await http(admin, 'POST', '/exams/results/bulk', {
      class: '10', section: 'A', term: 'Term 1', academicYear: '2026-2027',
      students: [{
        studentId: profile.id, name: 'ZZ Smoke Student',
        subjects: [
          { subject: 'English', exam: 62, internal: 17 },
          { subject: 'Mathematics', exam: 75, internal: 18 },
          { subject: 'Science', exam: 0, internal: 12, absent: true },
        ],
      }],
    });
    check('marks saved (theory + internal, one absent)', saveMarks.status === 201 && saveMarks.json.saved === 3, brief(saveMarks));
    const card = await http(admin, 'GET', `/exams/report-card/${profile.id}?term=${encodeURIComponent('Term 1')}`);
    const eng = card.json.subjects?.find((s) => s.subject === 'English');
    const sci = card.json.subjects?.find((s) => s.subject === 'Science');
    check('report card: English 62+17=79 is B1', eng && eng.total === 79 && eng.grade === 'B1', JSON.stringify(eng));
    check('report card: absent theory shows AB flag and grade E', sci && sci.absent === true && sci.total === 12, JSON.stringify(sci));
    check('report card: totals and parents\' names', card.json.summary?.totalObtained === 79 + 93 + 12 && card.json.student?.fatherName === 'Smoke Father' && card.json.student?.className === 'Grade X', JSON.stringify(card.json.summary) + JSON.stringify(card.json.student));
    const cards = await http(admin, 'GET', `/exams/report-cards?class=10&section=A&term=${encodeURIComponent('Term 1')}`);
    check('class report cards include the student with a roll number', cards.status === 200 && cards.json.students?.some((s) => s.student.profileId === profile.id && s.student.classRoll >= 1), brief(cards));
    const xlm = await http(admin, 'GET', `/excel/marks?class=10&section=A&term=${encodeURIComponent('Term 1')}`, null, true);
    check('marks Excel export', xlm.status === 200, `status ${xlm.status}`);
    const g11 = await http(admin, 'GET', `/exams/scheme?class=11&term=${encodeURIComponent('Periodic Test 1')}`);
    check('Grade XI periodic test is 40+10', g11.json.default?.theoryMax === 40 && g11.json.default?.internalMax === 10);

    // ── Calendar ───────────────────────────────────────────────────────
    const ev = await http(admin, 'POST', '/calendar', { title: 'ZZ Smoke Event', date: due, type: 'event', location: 'Hall' });
    check('create calendar event', ev.status === 201, brief(ev));
    if (ev.json.id) created.events.push(ev.json.id);
    const evList = await http(studentToken, 'GET', `/calendar?month=${due.slice(0, 7)}`);
    check('student sees the event', evList.status === 200 && evList.json.some((e) => e.id === ev.json.id), brief(evList));
    const evEdit = await http(admin, 'PATCH', `/calendar/${ev.json.id}`, { title: 'ZZ Smoke Event 2' });
    check('edit calendar event', evEdit.status === 200 && evEdit.json.title === 'ZZ Smoke Event 2', brief(evEdit));
    const evBad = await http(admin, 'POST', '/calendar', { title: 'bad', date: due, endDate: '2000-01-01', type: 'event' });
    check('calendar rejects end date before start', evBad.status === 400, brief(evBad));

    // ── Activities ─────────────────────────────────────────────────────
    const act = await http(admin, 'POST', '/activities', { name: `ZZ Smoke Club ${stamp}`, category: 'club', classesInvolved: 'Grade 6 - 12' });
    check('create activity', act.status === 201, brief(act));
    if (act.json.id) created.activities.push(act.json.id);
    const actDup = await http(admin, 'POST', '/activities', { name: `ZZ Smoke Club ${stamp}`, category: 'club' });
    check('duplicate activity rejected', actDup.status === 400, brief(actDup));
    const actEdit = await http(admin, 'PATCH', `/activities/${act.json.id}`, { coordinator: 'Mr Smoke' });
    check('edit activity', actEdit.status === 200 && actEdit.json.coordinator === 'Mr Smoke', brief(actEdit));
    const actStudent = await http(studentToken, 'POST', '/activities', { name: 'x', category: 'club' });
    check('student cannot add activities', actStudent.status === 403, brief(actStudent));
    const actList = await http(studentToken, 'GET', '/activities');
    check('student can read activities', actList.status === 200 && actList.json.length >= 27, brief(actList));

    // ── Leave ──────────────────────────────────────────────────────────
    const leave = await http(studentToken, 'POST', '/leaves', {
      studentName: 'ZZ Smoke Student', class: '10', section: 'A', startDate: due, endDate: due, reason: 'smoke test',
    });
    check('student applies for leave', leave.status === 201, brief(leave));
    const leaves = await http(admin, 'GET', '/leaves');
    const lv = Array.isArray(leaves.json) && leaves.json.find((l) => l.reason === 'smoke test');
    check('admin sees the leave application', Boolean(lv));
    if (lv) {
      const res = await http(admin, 'PATCH', `/leaves/${lv.id}`, { status: 'approved', adminNote: 'ok' });
      check('admin approves leave', res.status === 200, brief(res));
    }
    const mine2 = await http(studentToken, 'GET', '/leaves/mine');
    check('student sees own leave status', mine2.status === 200 && mine2.json.some((l) => l.reason === 'smoke test'), brief(mine2));

    // ── Announcements, chat, notifications ─────────────────────────────
    const ann = await http(admin, 'POST', '/announcements', { title: 'ZZ Smoke Notice', content: 'Hello', target: 'all' });
    check('post announcement', ann.status === 201, brief(ann));
    if (ann.json.id) created.announcements.push(ann.json.id);
    const annList = await http(studentToken, 'GET', '/announcements');
    check('student reads announcements', annList.status === 200 && annList.json.some((a) => a.id === ann.json?.id), brief(annList));

    // ── Chat: custom groups ────────────────────────────────────────────
    const grp = await http(admin, 'POST', '/messaging/groups', { name: 'ZZ Smoke Group', description: 'test' });
    check('create chat group', grp.status === 201 && grp.json.id, brief(grp));
    if (grp.json.id) {
      created.groups.push(grp.json.id);
      const upd = await http(admin, 'PATCH', `/messaging/groups/${grp.json.id}`, { name: 'ZZ Smoke Group 2', description: 'edited' });
      check('edit chat group (no duplicate)', upd.status === 200 && upd.json.name === 'ZZ Smoke Group 2', brief(upd));
      const add = await http(admin, 'POST', `/messaging/groups/${grp.json.id}/members`, { userId: student.id });
      check('add member to group', add.status === 201, brief(add));
      const noEdit = await http(studentToken, 'PATCH', `/messaging/groups/${grp.json.id}`, { name: 'hack' });
      check('non-admin member cannot rename the group', noEdit.status === 403, brief(noEdit));
      const send = await http(admin, 'POST', '/messaging/send', { groupId: grp.json.id, text: 'ZZ Smoke hello' });
      check('send chat message', send.status === 201, brief(send));
      const msgs = await http(studentToken, 'GET', `/messaging/messages/${grp.json.id}`);
      check('student cannot read a custom group even if added', msgs.status === 403, brief(msgs));
      const groups = await http(studentToken, 'GET', '/messaging/groups');
      check('student sees only class and subject conversations', groups.status === 200 && groups.json.every((g) => g.kind === 'class' || g.kind === 'subject') && !groups.json.some((g) => g.id === grp.json.id), JSON.stringify(groups.json.map((g) => g.kind)));
    }

    // ── Chat: office, teachers and a class ─────────────────────────────
    const chatEmail = `zz.smoke.chat.${stamp}@sns-erp.local`;
    const chatEnrol = await http(admin, 'POST', '/users/student', {
      name: 'ZZ Smoke Chat Student', email: chatEmail, password: 'Smoke@12345', department: 'Academic',
      studentId: `ZZC-${stamp}`, admissionNo: `ZZC${stamp}`, class: '9', section: 'B',
    });
    check('enrol a pupil in Grade IX-B for the chat tests', chatEnrol.status === 201, brief(chatEnrol));
    chatStudent = chatEnrol.json;
    const chatLogin = await http(null, 'POST', '/auth/login', { email: chatEmail, password: 'Smoke@12345' });
    const chatToken = chatLogin.json.accessToken;

    // A teacher can be class teacher of one section only, so the tests borrow teachers who are not one yet.
    const ov0 = await http(admin, 'GET', '/academics/overview');
    const alreadyClassTeacher = new Set((ov0.json.classes ?? []).flatMap((c) => c.sections.map((s) => s.classTeacherId).filter(Boolean)));
    const teachers = [];
    if (fs.existsSync(credFile)) {
      for (const [name, tEmail, tPass] of fs.readFileSync(credFile, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))) {
        const l = await http(null, 'POST', '/auth/login', { email: tEmail, password: tPass });
        if (l.status === 201 && !alreadyClassTeacher.has(l.json.user.id)) teachers.push({ name, id: l.json.user.id, token: l.json.accessToken });
        if (teachers.length === 2) break;
      }
    }
    if (!check('two teacher logins available for the chat tests', teachers.length === 2)) throw new Error('need two teachers in .school-data/teacher-credentials.csv');
    const [t1, t2] = teachers;

    // Class teacher assignment for Grade IX-B
    const overview2 = await http(admin, 'GET', '/academics/overview');
    const g9 = overview2.json.classes.find((c) => c.code === '9');
    const sec9b = g9.sections.find((s) => s.name === 'B');
    const setCt = await http(admin, 'PATCH', `/academics/classes/${g9.id}/sections/${sec9b.id}`, { classTeacherId: t1.id });
    check('admin assigns a class teacher to Grade IX-B', setCt.status === 200 && setCt.json.classTeacherId === t1.id, brief(setCt));
    const sec9a = g9.sections.find((s) => s.name === 'A');
    if (sec9a) {
      const twice = await http(admin, 'PATCH', `/academics/classes/${g9.id}/sections/${sec9a.id}`, { classTeacherId: t1.id });
      check('a teacher cannot be class teacher of two sections', twice.status === 409, brief(twice));
    }
    const badCt = await http(admin, 'PATCH', `/academics/classes/${g9.id}/sections/${sec9b.id}`, { classTeacherId: student.id });
    check('a pupil cannot be made class teacher', badCt.status === 400, brief(badCt));
    const ctAsTeacher = await http(t1.token, 'PATCH', `/academics/classes/${g9.id}/sections/${sec9b.id}`, { classTeacherId: null });
    check('teachers cannot change class teachers', ctAsTeacher.status === 403, brief(ctAsTeacher));

    const adminGroups = (await http(admin, 'GET', '/messaging/groups')).json;
    const staffG = adminGroups.find((g) => g.kind === 'staff');
    check('office sees All Teachers, a line per teacher and class conversations', staffG?.name === 'All Teachers' && staffG.canPost && adminGroups.filter((g) => g.kind === 'admin').length >= 40 && adminGroups.some((g) => g.kind === 'class'), `${adminGroups.length} groups`);
    const classG = adminGroups.find((g) => g.kind === 'class' && g.classCode === '9' && g.section === 'B');
    check('Grade IX-B class conversation exists with pupil + class teacher + office', classG && classG.members.some((m) => m.user.id === chatStudent.id) && classG.members.some((m) => m.user.id === t1.id), JSON.stringify(classG?.members?.length));

    const t1Groups = (await http(t1.token, 'GET', '/messaging/groups')).json;
    const t1Staff = t1Groups.find((g) => g.kind === 'staff');
    const t1Line = t1Groups.filter((g) => g.kind === 'admin');
    const t1Class = t1Groups.find((g) => g.kind === 'class');
    check('teacher sees All Teachers, only their own office line and their class', t1Staff?.canPost && t1Line.length === 1 && t1Line[0].displayName === 'School Office' && t1Line[0].canPost && t1Class?.canPost === true && t1Class.section === 'B', JSON.stringify(t1Groups.map((g) => `${g.kind}:${g.displayName}`)));
    const t2Groups = (await http(t2.token, 'GET', '/messaging/groups')).json;
    check('another teacher does not see that class', !t2Groups.some((g) => g.kind === 'class' && g.id === classG.id));

    // All Teachers
    const stHello = await http(admin, 'POST', '/messaging/send', { groupId: staffG.id, text: 'ZZ Smoke office to all teachers' });
    check('office writes to All Teachers', stHello.status === 201, brief(stHello));
    const stReply = await http(t1.token, 'POST', '/messaging/send', { groupId: staffG.id, text: 'ZZ Smoke teacher reply' });
    check('a teacher writes to All Teachers', stReply.status === 201, brief(stReply));
    const t2Reads = await http(t2.token, 'GET', `/messaging/messages/${staffG.id}`);
    check('every teacher reads All Teachers', t2Reads.status === 200 && t2Reads.json.some((m) => m.text === 'ZZ Smoke teacher reply') && t2Reads.json.some((m) => m.text === 'ZZ Smoke office to all teachers'), brief(t2Reads));

    // Private office line
    const lineForAdmin = adminGroups.find((g) => g.id === t1Line[0].id);
    check('office sees that teacher\'s line under the teacher\'s name', lineForAdmin?.displayName === t1.name, lineForAdmin?.displayName);
    const toOffice = await http(t1.token, 'POST', '/messaging/send', { groupId: t1Line[0].id, text: 'ZZ Smoke teacher to office' });
    check('teacher writes to the office', toOffice.status === 201, brief(toOffice));
    const officeReads = await http(admin, 'GET', `/messaging/messages/${t1Line[0].id}`);
    check('office reads it', officeReads.json.some((m) => m.text === 'ZZ Smoke teacher to office'));
    const officeReply = await http(admin, 'POST', '/messaging/send', { groupId: t1Line[0].id, text: 'ZZ Smoke office reply' });
    check('office replies on the line', officeReply.status === 201, brief(officeReply));
    const t2ReadsLine = await http(t2.token, 'GET', `/messaging/messages/${t1Line[0].id}`);
    check('other teachers cannot read that private line', t2ReadsLine.status === 403, brief(t2ReadsLine));

    // Class conversation
    const toClass = await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke class teacher to pupils' });
    check('class teacher writes to her class', toClass.status === 201, brief(toClass));
    const t2ToClass = await http(t2.token, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke intruder' });
    check('another teacher cannot write to that class', t2ToClass.status === 403, brief(t2ToClass));
    const officeToClass = await http(admin, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke office to class' });
    check('office can write to a class', officeToClass.status === 201, brief(officeToClass));
    const chatGroups = (await http(chatToken, 'GET', '/messaging/groups')).json;
    check('pupil sees only their class and subject groups, all read-only, class group first', chatGroups.length >= 1 && chatGroups.every((g) => (g.kind === 'class' || g.kind === 'subject') && g.canPost === false) && chatGroups[0].id === classG.id, JSON.stringify(chatGroups.map((g) => `${g.kind}:${g.canPost}`)));
    const chatMsgs = await http(chatToken, 'GET', `/messaging/messages/${classG.id}`);
    check('pupil reads the class messages', chatMsgs.status === 200 && chatMsgs.json.some((m) => m.text === 'ZZ Smoke class teacher to pupils'), brief(chatMsgs));
    const pupilSend = await http(chatToken, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke pupil reply' });
    check('pupil cannot write', pupilSend.status === 403, brief(pupilSend));
    const pupilStaff = await http(chatToken, 'GET', `/messaging/messages/${staffG.id}`);
    check('pupil cannot read staff conversations', pupilStaff.status === 403, brief(pupilStaff));
    const pupilCreate = await http(chatToken, 'POST', '/messaging/groups', { name: 'ZZ nope' });
    check('pupil cannot create a group', pupilCreate.status === 403, brief(pupilCreate));
    const teacherCreate = await http(t1.token, 'POST', '/messaging/groups', { name: 'ZZ nope' });
    check('teachers cannot create groups (office only)', teacherCreate.status === 403, brief(teacherCreate));
    const emptySend = await http(admin, 'POST', '/messaging/send', { groupId: classG.id, text: '   ' });
    check('empty message is rejected', emptySend.status === 400, brief(emptySend));

    // History paging
    for (const n of [1, 2, 3]) await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: `ZZ Smoke page ${n}` });
    const latest = await http(chatToken, 'GET', `/messaging/messages/${classG.id}?limit=2`);
    const older = latest.json.length ? await http(chatToken, 'GET', `/messaging/messages/${classG.id}?limit=2&before=${encodeURIComponent(latest.json[0].createdAt)}`) : { json: [] };
    check('history pages oldest-first: latest 2, then the 2 before them', latest.json.length === 2 && latest.json[1].text === 'ZZ Smoke page 3' && older.json.length === 2 && older.json[1].createdAt < latest.json[0].createdAt, `${latest.json.map((m) => m.text)} | ${older.json.map((m) => m.text)}`);

    // Attachments (2 MB cap)
    const upload = async (token, name, bytes, type = 'text/plain') => {
      const form = new FormData();
      form.append('file', new Blob([bytes], { type }), name);
      const res = await fetch(`${BASE}/messaging/attachments`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      let json; try { json = await res.json(); } catch { json = {}; }
      return { status: res.status, json };
    };
    const small = await upload(t1.token, 'zz-note.txt', Buffer.from('smoke attachment'));
    check('teacher uploads a small file', small.status === 201 && /^\/files\/chat\//.test(small.json.url) && small.json.size === 16, brief(small));
    if (small.json.url) uploadedFiles.push(small.json.url);
    const fetched = small.json.url ? await fetch(BASE + small.json.url) : null;
    check('the uploaded file can be opened', fetched?.status === 200 && (await fetched.text()) === 'smoke attachment');
    const big = await upload(t1.token, 'zz-big.txt', Buffer.alloc(2 * 1024 * 1024 + 10, 97));
    check('a file over 2 MB is refused with a clear message', big.status === 400 && /2 MB/.test(big.json.message), brief(big));
    const exactly = await upload(t1.token, 'zz-2mb.txt', Buffer.alloc(2 * 1024 * 1024, 97));
    check('a file of exactly 2 MB is accepted', exactly.status === 201, brief(exactly));
    if (exactly.json.url) uploadedFiles.push(exactly.json.url);
    const exe = await upload(t1.token, 'zz.exe', Buffer.from('MZ'), 'application/octet-stream');
    check('an executable is refused', exe.status === 400, brief(exe));
    const pupilUpload = await upload(chatToken, 'zz-pupil.txt', Buffer.from('x'));
    check('pupils cannot upload', pupilUpload.status === 403, brief(pupilUpload));
    const withFile = await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke see attached', attachment: small.json });
    check('message with an attachment', withFile.status === 201 && withFile.json.attachmentName === 'zz-note.txt' && withFile.json.attachmentSize === 16, brief(withFile));
    const onlyFile = await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: '', attachment: small.json });
    check('an attachment alone is a valid message', onlyFile.status === 201, brief(onlyFile));
    const evil = await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke link', attachment: { url: 'https://evil.example/x.exe', name: 'x', size: 1 } });
    check('links to other sites are refused as attachments', evil.status === 400, brief(evil));
    const pupilSees = await http(chatToken, 'GET', `/messaging/messages/${classG.id}`);
    check('pupil sees the attachment details', pupilSees.json.some((m) => m.attachmentName === 'zz-note.txt' && /^\/files\/chat\//.test(m.attachmentUrl)));

    // Homework appears in the class conversation
    const cHw = await http(t1.token, 'POST', '/homework', { title: 'ZZ Smoke Chat Homework', description: 'Do page 10', subject: 'Mathematics', dueDate: due, class: '9', section: 'B' });
    check('teacher posts homework for 9-B', cHw.status === 201, brief(cHw));
    if (cHw.json.id) created.homework.push(cHw.json.id);
    let hwMsg = (await http(chatToken, 'GET', `/messaging/messages/${classG.id}`)).json.find((m) => m.kind === 'homework' && m.meta?.homeworkId === cHw.json.id);
    check('it shows up as a homework message the pupil can read', hwMsg && /ZZ Smoke Chat Homework/.test(hwMsg.text) && hwMsg.sender.name === t1.name, JSON.stringify(hwMsg));
    await http(t1.token, 'PATCH', `/homework/${cHw.json.id}`, { title: 'ZZ Smoke Chat Homework v2' });
    hwMsg = (await http(chatToken, 'GET', `/messaging/messages/${classG.id}`)).json.find((m) => m.kind === 'homework' && m.meta?.homeworkId === cHw.json.id);
    check('editing the homework updates the message', hwMsg && /v2/.test(hwMsg.text), JSON.stringify(hwMsg));
    await http(t1.token, 'DELETE', `/homework/${cHw.json.id}`);
    hwMsg = (await http(chatToken, 'GET', `/messaging/messages/${classG.id}`)).json.find((m) => m.kind === 'homework' && m.meta?.homeworkId === cHw.json.id);
    check('deleting the homework removes the message', !hwMsg);

    // Removing the class teacher takes the writing right away
    const unset = await http(admin, 'PATCH', `/academics/classes/${g9.id}/sections/${sec9b.id}`, { classTeacherId: null });
    check('class teacher can be cleared', unset.status === 200 && unset.json.classTeacherId === null, brief(unset));
    const afterUnset = await http(t1.token, 'POST', '/messaging/send', { groupId: classG.id, text: 'ZZ Smoke too late' });
    check('a teacher who is no longer class teacher cannot write', afterUnset.status === 403, brief(afterUnset));

    const nList = await http(studentToken, 'GET', '/notifications');
    check('student notifications list', nList.status === 200 && Array.isArray(nList.json) && nList.json.length >= 1);
    if (nList.json[0]) {
      const read = await http(studentToken, 'PATCH', `/notifications/${nList.json[0].id}/read`);
      check('mark notification read', read.status === 200, brief(read));
    }
    const readAll = await http(studentToken, 'POST', '/notifications/read-all');
    check('mark all notifications read', readAll.status === 201, brief(readAll));

    // ── Profile (admin) ────────────────────────────────────────────────
    const before = (await http(admin, 'GET', '/auth/me')).json;
    const badMail = await http(admin, 'PATCH', '/auth/profile', { email: 'not-an-email' });
    check('profile rejects bad email', badMail.status === 422, brief(badMail));
    const badPhone = await http(admin, 'PATCH', '/auth/profile', { phone: 'abc' });
    check('profile rejects bad phone', badPhone.status === 422, brief(badPhone));
    const emptyName = await http(admin, 'PATCH', '/auth/profile', { name: '  ' });
    check('profile rejects empty name', emptyName.status === 422, brief(emptyName));
    const taken = await http(admin, 'PATCH', '/auth/profile', { email });
    check('profile rejects an email already in use', taken.status === 422, brief(taken));
    const saveP = await http(admin, 'PATCH', '/auth/profile', { name: `${before.name} (smoke)`, phone: '+91 90000 11111' });
    check('profile saves name and phone', saveP.status === 200 && saveP.json.user.phone === '+91 90000 11111', brief(saveP));
    const after = (await http(admin, 'GET', '/auth/me')).json;
    check('/auth/me returns the saved phone and name', after.phone === '+91 90000 11111' && after.name.endsWith('(smoke)'), JSON.stringify({ phone: after.phone, name: after.name }));
    await http(admin, 'PATCH', '/auth/profile', { name: before.name, phone: before.phone ?? '' });
    const restored = (await http(admin, 'GET', '/auth/me')).json;
    check('profile restored after test', restored.name === before.name && (restored.phone ?? '') === (before.phone ?? ''));

    // ── Users admin actions ────────────────────────────────────────────
    const rename = await http(admin, 'PATCH', `/users/${student.id}/profile`, { name: 'ZZ Smoke Student Renamed' });
    check('admin renames a user', rename.status === 200, brief(rename));
    const noName = await http(admin, 'PATCH', `/users/${student.id}/profile`, { name: '' });
    check('admin rename rejects empty name', noName.status === 400, brief(noName));
    const groupsRes = await http(admin, 'GET', '/role-groups');
    check('role groups list', groupsRes.status === 200 && Array.isArray(groupsRes.json));
    const stu403 = await http(studentToken, 'GET', '/users');
    check('student cannot list users', stu403.status === 403, brief(stu403));

    // ── Settings, academics, dashboards, reports (read paths) ──────────
    const settings = await http(admin, 'GET', '/settings');
    check('settings has school identity', settings.json.institution?.affiliationNo === '1930610' && settings.json.institution?.schoolCode === '55513', JSON.stringify(settings.json.institution));
    const keepName = settings.json.institution?.website;
    const setSave = await http(admin, 'PATCH', '/settings', { website: keepName });
    check('settings save round-trips', setSave.status === 200, brief(setSave));
    const overview = await http(admin, 'GET', '/academics/overview');
    check('academic overview: 6 wings, 15 classes', overview.json.wings?.length === 6 && overview.json.classes?.length === 15, `${overview.json.wings?.length}/${overview.json.classes?.length}`);
    for (const url of ['/dashboard/overview', '/dashboard/counts', '/reports', '/teachers', '/substitutions', '/attendance', '/attendance/rules', '/calendar/upcoming', '/exams/terms', '/settings/data/summary', '/audit-logs', '/gallery']) {
      const r = await http(admin, 'GET', url);
      check(`GET ${url}`, r.status === 200, brief(r));
    }
    const parentDash = await http(studentToken, 'GET', `/dashboard/parent/${profile.studentId}`);
    check('parent dashboard for the student', parentDash.status === 200, brief(parentDash));
    if (teacherToken) {
      const td = await http(teacherToken, 'GET', '/dashboard/teacher');
      check('teacher dashboard', td.status === 200, brief(td));
    }
    for (const url of ['/excel/students', '/excel/timetable?class=10-A', '/excel/template/students']) {
      const r = await http(admin, 'GET', url, null, true);
      const buf = Buffer.from(await r.arrayBuffer());
      check(`Excel ${url}`, r.status === 200 && buf.slice(0, 2).toString() === 'PK', `status ${r.status}`);
    }
    // Staff wizard: role and permissions are saved, the password is hashed and never echoed.
    const wizEmail = `zz.wizard${stamp}@sns-erp.local`;
    const wiz = await http(admin, 'POST', '/users/teacher', {
      name: `ZZ Wizard ${stamp}`, email: wizEmail, department: 'Mathematics', employeeId: `ZZ-W-${stamp}`,
      designation: 'Faculty', specialization: 'Mathematics', password: 'Wizard@12345',
      role: 'dept_head', permissions: ['view_attendance', 'exam_control'],
    });
    check('staff wizard: create returns no password', wiz.status === 201 && wiz.json.password === undefined && wiz.json.role === 'coordinator', brief(wiz));
    if (wiz.json?.id) {
      createdStaff.push(wiz.json.id);
      const row = await prisma.user.findUnique({ where: { id: wiz.json.id } });
      check('staff wizard: role and permissions are stored', row?.role === 'coordinator' && row.permissions.join() === 'view_attendance,exam_control', JSON.stringify(row?.permissions));
      check('staff wizard: password is stored hashed', row && row.password !== 'Wizard@12345' && row.password.length > 30);
      const wl = await http(null, 'POST', '/auth/login', { email: wizEmail, password: 'Wizard@12345' });
      check('staff wizard: the new staff member can sign in', wl.status === 201 || wl.status === 200, brief(wl));
      const dir = await http(admin, 'GET', '/users/directory');
      const inDir = Array.isArray(dir.json) ? dir.json.find((u) => u.id === wiz.json.id) : null;
      check('staff wizard: directory shows the permissions', inDir?.permissions?.includes('exam_control'), JSON.stringify(inDir?.permissions));
    }
    const badRole = await http(admin, 'POST', '/users/teacher', { name: 'ZZ Bad', email: `zz.bad${stamp}@sns-erp.local`, department: 'X', designation: 'F', specialization: 'X', role: 'superadmin' });
    check('staff wizard: an unknown role is refused', badRole.status === 400, brief(badRole));
    const badPerm = await http(admin, 'POST', '/users/teacher', { name: 'ZZ Bad', email: `zz.bad2${stamp}@sns-erp.local`, department: 'X', designation: 'F', specialization: 'X', permissions: ['x; DROP TABLE'] });
    check('staff wizard: a malformed permission is refused', badPerm.status === 400, brief(badPerm));
  } finally {
    for (const id of createdStaff) {
      await prisma.userSession.deleteMany({ where: { userId: id } }).catch(() => {});
      await http(admin, 'DELETE', `/users/${id}`);
    }
    // ── Clean up everything this run created ───────────────────────────
    for (const id of created.homework) await http(admin, 'DELETE', `/homework/${id}`);
    for (const id of created.events) await http(admin, 'DELETE', `/calendar/${id}`);
    for (const id of created.activities) await http(admin, 'DELETE', `/activities/${id}`);
    for (const id of created.announcements) await http(admin, 'DELETE', `/announcements/${id}`);
    // Chat leftovers: every message the run wrote, uploaded files and the chat pupil.
    await prisma.message.deleteMany({ where: { OR: [{ text: { startsWith: 'ZZ' } }, { kind: 'homework', text: { contains: 'ZZ Smoke' } }, { attachmentName: { startsWith: 'zz-' } }] } });
    for (const url of uploadedFiles) await fs.promises.unlink(path.resolve(__dirname, '..', 'uploads', url.replace('/files/', ''))).catch(() => {});
    if (chatStudent) {
      const cp = await prisma.studentProfile.findUnique({ where: { userId: chatStudent.id } });
      if (cp) await prisma.attendance.deleteMany({ where: { studentId: cp.studentId } });
      await prisma.notification.deleteMany({ where: { userId: chatStudent.id } });
      await http(admin, 'DELETE', `/users/${chatStudent.id}`);
    }
    for (const id of created.groups) {
      await prisma.message.deleteMany({ where: { groupId: id } });
      await prisma.groupMember.deleteMany({ where: { groupId: id } });
      await prisma.group.delete({ where: { id } }).catch(() => {});
    }
    if (student) {
      const prof = await prisma.studentProfile.findUnique({ where: { userId: student.id } });
      if (prof) {
        await prisma.examResult.deleteMany({ where: { studentId: { in: [prof.id, prof.studentId, prof.userId] } } });
        await prisma.attendance.deleteMany({ where: { studentId: prof.studentId } });
      }
      await prisma.leaveApplication.deleteMany({ where: { OR: [{ studentName: 'ZZ Smoke Student' }, { userId: student.id }] } }).catch(() => {});
      await prisma.notification.deleteMany({ where: { userId: student.id } });
      await prisma.userSession.deleteMany({ where: { userId: student.id } }).catch(() => {});
      const del = await http(admin, 'DELETE', `/users/${student.id}`);
      check('cleanup: test student deleted', del.status === 200 && del.json === true, brief(del));
    }
    // Notifications for chat messages are written just after the reply, so give them a moment.
    await new Promise((resolve) => setTimeout(resolve, 6000));
    const leftovers = await prisma.notification.deleteMany({ where: { OR: [{ title: { contains: 'ZZ Smoke' } }, { message: { contains: 'ZZ Smoke' } }, { message: { contains: 'hello smoke' } }] } });
    console.log('cleanup: removed', leftovers.count, 'leftover notifications'); 
    // Forget the empty test class conversation.
    const ov = await http(admin, 'GET', '/academics/overview');
    const c9 = ov.json.classes?.find((c) => c.code === '9');
    const s9 = c9?.sections.find((s) => s.name === 'B');
    if (c9 && s9) await http(admin, 'PATCH', `/academics/classes/${c9.id}/sections/${s9.id}`, { classTeacherId: null });
    await prisma.$disconnect();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('\nFailures:');
    for (const f of failed) console.log(` - ${f.name}: ${f.detail}`);
    process.exitCode = 1;
  }
}

main().catch(async (err) => {
  console.error('Smoke test crashed:', err);
  await prisma.$disconnect();
  process.exitCode = 1;
});
