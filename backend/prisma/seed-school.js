/**
 * Seeds the SNS Academy specifics that the academic-structure seed does not
 * cover. Sources: the school's "New ERP school" sheet, the school website and
 * the sample report cards.
 *
 *   - school identity (CBSE affiliation, code, address, website)
 *   - exam mark schemes (theory / internal split per class and exam)
 *   - sports, clubs and co-scholastic activities
 *   - the non-academic period names used in the timetable
 *
 * Idempotent. Existing values the school edited in Settings are kept: identity
 * fields are only filled while they are still empty.
 *
 * Run with:  npm run seed:school
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const IDENTITY = {
  name: 'SNS Academy',
  contactPhone: '+91 90036 55855',
  address: '538, Thudiyalur - Saravanampatti Road, Vellakinar, Coimbatore, Tamil Nadu 641029',
  board: 'CBSE',
  affiliationNo: '1930610',
  schoolCode: '55513',
  website: 'https://snsacademy.org',
  established: '2014',
};

// Report card samples: Grade IX / X / XII use theory 80 + internal 20 (the
// default); Grade XI periodic tests are theory 40 + internal 10 (out of 50);
// Computer Science is theory 70 + internal 30.
const PERIODIC = ['Periodic Test 1', 'Periodic Test 2', 'Periodic Test 3'];
const MAIN_EXAMS = ['Term 1', 'Term 2', 'Preboard Exam', 'Annual Exam'];
const SCHEMES = [
  ...PERIODIC.map((examName) => ({ classCode: '11', examName, subject: '', theoryMax: 40, internalMax: 10 })),
  ...MAIN_EXAMS.flatMap((examName) => [
    { classCode: '11', examName, subject: 'Computer Science', theoryMax: 70, internalMax: 30 },
    { classCode: '12', examName, subject: 'Computer Science', theoryMax: 70, internalMax: 30 },
  ]),
  ...PERIODIC.map((examName) => ({ classCode: '12', examName, subject: 'Computer Science', theoryMax: 70, internalMax: 30 })),
];

// Sheet section 9 (extracurricular) and the co-scholastic list from section 7.
const ACTIVITIES = [
  ...['Badminton', 'Football', 'Throwball', 'Basketball', 'Swimming'].map((name) => ({ name, category: 'sports' })),
  ...[
    'MUN', 'Robotics', 'Aeromodeling', 'Feel the beat', 'Toast Master', 'Young Entrepreneurship',
    'Round Square', 'Rhythm Lounge', 'Raise the Curtain', 'ECO club', 'Rotaract', 'Pets Club',
    'Foodies Club', 'Fashion club', 'Photography Club', 'NCC', 'Scout and Guides',
  ].map((name) => ({ name, category: 'club' })),
  ...['Silambam / Karate', 'Dance / Music', 'Art', 'Sports', 'Swimming'].map((name) => ({
    name,
    category: 'co-scholastic',
  })),
];

// Periods in the class timetable that are not marked subjects.
const TIMETABLE_SUBJECTS = [
  'Design Thinking', 'Circle Time', 'Dear Time', 'Life Skill', 'Library', 'Club',
  'Class Teacher Period', 'Mini Project', 'Swimming / PT', 'Karate / Silambam',
  'Dance / Music', 'Geography', 'Language II', 'Physical Education',
];

async function main() {
  // Identity: fill blanks only.
  const settings =
    (await prisma.schoolSettings.findUnique({ where: { id: 'singleton' } })) ??
    (await prisma.schoolSettings.create({ data: { id: 'singleton' } }));
  const patch = {};
  for (const [key, value] of Object.entries(IDENTITY)) {
    const current = settings[key];
    if (current === undefined || current === null || current === '') patch[key] = value;
  }
  if (Object.keys(patch).length) {
    await prisma.schoolSettings.update({ where: { id: 'singleton' }, data: patch });
  }

  for (const s of SCHEMES) {
    await prisma.examScheme.upsert({
      where: { classCode_examName_subject: { classCode: s.classCode, examName: s.examName, subject: s.subject } },
      update: { theoryMax: s.theoryMax, internalMax: s.internalMax },
      create: s,
    });
  }

  let order = 0;
  for (const a of ACTIVITIES) {
    await prisma.activity.upsert({
      where: { category_name: { category: a.category, name: a.name } },
      update: {},
      create: { ...a, sortOrder: order++ },
    });
  }

  let addedSubjects = 0;
  const existing = new Set((await prisma.subject.findMany({ select: { name: true } })).map((s) => s.name.toLowerCase()));
  const maxOrder = (await prisma.subject.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? 0;
  for (const name of TIMETABLE_SUBJECTS) {
    if (existing.has(name.toLowerCase())) continue;
    await prisma.subject.create({ data: { name, type: 'co-scholastic', sortOrder: maxOrder + 1 + addedSubjects } });
    addedSubjects++;
  }

  console.log(
    JSON.stringify(
      {
        identityFieldsFilled: Object.keys(patch),
        examSchemes: SCHEMES.length,
        activities: ACTIVITIES.length,
        timetableSubjectsAdded: addedSubjects,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
