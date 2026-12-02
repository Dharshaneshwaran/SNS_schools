import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '@prisma/client';
import { schoolNow } from '../common/school-time';

export class CreateEntryDto {
  day: string;
  period: number;
  startTime: string;
  endTime: string;
  class: string;
  section: string;
  subject: string;
  teacherId: string;
  room?: string;
}

export type UpdateEntryDto = Partial<CreateEntryDto>;

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

@Injectable()
export class TimetableService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Substitutions for the current school week (Monday to Friday). A substitution names a date and a period; the
   * classes affected are the ones the absent teacher takes at that period.
   */
  private async weekCovers() {
    const d = new Date(`${schoolNow().date}T00:00:00Z`);
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
    const dates = DAYS.map((_, i) => new Date(monday.getTime() + i * 86_400_000).toISOString().slice(0, 10));
    const rows = await this.prisma.substitution.findMany({
      where: { date: { in: dates } },
      include: { absentTeacher: { select: { id: true, name: true } }, substituteTeacher: { select: { id: true, name: true } } },
    });
    return rows.map((r) => ({
      date: r.date,
      day: DAYS[dates.indexOf(r.date)],
      period: r.period,
      absentId: r.absentTeacherId,
      absentName: r.absentTeacher.name,
      subId: r.substituteTeacherId,
      subName: r.substituteTeacher.name,
      status: r.status,
      notes: r.notes ?? '',
    }));
  }

  /** "10-A" -> { class: "10", section: "A" }; null when no class picked. */
  private parseClassLabel(label?: string | null) {
    if (!label) return null;
    const idx = label.lastIndexOf('-');
    if (idx <= 0) return { class: label.trim(), section: '' };
    return {
      class: label.slice(0, idx).trim(),
      section: label.slice(idx + 1).trim(),
    };
  }

  /**
   * The weekly grid. Pass `classLabel` ("10-A") to scope it to one class -
   * without it every class's slots are returned so the master view works.
   */
  async getTimetable(classLabel?: string, teacherId?: string) {
    const parsed = this.parseClassLabel(classLabel);

    const where: Prisma.TimetableEntryWhereInput = {};
    if (teacherId) {
      where.teacherId = teacherId; // one person's week, across every class she takes
    } else if (parsed) {
      where.class = parsed.class;
      if (parsed.section) where.section = parsed.section;
    }

    const [entries, structure, extraLabels, teacherCount, teachers, subjects, covers] =
      await Promise.all([
        this.prisma.timetableEntry.findMany({
          where,
          include: { teacher: { select: { id: true, name: true, status: true } } },
          orderBy: [{ day: 'asc' }, { period: 'asc' }],
        }),
        // The class list follows the academic structure (Academics > Classes),
        // so a class shows up here as soon as it exists, not once it has pupils.
        this.prisma.schoolClass.findMany({
          select: { code: true, sortOrder: true, sections: { select: { name: true }, orderBy: { name: 'asc' } } },
          orderBy: { sortOrder: 'asc' },
        }),
        this.prisma.timetableEntry.findMany({
          select: { class: true, section: true },
          distinct: ['class', 'section'],
        }),
        this.prisma.user.count({ where: { role: 'teacher', status: 'active' } }),
        this.prisma.user.findMany({
          where: { role: { in: ['teacher', 'coordinator', 'leader'] }, status: 'active' },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.subject.findMany({
          select: { name: true, type: true, sortOrder: true },
          orderBy: { sortOrder: 'asc' },
        }),
        this.weekCovers(),
      ]);

    // Older rows store "9:00 AM" and new ones store "08:00"; render both
    // the same way so the grid never mixes 12-hour and 24-hour clocks.
    const TYPE_PRIORITY: Record<string, number> = {
      scholastic: 0,
      'co-scholastic': 1,
      assessment: 2,
    };
    const orderedSubjects = [...subjects].sort(
      (a, b) =>
        (TYPE_PRIORITY[a.type] ?? 9) - (TYPE_PRIORITY[b.type] ?? 9) ||
        a.sortOrder - b.sortOrder,
    );

    const label = (cls: string, section: string) => (section ? `${cls}-${section}` : cls);
    const classLabels: string[] = [];
    for (const c of structure) {
      for (const s of c.sections) classLabels.push(label(c.code, s.name));
    }
    // Keep classes that have a timetable but are missing from the structure.
    for (const e of extraLabels) {
      const l = label(e.class, e.section);
      if (!classLabels.includes(l)) classLabels.push(l);
    }

    // Periods this person covers for an absent colleague this week (teacher view only).
    const covering: typeof entries = [];
    if (teacherId) {
      for (const c of covers.filter((x) => x.subId === teacherId)) {
        const theirs = await this.prisma.timetableEntry.findMany({
          where: { teacherId: c.absentId, day: c.day, period: c.period },
          include: { teacher: { select: { id: true, name: true, status: true } } },
        });
        for (const e of theirs) covering.push({ ...e, id: `cover-${c.date}-${e.id}`, teacherId, teacher: { id: teacherId, name: `Cover for ${c.absentName}`, status: 'active' } } as (typeof entries)[number]);
      }
    }
    const coverOf = (e: { day: string; period: number; teacherId: string }) =>
      covers.find((c) => c.day === e.day && c.period === e.period && c.absentId === e.teacherId);

    const schedule = DAYS.map((day) => ({
      day,
      periods: [...entries, ...covering]
        .filter((e) => e.day === day)
        .sort((a, b) => a.period - b.period)
        .map((e) => ({
          id: e.id,
          period: e.period,
          day: e.day,
          startTime: e.startTime,
          endTime: e.endTime,
          time:
            e.startTime && e.endTime
              ? `${this.formatClock(e.startTime)} - ${this.formatClock(e.endTime)}`
              : '',
          subject: e.subject,
          grade: `${e.class}${e.section ? `-${e.section}` : ''}`,
          class: e.class,
          section: e.section,
          room: e.room,
          teacherId: e.teacherId,
          teacher: coverOf(e) && !String(e.id).startsWith('cover-') ? `${coverOf(e)!.subName} (cover)` : e.teacher?.status === 'inactive' ? '' : (e.teacher?.name ?? ''),
          unassigned: e.teacher?.status === 'inactive',
          // Set when a substitution changes who takes this period this week.
          cover: String(e.id).startsWith('cover-')
            ? { kind: 'covering', date: covers.find((c) => c.day === e.day && c.period === e.period && c.subId === teacherId)?.date ?? '' }
            : coverOf(e)
              ? { kind: 'covered', by: coverOf(e)!.subName, date: coverOf(e)!.date }
              : undefined,
        })),
    }));

    return {
      weekLabel: `${new Date().getFullYear()} Academic Schedule`,
      // Conflicts are rejected on write, so this only ever reports legacy
      // rows written before the checks existed.
      conflicts: this.findConflicts(entries),
      schedule,
      metadata: {
        classes: classLabels,
        activeTeachers: teacherCount,
        teachers,
        subjects: orderedSubjects.map((s) => s.name),
        selectedClass: classLabel ?? '',
        selectedTeacher: teacherId ?? '',
        covers,
      },
    };
  }

  /**
   * Render a stored clock value as 12-hour time. Accepts both the legacy
   * "9:00 AM" rows and the "08:00" form new entries are validated against.
   */
  private formatClock(value: string): string {
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(
      String(value).trim(),
    );
    if (!match) return value;

    const minutes = match[2];
    const suffix = match[3]?.toLowerCase();
    let hour = Number(match[1]);

    if (suffix) return `${hour}:${minutes} ${suffix}`;

    if (hour === 0) hour = 12;
    const period = hour >= 12 ? 'PM' : 'AM';
    const twelveHour = hour > 12 ? hour - 12 : hour;
    return `${twelveHour}:${minutes} ${period}`;
  }

  /**
   * Duplicate day/period bookings, reported rather than silently hidden.
   * A teacher in two sections of the same grade for the same subject is one
   * combined class (Grade 10, the 11/12 electives), not a clash. The inactive
   * placeholder that stands in for "teacher not allotted yet" never clashes.
   */
  private findConflicts(
    entries: {
      day: string;
      period: number;
      class: string;
      section: string;
      subject: string;
      teacherId: string;
      teacher?: { status?: string } | null;
    }[],
  ) {
    const seenSlots = new Set<string>();
    const teacherSlots = new Map<string, { cls: string; subject: string }>();
    const conflicts: string[] = [];
    for (const e of entries) {
      const slot = `${e.day} period ${e.period} for ${e.class}-${e.section}`;
      if (seenSlots.has(slot)) conflicts.push(slot);
      else seenSlots.add(slot);

      if (e.teacher?.status === 'inactive') continue;
      const key = `${e.day} period ${e.period} (teacher ${e.teacherId})`;
      const prev = teacherSlots.get(key);
      if (!prev) {
        teacherSlots.set(key, { cls: e.class, subject: e.subject });
      } else if (prev.cls !== e.class || prev.subject !== e.subject) {
        conflicts.push(key);
      }
    }
    return conflicts;
  }

  async getTeacherTimetable(teacherId: string) {
    const pick = { id: true, day: true, period: true, startTime: true, endTime: true, subject: true, class: true, section: true } as const;
    const [rows, covers] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { teacherId }, orderBy: [{ period: 'asc' }], select: pick }),
      this.weekCovers(),
    ]);
    const time = (r: { startTime: string; endTime: string }) => (r.startTime && r.endTime ? `${this.formatClock(r.startTime)} - ${this.formatClock(r.endTime)}` : '');
    const own = rows.map((r) => ({ ...r, time: time(r) }));
    // Periods she covers this week appear as extra lessons on their day.
    const extra: (typeof own[number] & { cover: string })[] = [];
    for (const c of covers.filter((x) => x.subId === teacherId)) {
      const theirs = await this.prisma.timetableEntry.findMany({ where: { teacherId: c.absentId, day: c.day, period: c.period }, select: pick });
      for (const r of theirs) extra.push({ ...r, id: `cover-${c.date}-${r.id}`, subject: `${r.subject} (cover for ${c.absentName})`, time: time(r), cover: c.date });
    }
    return [...own, ...extra];
  }

  async getStudentTimetable(cls: string, section: string) {
    const [rows, covers] = await Promise.all([
      this.prisma.timetableEntry.findMany({
        where: { class: cls, section },
        orderBy: [{ day: 'asc' }, { period: 'asc' }],
        include: { teacher: { select: { name: true } } },
      }),
      this.weekCovers(),
    ]);
    // A substitute takes over for the week's date: show her name in place of the absent teacher.
    return rows.map((r) => {
      const c = covers.find((x) => x.day === r.day && x.period === r.period && x.absentId === r.teacherId);
      return c ? { ...r, teacher: { name: `${c.subName} (cover)` }, cover: { by: c.subName, date: c.date } } : r;
    });
  }

  private assertDay(day: string) {
    if (!DAYS.includes(day)) {
      throw new BadRequestException(
        `day must be one of ${DAYS.join(', ')}.`,
      );
    }
  }

  private assertTimes(startTime: string, endTime: string) {
    if (!startTime || !endTime) {
      throw new BadRequestException('startTime and endTime are required.');
    }
    // "HH:MM" - reject nonsense rather than storing it.
    const pattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!pattern.test(startTime) || !pattern.test(endTime)) {
      throw new BadRequestException('Times must be in HH:MM format.');
    }
    if (endTime <= startTime) {
      throw new BadRequestException('endTime must be after startTime.');
    }
  }

  /** Refuse to double-book a class-section or a teacher. */
  private async assertFree(data: {
    day: string;
    period: number;
    class: string;
    section: string;
    subject: string;
    teacherId: string;
  }, ignoreId?: string) {
    const base = { day: data.day, period: data.period };
    const clash = (id?: string) => (id ? { not: id } : undefined);

    const classClash = await this.prisma.timetableEntry.findFirst({
      where: {
        ...base,
        class: data.class,
        section: data.section,
        id: clash(ignoreId),
      },
    });
    if (classClash) {
      throw new ConflictException(
        `${data.class}-${data.section} already has a lesson on ${data.day} period ${data.period}.`,
      );
    }

    // Teaching the same subject to another section of this grade in the same
    // period is one combined class (e.g. Grade 10), not a double booking.
    const teacherClash = await this.prisma.timetableEntry.findFirst({
      where: {
        ...base,
        teacherId: data.teacherId,
        id: clash(ignoreId),
        NOT: { class: data.class, subject: data.subject },
      },
    });
    if (teacherClash) {
      throw new ConflictException(
        `That teacher is already teaching on ${data.day} period ${data.period}.`,
      );
    }
  }

  async createEntry(data: CreateEntryDto) {
    this.assertDay(data.day);
    this.assertTimes(data.startTime, data.endTime);

    const period = Number(data.period);
    if (!Number.isInteger(period) || period < 1 || period > 12) {
      throw new BadRequestException('period must be an integer between 1 and 12.');
    }
    if (!data.class || !data.subject || !data.teacherId) {
      throw new BadRequestException('class, subject and teacherId are required.');
    }

    const teacher = await this.prisma.user.findUnique({
      where: { id: data.teacherId },
    });
    if (!teacher) throw new NotFoundException('Teacher not found.');

    await this.assertFree({ ...data, period, class: data.class, section: data.section ?? '', subject: data.subject });

    return this.prisma.timetableEntry.create({
      data: {
        day: data.day,
        period,
        startTime: data.startTime,
        endTime: data.endTime,
        class: data.class,
        section: data.section ?? '',
        subject: data.subject,
        room: data.room ?? '',
        teacherId: data.teacherId,
      },
      include: { teacher: { select: { name: true } } },
    });
  }

  async updateEntry(id: string, data: UpdateEntryDto) {
    const existing = await this.prisma.timetableEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Timetable entry not found.');

    const merged = { ...existing, ...data };
    this.assertDay(merged.day);
    this.assertTimes(merged.startTime, merged.endTime);

    const period = Number(merged.period);
    if (!Number.isInteger(period) || period < 1 || period > 12) {
      throw new BadRequestException('period must be an integer between 1 and 12.');
    }

    await this.assertFree(
      {
        day: merged.day,
        period,
        class: merged.class,
        section: merged.section,
        subject: merged.subject,
        teacherId: merged.teacherId,
      },
      id,
    );

    return this.prisma.timetableEntry.update({
      where: { id },
      data: {
        day: merged.day,
        period,
        startTime: merged.startTime,
        endTime: merged.endTime,
        class: merged.class,
        section: merged.section,
        subject: merged.subject,
        room: merged.room ?? '',
        teacherId: merged.teacherId,
      },
      include: { teacher: { select: { name: true } } },
    });
  }

  async deleteEntry(id: string) {
    const existing = await this.prisma.timetableEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Timetable entry not found.');
    return this.prisma.timetableEntry.delete({ where: { id } });
  }
}
