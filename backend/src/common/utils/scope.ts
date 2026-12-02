import { PrismaService } from '../../prisma.service';
import { isOfficeRole } from './teaching';

export type Scope = {
  /** The office sees every class. */
  all: boolean;
  /** "code|section", for example "10|A". Only filled when [all] is false. */
  sections: Set<string>;
  classTeacherOf: Set<string>;
  taught: Set<string>;
  /** Sections of the wings this person coordinates. */
  wing: Set<string>;
  coordinator: boolean;
};

export const sectionKey = (code: string, section: string) => `${code}|${section}`;

/**
 * Which class-sections a signed-in person may see:
 *  - the office: all of them;
 *  - a class teacher: her own section;
 *  - a teacher: the sections she takes in the timetable;
 *  - a wing coordinator (a login linked to a wing in Academic Structure): every section of that wing.
 * A person can be several of these at once. Parents are not covered here.
 */
export async function loadScope(prisma: PrismaService, actor: { sub: string; role: string }): Promise<Scope> {
  if (isOfficeRole(actor.role)) {
    return { all: true, sections: new Set(), classTeacherOf: new Set(), taught: new Set(), wing: new Set(), coordinator: false };
  }
  const [own, taught, wings] = await Promise.all([
    prisma.classSection.findMany({ where: { classTeacherId: actor.sub }, select: { name: true, class: { select: { code: true } } } }),
    prisma.timetableEntry.findMany({ where: { teacherId: actor.sub }, select: { class: true, section: true }, distinct: ['class', 'section'] }),
    prisma.wing.findMany({
      where: { coordinatorId: actor.sub },
      select: { classes: { select: { code: true, sections: { select: { name: true } } } } },
    }),
  ]);
  const classTeacherOf = new Set(own.map((s) => sectionKey(s.class.code, s.name)));
  const taughtSet = new Set(taught.map((t) => sectionKey(t.class, t.section)));
  const wing = new Set<string>();
  for (const w of wings) for (const c of w.classes) for (const s of c.sections) wing.add(sectionKey(c.code, s.name));
  return {
    all: false,
    sections: new Set([...classTeacherOf, ...taughtSet, ...wing]),
    classTeacherOf,
    taught: taughtSet,
    wing,
    coordinator: wings.length > 0,
  };
}

export const inScope = (scope: Scope, code: string, section: string) => scope.all || scope.sections.has(sectionKey(code, section));
