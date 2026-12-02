import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Homework } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { assertMayTeach } from '../common/utils/teaching';
import { inScope, loadScope } from '../common/utils/scope';
import { classKeyMap, loadClasses, toClassCode } from '../common/utils/class-keys';
import { schoolNow } from '../common/school-time';
import { NotificationsService } from '../notifications/notifications.service';
import { MessagingService } from '../messaging/messaging.service';

export class CreateHomeworkDto {
  title: string;
  description: string;
  subject: string;
  dueDate: string;
  class: string;
  section: string;
}

export class UpdateHomeworkDto {
  title?: string;
  description?: string;
  subject?: string;
  dueDate?: string;
  class?: string;
  section?: string;
}

export class SendHomeworkDto {
  /** Homework to send. Ignored when `pending` is true. */
  ids?: string[];
  /** Send everything that has not been sent yet. */
  pending?: boolean;
}

type Actor = { sub: string; role: string };

/** A save within this window after sending counts as the send itself, not an edit. */
const EDIT_GRACE_MS = 5000;

@Injectable()
export class HomeworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly messaging: MessagingService,
  ) {}

  private clean(data: UpdateHomeworkDto) {
    const out: UpdateHomeworkDto = {};
    for (const key of ['title', 'description', 'subject', 'dueDate', 'class', 'section'] as const) {
      const value = data[key];
      if (typeof value === 'string') out[key] = value.trim();
    }
    if (out.section) out.section = out.section.toUpperCase();
    return out;
  }

  async create(teacherId: string, data: CreateHomeworkDto, role = 'admin') {
    const clean = this.clean(data);
    if (!clean.title || !clean.subject || !clean.dueDate || !clean.class || !clean.section) {
      throw new BadRequestException('Title, subject, class, section and due date are required.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean.dueDate) || Number.isNaN(Date.parse(clean.dueDate))) {
      throw new BadRequestException('The due date must be a real date such as 2026-12-03.');
    }
    if (clean.dueDate < schoolNow().date) {
      throw new BadRequestException('The due date cannot be in the past.');
    }
    await assertMayTeach(this.prisma, { sub: teacherId, role }, clean.class, clean.section, clean.subject);
    const created = await this.prisma.homework.create({
      data: {
        title: clean.title,
        description: clean.description ?? '',
        subject: clean.subject,
        dueDate: clean.dueDate,
        class: clean.class,
        section: clean.section,
        teacherId,
      },
    });
    // Students read their homework as messages in the class conversation.
    await this.messaging.postHomework(created);
    return created;
  }

  /** Adds the teacher's name and a send status to each row. */
  private async decorate(rows: Homework[]) {
    const teacherIds = Array.from(new Set(rows.map((r) => r.teacherId)));
    const teachers = teacherIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: teacherIds } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(teachers.map((t) => [t.id, t.name]));

    return rows.map((row) => {
      let sendStatus: 'pending' | 'sent' | 'edited' = 'pending';
      if (row.sentAt) {
        sendStatus =
          row.updatedAt.getTime() - row.sentAt.getTime() > EDIT_GRACE_MS ? 'edited' : 'sent';
      }
      return { ...row, teacherName: names.get(row.teacherId) ?? 'Unknown teacher', sendStatus };
    });
  }

  async findByClass(cls: string, section: string) {
    const rows = await this.prisma.homework.findMany({
      where: { class: cls, section },
      orderBy: { createdAt: 'desc' },
    });
    return this.decorate(rows);
  }

  /** Teachers and coordinators see only the classes in their scope. Parents and the office are unchanged. */
  async limitTo<T extends { class: string; section: string }>(rows: T[], user: { sub: string; role: string }): Promise<T[]> {
    if (!['teacher', 'coordinator'].includes(user.role)) return rows;
    const [scope, classes] = await Promise.all([loadScope(this.prisma, user), loadClasses(this.prisma)]);
    const map = classKeyMap(classes);
    return rows.filter((r) => inScope(scope, toClassCode(map, r.class), r.section));
  }

  async findAll() {
    const rows = await this.prisma.homework.findMany({ orderBy: { createdAt: 'desc' } });
    return this.decorate(rows);
  }

  private async getOwned(id: string, actor: Actor) {
    const row = await this.prisma.homework.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Homework not found.');
    if (actor.role === 'teacher' && row.teacherId !== actor.sub) {
      throw new ForbiddenException('You can only change homework you posted yourself.');
    }
    return row;
  }

  async update(id: string, actor: Actor, data: UpdateHomeworkDto) {
    const existing = await this.getOwned(id, actor);
    const clean = this.clean(data);

    const next = { ...existing, ...clean };
    if (!next.title || !next.subject || !next.dueDate || !next.class || !next.section) {
      throw new BadRequestException('Title, subject, class, section and due date are required.');
    }

    const updated = await this.prisma.homework.update({
      where: { id },
      data: {
        title: next.title,
        description: next.description ?? '',
        subject: next.subject,
        dueDate: next.dueDate,
        class: next.class,
        section: next.section,
      },
    });
    if (existing.class !== updated.class || existing.section !== updated.section) {
      // Moved to another class: it belongs in that class's conversation now.
      await this.messaging.removeHomework(id);
      await this.messaging.postHomework(updated);
    } else {
      await this.messaging.updateHomework(updated);
    }
    return (await this.decorate([updated]))[0];
  }

  async delete(id: string, actor: Actor) {
    await this.getOwned(id, actor);
    const removed = await this.prisma.homework.delete({ where: { id } });
    await this.messaging.removeHomework(id);
    return removed;
  }

  private formatDue(dueDate: string) {
    // Due dates are plain calendar dates (YYYY-MM-DD). Format them in UTC so
    // the server's timezone cannot shift the day.
    const d = new Date(dueDate);
    if (Number.isNaN(d.getTime())) return dueDate;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  /**
   * Push homework to the students of each class. Items are grouped per
   * class and section so a student gets one notification, not one per subject.
   */
  async send(dto: SendHomeworkDto) {
    const rows = dto.pending
      ? await this.prisma.homework.findMany({ where: { sentAt: null }, orderBy: { createdAt: 'asc' } })
      : dto.ids?.length
        ? await this.prisma.homework.findMany({ where: { id: { in: dto.ids } }, orderBy: { createdAt: 'asc' } })
        : [];

    if (rows.length === 0) {
      throw new BadRequestException(
        dto.pending ? 'There is no unsent homework.' : 'Choose at least one homework to send.',
      );
    }

    const groups = new Map<string, Homework[]>();
    for (const row of rows) {
      const key = `${row.class}\u0000${row.section}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    const totals = { recipients: 0, devices: 0, pushed: 0 };
    let pushSkipped = false;
    const sentIds: string[] = [];
    const classes: { label: string; students: number; items: number }[] = [];
    const noStudents: string[] = [];

    for (const items of groups.values()) {
      const { class: cls, section } = items[0];
      const label = `${cls}-${section}`;

      const students = await this.prisma.user.findMany({
        where: {
          role: 'parent',
          status: 'active',
          studentProfile: {
            class: { equals: cls, mode: 'insensitive' },
            section: { equals: section, mode: 'insensitive' },
          },
        },
        select: { id: true },
      });

      if (students.length === 0) {
        noStudents.push(label);
        continue;
      }

      const title =
        items.length === 1 ? `New homework: ${items[0].subject}` : `Homework for Class ${label}`;
      const lines = items.map((h) =>
        items.length === 1
          ? `${h.title}. Due ${this.formatDue(h.dueDate)}`
          : `${h.subject}: ${h.title} (due ${this.formatDue(h.dueDate)})`,
      );
      const body = lines.join('\n').slice(0, 300);

      const result = await this.notifications.notifyUsers(
        students.map((s) => s.id),
        title,
        body,
        'announcements',
        'homework',
      );

      totals.recipients += result.recipients;
      totals.devices += result.devices;
      totals.pushed += result.pushed;
      pushSkipped = pushSkipped || result.pushSkipped;
      sentIds.push(...items.map((h) => h.id));
      classes.push({ label, students: students.length, items: items.length });
    }

    if (sentIds.length > 0) {
      await this.prisma.homework.updateMany({
        where: { id: { in: sentIds } },
        data: { sentAt: new Date() },
      });
    }

    return { sent: sentIds.length, classes, noStudents, pushSkipped, ...totals };
  }
}
