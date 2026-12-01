// Removes everything an interrupted test run left behind (anything named "ZZ ..."). Safe to run any time.
//   node --env-file=.env scripts/cleanup-zz.js
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
const zz = { startsWith: 'ZZ', mode: 'insensitive' };
(async () => {
  const users = await p.user.findMany({
    where: { OR: [{ name: zz }, { email: { startsWith: 'zz', mode: 'insensitive' } }] },
    select: { id: true, studentProfile: { select: { id: true, studentId: true, userId: true } } },
  });
  const ids = users.map((u) => u.id);
  const keys = users.flatMap((u) => (u.studentProfile ? [u.studentProfile.id, u.studentProfile.studentId, u.studentProfile.userId] : []));
  const out = {};
  out.notifications = (await p.notification.deleteMany({ where: { OR: [{ userId: { in: ids } }, { message: { contains: 'ZZ' } }, { title: { contains: 'ZZ' } }] } })).count;
  out.messages = (await p.message.deleteMany({ where: { OR: [{ senderId: { in: ids } }, { text: zz }] } })).count;
  out.groupMembers = (await p.groupMember.deleteMany({ where: { userId: { in: ids } } })).count;
  out.examRows = (await p.examResult.deleteMany({ where: { OR: [{ studentId: { in: keys } }, { term: zz }] } })).count;
  out.attendance = (await p.attendance.deleteMany({ where: { studentId: { in: keys } } })).count;
  out.leaves = (await p.leaveApplication.deleteMany({ where: { OR: [{ userId: { in: ids } }, { reason: zz }] } })).count;
  out.homework = (await p.homework.deleteMany({ where: { OR: [{ title: zz }, { teacherId: { in: ids } }] } })).count;
  out.announcements = (await p.announcement.deleteMany({ where: { OR: [{ title: zz }, { authorId: { in: ids } }] } })).count;
  out.events = (await p.academicEvent.deleteMany({ where: { title: zz } })).count;
  out.activities = (await p.activity.deleteMany({ where: { name: zz } })).count;
  const groups = await p.group.findMany({ where: { name: zz }, select: { id: true } });
  for (const g of groups) { await p.message.deleteMany({ where: { groupId: g.id } }); await p.groupMember.deleteMany({ where: { groupId: g.id } }); await p.group.delete({ where: { id: g.id } }); }
  out.groups = groups.length;
  await p.fCMToken.deleteMany({ where: { userId: { in: ids } } });
  await p.userSession.deleteMany({ where: { userId: { in: ids } } });
  await p.timetableEntry.deleteMany({ where: { teacherId: { in: ids } } });
  await p.classSection.updateMany({ where: { classTeacherId: { in: ids } }, data: { classTeacherId: null } });
  await p.studentProfile.deleteMany({ where: { userId: { in: ids } } });
  await p.teacherProfile.deleteMany({ where: { userId: { in: ids } } });
  out.users = (await p.user.deleteMany({ where: { id: { in: ids } } })).count;
  console.log(JSON.stringify(out));
  await p.$disconnect();
})().catch((e) => { console.error(String(e.message).slice(-400)); process.exit(1); });
