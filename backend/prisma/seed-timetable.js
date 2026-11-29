/**
 * Loads the school's real timetable (Aug 2026 PDFs) into the ERP.
 *
 *   1. python prisma/import/parse-timetables.py <class-tt.pdf> <teacher-tt.pdf> ../.school-data/timetable.json
 *   2. npm run seed:timetable            (dry run: prints what it would do)
 *   3. npm run seed:timetable -- --apply (writes)
 *
 * What it does
 *   - creates a teacher account for every name in the teacher timetable
 *     (existing accounts are reused). New accounts get a random password,
 *     written to .school-data/teacher-credentials.csv - hand these out and
 *     ask staff to change them.
 *   - replaces the timetable of every class-section found in the PDF. The
 *     rows it removes are saved to .school-data/timetable-backup-<time>.json.
 *   - slots whose teacher could not be worked out from the two PDFs are given
 *     to an inactive "Unassigned" account so an admin can pick the teacher in
 *     Timetable > edit.
 *   - links each wing coordinator to the matching teacher account.
 *
 * Teacher-to-period matching is inferred by joining the class and teacher
 * PDFs; treat it as a first draft and check it with the staff.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const dataArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const DATA_FILE = path.resolve(dataArg || path.join(__dirname, '..', '..', '.school-data', 'timetable.json'));
const OUT_DIR = path.dirname(DATA_FILE);

const WING_COORDINATORS = ['Sindhu', 'Gangadevi', 'Meenakshi', 'Surekha'];
const DOMAIN = 'sns-erp.local';

const SPECIAL_NAMES = {
  'D/M': { name: 'Dance / Music Teacher', slug: 'dance.music', designation: 'Specialist Teacher', department: 'Dance / Music' },
  'K/S': { name: 'Karate / Silambam Coach', slug: 'karate.silambam', designation: 'Specialist Teacher', department: 'Karate / Silambam' },
  'Psy (Intern)': { name: 'Psychology Intern', slug: 'psychology.intern', designation: 'Intern', department: 'Psychology' },
  'Psy 1': { name: 'Psychology Intern 1', slug: 'psychology.intern1', designation: 'Intern', department: 'Psychology' },
  'Psy 2': { name: 'Psychology Intern 2', slug: 'psychology.intern2', designation: 'Intern', department: 'Psychology' },
};

const DEPARTMENT_BY_SUBJECT = [
  [/language/i, 'Languages'],
  [/tamil/i, 'Tamil'],
  [/hindi/i, 'Hindi'],
  [/french/i, 'French'],
  [/english/i, 'English'],
  [/math/i, 'Mathematics'],
  [/physics|chemistry|biology|science|evs/i, 'Science'],
  [/social|geography|history|political|economics/i, 'Social Science'],
  [/computer|^ai$/i, 'Computer Science'],
  [/account|business|entrepreneur/i, 'Commerce'],
  [/art/i, 'Art'],
  [/pt|physical|swimming/i, 'Physical Education'],
  [/dance|music/i, 'Dance / Music'],
  [/karate|silambam/i, 'Karate / Silambam'],
  [/library/i, 'Library'],
];

function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(plain, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(10), (b) => chars[b % chars.length]).join('');
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
}

function departmentFor(subjects) {
  const top = Object.entries(subjects || {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const first = top.split('/')[0].trim();
  for (const [re, dept] of DEPARTMENT_BY_SUBJECT) if (re.test(first)) return dept;
  return 'General';
}

async function main() {
  if (!fs.existsSync(DATA_FILE)) {
    throw new Error(`Timetable data not found at ${DATA_FILE}. Run parse-timetables.py first (see the header of this file).`);
  }
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

  // Teachers actually used by at least one slot.
  const used = new Map();
  for (const e of data.entries) if (e.teacher) used.set(e.teacher, (used.get(e.teacher) || 0) + 1);

  const plan = { teachersToCreate: [], teachersExisting: 0, entries: data.entries.length, unassigned: 0 };
  const teacherId = new Map();
  const credentials = [];

  const existingProfiles = await prisma.teacherProfile.findMany({ select: { employeeId: true } });
  const takenIds = new Set(existingProfiles.map((p) => p.employeeId));
  let seq = 0;
  const nextEmployeeId = () => {
    do seq++; while (takenIds.has(`SNS-T-${String(seq).padStart(3, '0')}`));
    const id = `SNS-T-${String(seq).padStart(3, '0')}`;
    takenIds.add(id);
    return id;
  };

  const wantedTeachers = [...used.keys()].map((raw) => {
    const special = SPECIAL_NAMES[raw];
    const name = special?.name ?? raw;
    const slug = special?.slug ?? slugify(raw);
    const isCoordinator = WING_COORDINATORS.some((c) => raw.toLowerCase() === c.toLowerCase());
    return {
      raw,
      name,
      email: `${slug}@${DOMAIN}`,
      department: special?.department ?? departmentFor(data.teacherSubjects?.[raw]),
      designation: special?.designation ?? (isCoordinator ? 'Wing Coordinator' : 'Teacher'),
      specialization: Object.entries(data.teacherSubjects?.[raw] ?? {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([s]) => s)
        .join(', '),
    };
  });

  for (const t of wantedTeachers) {
    const existing = await prisma.user.findUnique({ where: { email: t.email } });
    if (existing) {
      teacherId.set(t.raw, existing.id);
      plan.teachersExisting++;
      continue;
    }
    plan.teachersToCreate.push(t.name);
    if (!APPLY) continue;
    const password = randomPassword();
    const created = await prisma.user.create({
      data: {
        name: t.name,
        email: t.email,
        password: hashPassword(password),
        role: 'teacher',
        department: t.department,
        status: 'active',
        teacherProfile: {
          create: {
            employeeId: nextEmployeeId(),
            designation: t.designation,
            specialization: t.specialization,
          },
        },
      },
    });
    teacherId.set(t.raw, created.id);
    credentials.push({ name: t.name, email: t.email, password });
  }

  // Placeholder owner for slots with no inferred teacher.
  const unassignedEmail = `unassigned@${DOMAIN}`;
  let unassigned = await prisma.user.findUnique({ where: { email: unassignedEmail } });
  const needsUnassigned = data.entries.some((e) => !e.teacher);
  if (needsUnassigned && !unassigned && APPLY) {
    unassigned = await prisma.user.create({
      data: {
        name: 'Unassigned (to be allotted)',
        email: unassignedEmail,
        password: hashPassword(randomPassword()),
        role: 'teacher',
        department: 'Unassigned',
        status: 'inactive',
      },
    });
  }

  const rows = data.entries.map((e) => {
    const times = (e.class === '1' || e.class === '2' ? data.periodTimes.lower : data.periodTimes.upper)[e.period - 1];
    const tid = e.teacher ? teacherId.get(e.teacher) : unassigned?.id;
    if (!e.teacher) plan.unassigned++;
    return {
      day: e.day,
      period: e.period,
      startTime: times?.[0] ?? '09:15',
      endTime: times?.[1] ?? '09:55',
      class: e.class,
      section: e.section,
      subject: e.subject,
      room: '',
      teacherId: tid,
    };
  });

  const sections = [...new Set(rows.map((r) => `${r.class}|${r.section}`))].map((k) => {
    const [cls, section] = k.split('|');
    return { class: cls, section };
  });

  const toReplace = await prisma.timetableEntry.findMany({ where: { OR: sections } });
  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'APPLY' : 'DRY RUN',
        dataFile: DATA_FILE,
        classSections: sections.length,
        slots: plan.entries,
        slotsWithoutTeacher: plan.unassigned,
        teachersToCreate: plan.teachersToCreate.length,
        teachersAlreadyPresent: plan.teachersExisting,
        existingRowsReplaced: toReplace.length,
      },
      null,
      2,
    ),
  );
  if (!APPLY) {
    console.log('\nNothing written. Re-run with --apply to load it.');
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(OUT_DIR, `timetable-backup-${stamp}.json`), JSON.stringify(toReplace, null, 1));

  await prisma.$transaction([
    prisma.timetableEntry.deleteMany({ where: { OR: sections } }),
    prisma.timetableEntry.createMany({ data: rows.filter((r) => r.teacherId) }),
  ]);

  // Wing coordinators -> teacher accounts.
  const wings = await prisma.wing.findMany();
  let linked = 0;
  for (const wing of wings) {
    const match = wantedTeachers.find((t) => WING_COORDINATORS.includes(t.raw) && wing.coordinatorName.toLowerCase().includes(t.raw.toLowerCase()));
    const id = match && teacherId.get(match.raw);
    if (id && wing.coordinatorId !== id) {
      await prisma.wing.update({ where: { id: wing.id }, data: { coordinatorId: id } });
      linked++;
    }
  }

  // Class teachers named in the teacher timetable (e.g. "Ms.Roshini 1A").
  let classTeachersSet = 0;
  for (const ct of data.classTeachers ?? []) {
    const id = teacherId.get(ct.teacher);
    if (!id) continue;
    const section = await prisma.classSection.findFirst({ where: { name: ct.section, class: { code: ct.class } } });
    if (section && !section.classTeacherId) {
      await prisma.classSection.update({ where: { id: section.id }, data: { classTeacherId: id } });
      classTeachersSet++;
    }
  }

  if (credentials.length) {
    const file = path.join(OUT_DIR, 'teacher-credentials.csv');
    const header = fs.existsSync(file) ? '' : 'name,email,temporary_password\n';
    fs.appendFileSync(file, header + credentials.map((c) => `${c.name},${c.email},${c.password}`).join('\n') + '\n');
    console.log(`Wrote ${credentials.length} new teacher logins to ${file}`);
  }
  console.log(`Loaded ${rows.length} timetable slots. Wing coordinators linked: ${linked}. Class teachers set: ${classTeachersSet}.`);
}

main()
  .catch((err) => {
    console.error(err.message ?? err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
