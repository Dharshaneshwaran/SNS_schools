import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { classKeyMap, loadClasses, toClassCode } from './class-keys';

export type Actor = { sub: string; role: string };
const OFFICE = ['superadmin', 'admin', 'leader', 'principal'];
export const isOfficeRole = (role: string) => OFFICE.includes(role);

/** A timetable name such as "Mathematics / Computer Science" covers both of its subjects. */
function covers(taught: string[], subject: string) {
  const s = subject.trim().toLowerCase();
  return taught.some((a) => {
    const x = a.trim().toLowerCase();
    return x === s || x.includes(s) || s.includes(x);
  });
}

/**
 * The office may act on any class. A teacher may act on a class-section she is class teacher of, or one she
 * takes in the timetable (and, when a subject is given, only for a subject she teaches there).
 */
export async function assertMayTeach(
  prisma: PrismaService,
  actor: Actor,
  cls: string,
  section: string,
  subject?: string,
) {
  if (isOfficeRole(actor.role)) return;
  const classes = await loadClasses(prisma);
  const code = toClassCode(classKeyMap(classes), cls);

  const classTeacher = await prisma.classSection.findFirst({
    where: { name: section, classTeacherId: actor.sub, class: { code } },
    select: { id: true },
  });
  if (classTeacher) return;

  const mine = await prisma.timetableEntry.findMany({
    where: { teacherId: actor.sub, class: code, section },
    select: { subject: true },
    distinct: ['subject'],
  });
  if (!mine.length) throw new ForbiddenException(`You do not take Grade ${code}-${section}.`);
  if (subject && !covers(mine.map((m) => m.subject), subject)) {
    throw new ForbiddenException(`You do not teach ${subject} in Grade ${code}-${section}.`);
  }
}
