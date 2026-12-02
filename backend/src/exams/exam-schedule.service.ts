import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { classKeyMap, classSpellings, loadClasses, toClassCode } from '../common/utils/class-keys';
import { isOfficeRole } from '../common/utils/teaching';
import { loadScope } from '../common/utils/scope';
import { schoolNow } from '../common/school-time';

type Actor = { sub: string; role: string };

export type ScheduleEntryInput = {
  subject: string;
  examDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  duration?: string | number; // minutes
  hall?: string;
  invigilatorId?: string | null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The exam date sheet. The office builds one per class and term (paper, date, time, room, invigilator), saves it as a draft,
 * and publishes it: that is the moment parents, pupils and teachers are told. Nobody but the office sees a draft.
 */
@Injectable()
export class ExamScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async sectionsOf(classCode: string, wanted?: string[]) {
    const klass = await this.prisma.schoolClass.findUnique({ where: { code: classCode }, select: { code: true, name: true, sections: { select: { name: true }, orderBy: { name: 'asc' } } } });
    if (!klass) throw new NotFoundException('That class does not exist.');
    const all = klass.sections.map((s) => s.name);
    const picked = wanted?.length ? all.filter((s) => wanted.includes(s)) : all;
    if (!picked.length) throw new BadRequestException('Choose at least one section.');
    return { klass, sections: picked };
  }

  private validate(entries: ScheduleEntryInput[]) {
    if (!Array.isArray(entries) || entries.length === 0) throw new BadRequestException('Add at least one paper.');
    if (entries.length > 40) throw new BadRequestException('A date sheet can have at most 40 papers.');
    const problems: string[] = [];
    const seen = new Set<string>();
    entries.forEach((e, i) => {
      const row = `Paper ${i + 1}${e.subject ? ` (${e.subject})` : ''}`;
      if (!e.subject?.trim()) problems.push(`${row}: the subject is missing.`);
      else if (e.subject.trim().length > 80) problems.push(`${row}: the subject name is too long.`);
      if (!DATE_RE.test(e.examDate ?? '') || Number.isNaN(Date.parse(e.examDate))) problems.push(`${row}: choose a real date.`);
      if (!TIME_RE.test(e.startTime ?? '')) problems.push(`${row}: the start time must look like 09:30.`);
      const mins = Number(e.duration);
      if (!Number.isFinite(mins) || mins < 15 || mins > 360) problems.push(`${row}: the duration must be between 15 and 360 minutes.`);
      const key = e.subject?.trim().toLowerCase();
      if (key) { if (seen.has(key)) problems.push(`${row}: this subject is already on the sheet.`); seen.add(key); }
    });
    // two papers of one class may share a day but not overlap
    const byDay = new Map<string, { i: number; s: number; e: number }[]>();
    entries.forEach((e, i) => {
      if (!DATE_RE.test(e.examDate ?? '') || !TIME_RE.test(e.startTime ?? '')) return;
      const s = toMin(e.startTime); const d = Number(e.duration) || 0;
      (byDay.get(e.examDate) ?? byDay.set(e.examDate, []).get(e.examDate)!).push({ i, s, e: s + d });
    });
    for (const [day, list] of byDay) {
      list.sort((a, b) => a.s - b.s);
      for (let k = 1; k < list.length; k++) {
        if (list[k].s < list[k - 1].e) problems.push(`${entries[list[k].i].subject} and ${entries[list[k - 1].i].subject} overlap on ${fmt(day)}.`);
      }
    }
    if (problems.length) throw new BadRequestException(problems.slice(0, 8).join(' '));
  }

  /** The office's view: every row for a term, optionally one class. */
  async office(q: { term?: string; class?: string }) {
    const rows = await this.prisma.examSchedule.findMany({
      where: { ...(q.term ? { term: q.term } : {}), ...(q.class ? { class: q.class } : {}) },
      orderBy: [{ class: 'asc' }, { examDate: 'asc' }, { startTime: 'asc' }],
    });
    const ids = [...new Set(rows.map((r) => r.invigilatorId).filter((x): x is string => !!x))];
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, invigilator: r.invigilatorId ? names.get(r.invigilatorId) ?? null : null }));
  }

  /**
   * Saves the date sheet of one class for a term. It replaces what was saved for the chosen sections.
   * Papers that were already published stay published; new ones start as drafts until the office publishes.
   */
  async saveSheet(actor: Actor, body: { term: string; academicYear?: string; class: string; sections?: string[]; entries: ScheduleEntryInput[] }) {
    if (!body.term?.trim()) throw new BadRequestException('Choose the exam first.');
    this.validate(body.entries);
    const { sections } = await this.sectionsOf(body.class, body.sections);
    const today = schoolNow().date;

    // invigilators must be active teaching staff, and nobody can watch two rooms at once
    const invIds = [...new Set(body.entries.map((e) => e.invigilatorId).filter((x): x is string => !!x))];
    if (invIds.length) {
      const people = await this.prisma.user.findMany({ where: { id: { in: invIds }, status: 'active', role: { in: ['teacher', 'coordinator', 'leader', 'principal'] } }, select: { id: true } });
      if (people.length !== invIds.length) throw new BadRequestException('An invigilator must be an active member of staff.');
      for (const e of body.entries.filter((x) => x.invigilatorId)) {
        const s = toMin(e.startTime); const end = s + Number(e.duration);
        const clash = await this.prisma.examSchedule.findMany({
          where: { invigilatorId: e.invigilatorId!, examDate: e.examDate, NOT: { class: body.class, term: body.term } },
          select: { class: true, section: true, subject: true, startTime: true, duration: true },
        });
        const hit = clash.find((c) => { const cs = toMin(c.startTime); return s < cs + (Number(c.duration) || 0) && cs < end; });
        if (hit) throw new BadRequestException(`That invigilator is already watching ${hit.subject} for Grade ${hit.class}-${hit.section} at ${hit.startTime} on ${fmt(e.examDate)}.`);
      }
    }

    const year = body.academicYear?.trim() || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
    const existing = await this.prisma.examSchedule.findMany({ where: { class: body.class, section: { in: sections }, term: body.term } });
    const key = (r: { section: string; subject: string }) => `${r.section}|${r.subject.trim().toLowerCase()}`;
    const old = new Map(existing.map((r) => [key(r), r]));
    for (const e of body.entries) {
      for (const s of sections) {
        const prev = old.get(key({ section: s, subject: e.subject }));
        const unchanged = prev && prev.examDate === e.examDate && prev.startTime === e.startTime;
        if (!unchanged && e.examDate < today) throw new BadRequestException(`${e.subject}: the date ${fmt(e.examDate)} has already passed.`);
      }
    }
    await this.prisma.$transaction(async (tx) => {
      const keep = new Set<string>();
      for (const e of body.entries) {
        for (const s of sections) {
          const k = key({ section: s, subject: e.subject });
          keep.add(k);
          const data = {
            examDate: e.examDate, startTime: e.startTime, duration: String(Number(e.duration)), hall: e.hall?.trim() || null,
            invigilatorId: e.invigilatorId || null, subject: e.subject.trim(), academicYear: year,
          };
          const prev = old.get(k);
          if (prev) await tx.examSchedule.update({ where: { id: prev.id }, data });
          else await tx.examSchedule.create({ data: { ...data, class: body.class, section: s, term: body.term, status: 'draft' } });
        }
      }
      const gone = existing.filter((r) => !keep.has(key(r))).map((r) => r.id);
      if (gone.length) await tx.examSchedule.deleteMany({ where: { id: { in: gone } } });
    }, { timeout: 30_000, maxWait: 10_000 });
    return this.sheet(body.class, body.term);
  }

  /** One class's sheet as the builder shows it: papers (the same for every section) plus its status. */
  async sheet(cls: string, term: string) {
    const rows = await this.prisma.examSchedule.findMany({ where: { class: cls, term }, orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }] });
    const first = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!first.has(r.subject.toLowerCase())) first.set(r.subject.toLowerCase(), r);
    return {
      class: cls, term,
      sections: [...new Set(rows.map((r) => r.section))].sort(),
      status: rows.length === 0 ? 'none' : rows.every((r) => r.status === 'published') ? 'published' : rows.some((r) => r.status === 'published') ? 'partly published' : 'draft',
      entries: [...first.values()].sort((a, b) => (a.examDate + a.startTime).localeCompare(b.examDate + b.startTime)).map((r) => ({
        subject: r.subject, examDate: r.examDate, startTime: r.startTime, duration: r.duration ?? '', hall: r.hall ?? '', invigilatorId: r.invigilatorId ?? '',
      })),
    };
  }

  async removeSheet(cls: string, term: string) {
    const r = await this.prisma.examSchedule.deleteMany({ where: { class: cls, term } });
    return { removed: r.count };
  }

  /** Makes the drafts visible and tells the people who need to know. */
  async publish(actor: Actor, body: { term: string; class: string; sections?: string[]; renotify?: boolean }) {
    const rows = await this.prisma.examSchedule.findMany({ where: { class: body.class, term: body.term, ...(body.sections?.length ? { section: { in: body.sections } } : {}) } });
    if (!rows.length) throw new NotFoundException('There is no date sheet for that class and exam yet.');
    const drafts = rows.filter((r) => r.status !== 'published');
    if (!drafts.length && !body.renotify) throw new BadRequestException('Everything on this sheet is already published.');
    if (drafts.length) await this.prisma.examSchedule.updateMany({ where: { id: { in: drafts.map((r) => r.id) } }, data: { status: 'published', publishedAt: new Date() } });

    const sections = [...new Set(rows.map((r) => r.section))];
    const classes = await loadClasses(this.prisma);
    const [pupils, staff] = await Promise.all([
      this.prisma.user.findMany({ where: { role: 'parent', status: 'active', studentProfile: { class: { in: classSpellings(classes, [body.class]) }, section: { in: sections } } }, select: { id: true } }),
      this.staffFor(body.class, sections, rows.map((r) => r.invigilatorId).filter((x): x is string => !!x)),
    ]);
    const first = [...rows].sort((a, b) => (a.examDate + a.startTime).localeCompare(b.examDate + b.startTime))[0];
    const name = (await this.prisma.schoolClass.findUnique({ where: { code: body.class }, select: { name: true } }))?.name ?? `Grade ${body.class}`;
    const note = `${body.term} timetable for ${name} is out. First paper: ${first.subject} on ${fmt(first.examDate)} at ${first.startTime}.`;
    await this.notifications.notifyUsers([...pupils.map((p) => p.id), ...staff], drafts.length ? 'Exam timetable published' : 'Exam timetable updated', note, 'announcements', 'alert').catch(() => undefined);
    return { published: drafts.length, notified: pupils.length + staff.length };
  }

  /** Class teachers, subject teachers, wing coordinators and invigilators of those sections. */
  private async staffFor(cls: string, sections: string[], invigilators: string[]) {
    const [ct, tt, wings] = await Promise.all([
      this.prisma.classSection.findMany({ where: { class: { code: cls }, name: { in: sections }, classTeacherId: { not: null } }, select: { classTeacherId: true } }),
      this.prisma.timetableEntry.findMany({ where: { class: cls, section: { in: sections } }, select: { teacherId: true }, distinct: ['teacherId'] }),
      this.prisma.wing.findMany({ where: { coordinatorId: { not: null }, classes: { some: { code: cls } } }, select: { coordinatorId: true } }),
    ]);
    const ids = new Set<string>([...ct.map((x) => x.classTeacherId!), ...tt.map((x) => x.teacherId), ...wings.map((x) => x.coordinatorId!), ...invigilators]);
    const active = await this.prisma.user.findMany({ where: { id: { in: [...ids] }, status: 'active' }, select: { id: true } });
    return active.map((u) => u.id);
  }

  /**
   * What the signed-in person should see. A parent: their child's published papers. A teacher: the published papers of the classes
   * she takes or oversees, with her invigilation marked. The office: everything, drafts included.
   */
  async mine(actor: Actor) {
    const classes = await loadClasses(this.prisma);
    const map = classKeyMap(classes);
    let where: Record<string, unknown> = { status: 'published' };
    if (actor.role === 'parent') {
      const p = await this.prisma.studentProfile.findFirst({ where: { userId: actor.sub }, select: { class: true, section: true } });
      if (!p) return [];
      where = { status: 'published', class: toClassCode(map, p.class), section: p.section };
    } else if (!isOfficeRole(actor.role)) {
      const scope = await loadScope(this.prisma, actor);
      const pairs = [...scope.sections].map((k) => { const [c, s] = k.split('|'); return { class: c, section: s }; });
      where = { status: 'published', OR: [{ invigilatorId: actor.sub }, ...(pairs.length ? pairs : [])] };
    } else {
      where = {};
    }
    const rows = await this.prisma.examSchedule.findMany({ where, orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }] });
    const ids = [...new Set(rows.map((r) => r.invigilatorId).filter((x): x is string => !!x))];
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id, term: r.term, class: r.class, section: r.section, subject: r.subject, examDate: r.examDate, startTime: r.startTime,
      duration: r.duration ?? '', hall: r.hall ?? '', status: r.status,
      invigilator: r.invigilatorId ? names.get(r.invigilatorId) ?? '' : '',
      invigilating: r.invigilatorId === actor.sub,
    }));
  }

  /** The old per-class read, now showing parents only what has been published. */
  async byClass(actor: Actor | undefined, cls: string, section: string, term?: string) {
    const office = !!actor && isOfficeRole(actor.role);
    return this.prisma.examSchedule.findMany({
      where: { class: cls, section, ...(term ? { term } : {}), ...(office ? {} : { status: 'published' }) },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
    });
  }

  async guardTeacherWrite(role: string) {
    if (!isOfficeRole(role)) throw new ForbiddenException('Only the office can change the exam timetable.');
  }
}
