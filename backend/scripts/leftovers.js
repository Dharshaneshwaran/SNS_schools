// Lists anything a test run left behind. Run after the suites: node --env-file=.env scripts/leftovers.js
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
const zz = { startsWith: 'ZZ', mode: 'insensitive' };
(async () => {
  const rows = {
    users: await p.user.count({ where: { OR: [{ name: zz }, { email: { startsWith: 'zz', mode: 'insensitive' } }] } }),
    homework: await p.homework.count({ where: { OR: [{ title: zz }, { description: zz }] } }),
    announcements: await p.announcement.count({ where: { title: zz } }),
    events: await p.academicEvent.count({ where: { title: zz } }),
    messages: await p.message.count({ where: { text: zz } }),
    examRows: await p.examResult.count({ where: { term: zz } }),
    leaves: await p.leaveApplication.count({ where: { reason: zz } }),
    customGroups: await p.group.findMany({ where: { kind: 'custom' }, select: { name: true } }),
    wings: await p.wing.count(),
  };
  console.log(JSON.stringify(rows));
  await p.$disconnect();
})();
