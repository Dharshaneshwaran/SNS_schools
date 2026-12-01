/**
 * Sets the class teacher of each section from the timetable: the teacher who
 * takes the section's "Class Teacher Period". Sections that already have a
 * class teacher are left alone, and sections with no such period (most of
 * Grade 3 upwards) are listed so the office can set them in
 * Academic Structure > Classes.
 *
 * Run with:  npm run seed:class-teachers
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const periods = await prisma.timetableEntry.findMany({
    where: { subject: 'Class Teacher Period' },
    select: { class: true, section: true, teacher: { select: { id: true, name: true, status: true } } },
  });
  const tally = new Map();
  for (const p of periods) {
    if (!p.teacher || p.teacher.status !== 'active') continue;
    const key = `${p.class}|${p.section}`;
    const counts = tally.get(key) ?? new Map();
    counts.set(p.teacher.id, (counts.get(p.teacher.id) ?? 0) + 1);
    tally.set(key, counts);
  }

  const sections = await prisma.classSection.findMany({ include: { class: { select: { code: true, name: true } } } });
  // One teacher is class teacher of one section only: anyone already placed is skipped.
  const used = new Set(sections.filter((s) => s.classTeacherId).map((s) => s.classTeacherId));
  const set = [];
  const missing = [];
  for (const s of sections) {
    if (s.classTeacherId) continue;
    const counts = tally.get(`${s.class.code}|${s.name}`);
    if (!counts) { missing.push(`${s.class.name}-${s.name}`); continue; }
    const pick = [...counts.entries()].sort((a, b) => b[1] - a[1]).find(([id]) => !used.has(id));
    if (!pick) { missing.push(`\${s.class.name}-\${s.name} (its teacher is already class teacher elsewhere)`); continue; }
    const teacherId = pick[0];
    used.add(teacherId);
    await prisma.classSection.update({ where: { id: s.id }, data: { classTeacherId: teacherId } });
    set.push(`${s.class.name}-${s.name}`);
  }
  console.log(JSON.stringify({ assigned: set, noClassTeacherPeriod: missing }, null, 1));
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
