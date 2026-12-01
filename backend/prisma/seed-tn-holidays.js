/**
 * Adds the Tamil Nadu government public holidays to the school calendar. Safe to run again: an entry that is
 * already there (same title and date) is skipped, and nothing is ever deleted.
 *
 *   2026: G.O. (Ms.) No. 708, Public (Miscellaneous) Department, 11 Nov 2025.
 *   2027: list announced by the Tamil Nadu government on 22 Oct 2026.
 *
 * Run with:  npm run seed:holidays
 * The office can edit, move or delete any of these in Calendar afterwards.
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const GO_2026 = 'Tamil Nadu government public holiday, 2026 list (G.O. Ms. No. 708, 11 Nov 2025).';
const GO_2027 = 'Tamil Nadu government public holiday, 2027 list (announced 22 Oct 2026).';
const h = (date, title, description, extra = {}) => ({ date, title, type: 'holiday', description, ...extra });

const HOLIDAYS = [
  h('2026-01-01', "New Year's Day", GO_2026),
  h('2026-01-15', 'Pongal', GO_2026),
  h('2026-01-16', 'Thiruvalluvar Day', GO_2026),
  h('2026-01-17', 'Uzhavar Thirunal', GO_2026),
  h('2026-01-26', 'Republic Day', GO_2026),
  h('2026-02-01', 'Thai Poosam', GO_2026),
  h('2026-03-19', "Telugu New Year's Day", GO_2026),
  h('2026-03-21', "Ramzan (Idu'l Fitr)", GO_2026),
  h('2026-03-31', 'Mahaveer Jayanthi', GO_2026),
  h('2026-04-03', 'Good Friday', GO_2026),
  h('2026-04-14', "Tamil New Year's Day / Dr. B. R. Ambedkar's Birthday", GO_2026),
  h('2026-05-01', 'May Day', GO_2026),
  h('2026-05-28', 'Bakrid (Idul Azha)', GO_2026),
  h('2026-06-26', 'Muharram (Yaom-e-Shahadath)', GO_2026),
  h('2026-08-15', 'Independence Day', GO_2026),
  h('2026-08-26', 'Milad-un-Nabi', GO_2026 + ' Moon-sighting date, confirm with the school circular.'),
  h('2026-09-04', 'Krishna Jayanthi', GO_2026),
  h('2026-09-14', 'Vinayakar Chathurthi', GO_2026),
  h('2026-10-02', 'Gandhi Jayanthi', GO_2026),
  h('2026-10-19', 'Ayutha Pooja', GO_2026),
  h('2026-10-20', 'Vijaya Dasami', GO_2026),
  h('2026-11-08', 'Deepavali', GO_2026),
  h('2026-12-25', 'Christmas', GO_2026),

  h('2027-01-01', "New Year's Day", GO_2027),
  h('2027-01-15', 'Pongal', GO_2027),
  h('2027-01-16', 'Thiruvalluvar Day', GO_2027),
  h('2027-01-17', 'Uzhavar Thirunal', GO_2027),
  h('2027-01-22', 'Thai Poosam', GO_2027),
  h('2027-01-26', 'Republic Day', GO_2027),
  h('2027-03-10', "Ramzan (Idu'l Fitr)", GO_2027),
  h('2027-03-26', 'Good Friday', GO_2027),
  h('2027-04-07', "Telugu New Year's Day", GO_2027),
  h('2027-04-14', "Tamil New Year's Day / Dr. B. R. Ambedkar's Birthday", GO_2027),
  h('2027-04-19', 'Mahaveer Jayanthi', GO_2027),
  h('2027-05-01', 'May Day', GO_2027),
  h('2027-05-17', 'Bakrid (Idul Azha)', GO_2027),
  h('2027-06-15', 'Muharram (Yaom-e-Shahadath)', GO_2027),
  h('2027-08-15', 'Independence Day', GO_2027),
  h('2027-08-25', 'Krishna Jayanthi', GO_2027),
  h('2027-09-04', 'Vinayakar Chathurthi', GO_2027),
  h('2027-10-02', 'Gandhi Jayanthi', GO_2027),
  h('2027-10-08', 'Ayutha Pooja', GO_2027),
  h('2027-10-09', 'Vijaya Dasami', GO_2027),
  h('2027-10-28', 'Deepavali', GO_2027),
  h('2027-12-25', 'Christmas', GO_2027),
];

async function main() {
  const existing = await prisma.academicEvent.findMany({ where: { date: { gte: '2026-01-01', lte: '2027-12-31' } }, select: { title: true, date: true } });
  const seen = new Set(existing.map((e) => `${e.date}|${e.title.trim().toLowerCase()}`));
  const fresh = HOLIDAYS.filter((e) => !seen.has(`${e.date}|${e.title.trim().toLowerCase()}`));
  if (fresh.length) await prisma.academicEvent.createMany({ data: fresh });
  console.log(`holidays: ${fresh.length} added, ${HOLIDAYS.length - fresh.length} already there`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
