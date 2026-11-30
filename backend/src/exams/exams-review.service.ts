import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ExamsService } from './exams.service';
import { classSpellings, loadClasses } from '../common/utils/class-keys';

export interface Actor {
  sub: string;
  role: string;
}

type Status = 'empty' | 'draft' | 'submitted' | 'published';

const isOffice = (role: string) => ['admin', 'leader', 'principal', 'coordinator', 'superadmin'].includes(role);

/**
 * The marks workflow:
 *   teacher types marks (draft) -> teacher submits a subject -> the office cross-checks the sheet
 *   -> publish (parents and pupils see it) or return it to the teacher with a note.
 */
@Injectable()
export class ExamsReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exams: ExamsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Active pupils of a class-section, in name order. */
  async classStudents(cls: string, section: string) {
    const classes = await loadClasses(this.prisma);
    const users = await this.prisma.user.findMany({
      where: { role: 'parent', status: 'active', studentProfile: { class: { in: classSpellings(classes, [cls]) }, section } },
      select: { id: true, name: true, studentProfile: { select: { id: true, studentId: true } } },
      orderBy: { name: 'asc' },
    });
    return users
      .filter((u) => u.studentProfile)
      .map((u) => ({ userId: u.id, name: u.name, profileId: u.studentProfile!.id, studentId: u.studentProfile!.studentId }));
  }

  /**
   * Subjects this person may enter marks for in a class-section. `'all'` for the office and for the
   * section's class teacher; a subject teacher gets the subjects she takes there; anyone else gets none.
   */
  async editableSubjects(actor: Actor, cls: string, section: string): Promise<string[] | 'all'> {
    if (isOffice(actor.role)) return 'all';
    const isClassTeacher = await this.prisma.classSection.findFirst({
      where: { name: section, classTeacherId: actor.sub, class: { code: cls } },
      select: { id: true },
    });
    if (isClassTeacher) return 'all';
    const mine = await this.prisma.timetableEntry.findMany({
      where: { teacherId: actor.sub, class: cls, section },
      select: { subject: true },
      distinct: ['subject'],
    });
    return mine.map((m) => m.subject);
  }

  /** A timetable name such as "Mathematics / Computer Science" covers both of its subjects. */
  private covers(allowed: string[] | 'all', subject: string) {
    if (allowed === 'all') return true;
    const s = subject.toLowerCase();
    return allowed.some((a) => {
      const x = a.toLowerCase();
      return x === s || x.includes(s) || s.includes(x);
    });
  }

  assertMayEnter(allowed: string[] | 'all', subjects: string[]) {
    const denied = subjects.filter((s) => !this.covers(allowed, s));
    if (denied.length) throw new ForbiddenException(`You do not teach ${denied.join(', ')} in this class.`);
  }

  /** Everything the review screen needs: the sheet, who entered what, and the numbers to cross-check. */
  async sheet(q: { class: string; section: string; term: string }, actor: Actor) {
    if (!q.class || !q.section || !q.term) throw new BadRequestException('class, section and term are required.');
    const [students, scheme, editable] = await Promise.all([
      this.classStudents(q.class, q.section),
      this.exams.schemeFor(q.class, q.term),
      this.editableSubjects(actor, q.class, q.section),
    ]);
    const keyToIndex = new Map<string, number>();
    students.forEach((s, i) => [s.profileId, s.studentId, s.userId].forEach((k) => keyToIndex.set(k, i)));
    const rows = keyToIndex.size
      ? await this.prisma.examResult.findMany({ where: { term: q.term, studentId: { in: [...keyToIndex.keys()] } } })
      : [];

    const bySubject = new Map<string, typeof rows>();
    const marks: Record<string, Record<string, unknown>>[] = students.map(() => ({}) as Record<string, Record<string, unknown>>);
    for (const r of rows) {
      const i = keyToIndex.get(r.studentId);
      if (i === undefined) continue;
      (marks[i] as Record<string, unknown>)[r.subject] = {
        internal: r.internal, exam: r.exam, total: r.total, absent: r.absent, grade: r.grade, status: r.status,
      };
      (bySubject.get(r.subject) ?? bySubject.set(r.subject, []).get(r.subject)!).push(r);
    }

    const enteredIds = [...new Set(rows.map((r) => r.enteredById).filter((x): x is string => !!x))];
    const names = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: enteredIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
    );

    const subjects = [...bySubject.entries()].map(([subject, list]) => {
      const statuses = new Set(list.map((r) => r.status));
      const status: Status = statuses.size === 1 && statuses.has('published') ? 'published' : statuses.has('draft') ? 'draft' : statuses.has('submitted') ? 'submitted' : 'published';
      const scored = list.filter((r) => !r.absent).map((r) => r.total);
      const limits = scheme.forSubject(subject);
      const submittedAt = list.map((r) => r.submittedAt?.getTime() ?? 0).reduce((a, b) => Math.max(a, b), 0);
      return {
        subject,
        status,
        count: list.length,
        missing: Math.max(0, students.length - list.length),
        absent: list.filter((r) => r.absent).length,
        average: scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null,
        highest: scored.length ? Math.max(...scored) : null,
        lowest: scored.length ? Math.min(...scored) : null,
        enteredBy: names.get(list.find((r) => r.enteredById)?.enteredById ?? '') ?? null,
        submittedAt: submittedAt ? new Date(submittedAt).toISOString() : null,
        note: list.find((r) => r.reviewNote)?.reviewNote ?? null,
        theoryMax: limits.theoryMax,
        internalMax: limits.internalMax,
      };
    });

    return {
      class: q.class,
      section: q.section,
      term: q.term,
      editable,
      students: students.map((s, i) => ({ profileId: s.profileId, studentId: s.studentId, name: s.name, marks: marks[i] })),
      subjects,
    };
  }

  /** Teacher: send finished subjects to the office. Every pupil must have a mark first. */
  async submit(actor: Actor, body: { class: string; section: string; term: string; subjects?: string[] }) {
    const { class: cls, section, term } = body;
    if (!cls || !section || !term) throw new BadRequestException('class, section and term are required.');
    const allowed = await this.editableSubjects(actor, cls, section);
    const students = await this.classStudents(cls, section);
    const keys = students.flatMap((s) => [s.profileId, s.studentId]);
    const rows = await this.prisma.examResult.findMany({ where: { term, studentId: { in: keys } } });
    const wanted = (body.subjects?.length ? body.subjects : [...new Set(rows.map((r) => r.subject))]).filter((s) => this.covers(allowed, s));
    if (!wanted.length) throw new BadRequestException('There are no marks of yours to submit.');

    const problems: string[] = [];
    for (const subject of wanted) {
      const mine = rows.filter((r) => r.subject === subject);
      const pupils = new Set(mine.map((r) => students.find((s) => s.profileId === r.studentId || s.studentId === r.studentId)?.userId));
      if (pupils.size < students.length) problems.push(`${subject}: ${pupils.size} of ${students.length} pupils have marks`);
    }
    if (problems.length) throw new BadRequestException(`Fill in every pupil before submitting. ${problems.join('; ')}.`);

    const result = await this.prisma.examResult.updateMany({
      where: { term, subject: { in: wanted }, studentId: { in: keys }, status: 'draft' },
      data: { status: 'submitted', submittedAt: new Date(), reviewNote: null },
    });
    const office = await this.prisma.user.findMany({ where: { role: { in: ['admin', 'leader'] }, status: 'active' }, select: { id: true } });
    void this.notifications
      .notifyUsers(office.map((o) => o.id), 'Marks waiting for review', `${term} marks for ${cls}-${section} (${wanted.join(', ')}) are ready to check.`)
      .catch(() => undefined);
    return { submitted: result.count, subjects: wanted };
  }

  /** Office: every class-subject that is waiting to be checked. */
  async pending() {
    const rows = await this.prisma.examResult.findMany({
      where: { status: 'submitted' },
      select: { studentId: true, term: true, subject: true, enteredById: true, submittedAt: true },
    });
    if (!rows.length) return [];
    const ids = [...new Set(rows.map((r) => r.studentId))];
    const profiles = await this.prisma.studentProfile.findMany({
      where: { OR: [{ id: { in: ids } }, { studentId: { in: ids } }] },
      select: { id: true, studentId: true, class: true, section: true },
    });
    const classes = await loadClasses(this.prisma);
    const toCode = (v: string) => classes.find((c) => c.code === v || c.name === v || `Grade ${c.code}` === v)?.code ?? v;
    const byKey = new Map<string, { class: string; section: string }>();
    for (const p of profiles) {
      const v = { class: toCode(p.class), section: p.section ?? '' };
      byKey.set(p.id, v);
      byKey.set(p.studentId, v);
    }
    const teachers = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.enteredById).filter((x): x is string => !!x))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
    );
    const groups = new Map<string, { class: string; section: string; term: string; subject: string; pupils: number; enteredBy: string | null; submittedAt: Date | null }>();
    for (const r of rows) {
      const c = byKey.get(r.studentId);
      if (!c) continue;
      const key = `${c.class}|${c.section}|${r.term}|${r.subject}`;
      const g = groups.get(key) ?? { ...c, term: r.term, subject: r.subject, pupils: 0, enteredBy: teachers.get(r.enteredById ?? '') ?? null, submittedAt: r.submittedAt };
      g.pupils++;
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => (a.class + a.section).localeCompare(b.class + b.section, undefined, { numeric: true }) || a.subject.localeCompare(b.subject));
  }

  /** Office: send a subject back to its teacher with a reason. */
  async sendBack(actor: Actor, body: { class: string; section: string; term: string; subject: string; note: string }) {
    if (!isOffice(actor.role)) throw new ForbiddenException('Only the office can return marks.');
    if (!body.note?.trim()) throw new BadRequestException('Say what needs to be corrected.');
    const students = await this.classStudents(body.class, body.section);
    const keys = students.flatMap((s) => [s.profileId, s.studentId]);
    const rows = await this.prisma.examResult.findMany({ where: { term: body.term, subject: body.subject, studentId: { in: keys }, status: 'submitted' } });
    if (!rows.length) throw new NotFoundException('Nothing is waiting for review for that subject.');
    await this.prisma.examResult.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status: 'draft', reviewNote: body.note.trim(), reviewedById: actor.sub, reviewedAt: new Date() },
    });
    const teacher = rows.find((r) => r.enteredById)?.enteredById;
    if (teacher) {
      void this.notifications
        .notifyUsers([teacher], 'Marks returned', `${body.term} ${body.subject} for ${body.class}-${body.section}: ${body.note.trim()}`)
        .catch(() => undefined);
    }
    return { returned: rows.length };
  }

  /** Office: make submitted marks visible to parents and pupils. */
  async publish(actor: Actor, body: { class: string; section: string; term: string; subjects?: string[] }) {
    if (!isOffice(actor.role)) throw new ForbiddenException('Only the office can publish results.');
    const students = await this.classStudents(body.class, body.section);
    const keys = students.flatMap((s) => [s.profileId, s.studentId]);
    const result = await this.prisma.examResult.updateMany({
      // Rows the teachers sent in, plus rows the office typed in itself (the office is the reviewer).
      where: { term: body.term, studentId: { in: keys }, OR: [{ status: 'submitted' }, { status: 'draft', enteredById: actor.sub }], ...(body.subjects?.length ? { subject: { in: body.subjects } } : {}) },
      data: { status: 'published', reviewedById: actor.sub, reviewedAt: new Date(), reviewNote: null },
    });
    if (result.count > 0) {
      void this.notifications
        .notifyUsers(students.map((s) => s.userId), 'Results published', `${body.term} results are now available in the app.`)
        .catch(() => undefined);
    }
    return { published: result.count };
  }
}
