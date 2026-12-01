import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Roles that run the school office: they see and can write in every conversation. */
const OFFICE_ROLES = ['admin', 'leader', 'principal', 'coordinator', 'superadmin'] as const;
const isOffice = (role: string) => (OFFICE_ROLES as readonly string[]).includes(role);

export const MAX_MESSAGE_LENGTH = 4000;

export interface Actor {
  sub: string;
  role: string;
  name?: string;
}

export interface AttachmentInput {
  url: string;
  name?: string;
  type?: string;
  size?: number;
}

interface HomeworkLike {
  id: string;
  title: string;
  description: string;
  subject: string;
  dueDate: string;
  class: string;
  section: string;
  teacherId: string;
}

/**
 * Conversations
 *
 *   All Teachers   one group, the office and every teacher can write
 *   <Teacher>      one private line per teacher with the office
 *   Class X - A    one per class-section: the class teacher and the office write,
 *                  the pupils read
 *   custom groups  created by the office
 *
 * The first three are managed automatically from the user list and the class
 * teacher assignments, so they stay right as people join and leave.
 */
@Injectable()
export class MessagingService implements OnModuleInit {
  private readonly logger = new Logger(MessagingService.name);
  private lastSync = 0;
  private syncing: Promise<void> | null = null;

  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  // ─── Automatic groups ─────────────────────────────────────────────────

  /** Builds the automatic groups once the server is up, so the first visitor does not wait. */
  onModuleInit() {
    void this.ensureSystemGroups(true);
  }

  /**
   * Syncs the automatic groups. The first call (and any forced call) waits for
   * the result; later calls return at once and refresh in the background when
   * the last sync is over a minute old.
   */
  async ensureSystemGroups(force = false) {
    const fresh = Date.now() - this.lastSync < 60_000;
    if (!force && fresh) return;
    if (this.syncing) return force || this.lastSync === 0 ? this.syncing : undefined;
    const waitForIt = force || this.lastSync === 0;
    this.syncing = this.syncAll()
      .catch((err) => this.logger.error('Group sync failed', err instanceof Error ? err.stack : String(err)))
      .finally(() => {
        this.lastSync = Date.now();
        this.syncing = null;
      });
    return waitForIt ? this.syncing : undefined;
  }
  private async classKeyMap() {
    const classes = await this.prisma.schoolClass.findMany({
      select: { code: true, name: true },
    });
    const map = new Map<string, string>();
    for (const c of classes) {
      map.set(c.code.toLowerCase(), c.code);
      map.set(c.name.toLowerCase(), c.code);
      map.set(`grade ${c.code}`.toLowerCase(), c.code);
    }
    return map;
  }

  private async syncAll() {
    const [office, teachers, sections, profiles, classKey, slots, scholastic] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: { in: [...OFFICE_ROLES] as any }, status: 'active' },
        select: { id: true },
      }),
      this.prisma.user.findMany({
        where: { role: 'teacher', status: 'active' },
        select: { id: true, name: true },
      }),
      this.prisma.classSection.findMany({
        select: { name: true, classTeacherId: true, class: { select: { code: true, name: true } } },
      }),
      this.prisma.studentProfile.findMany({
        where: { user: { status: 'active' } },
        select: { userId: true, class: true, section: true },
      }),
      this.classKeyMap(),
      this.prisma.timetableEntry.findMany({
        select: { class: true, section: true, subject: true, teacherId: true, teacher: { select: { status: true } } },
        distinct: ['class', 'section', 'subject', 'teacherId'],
      }),
      this.prisma.subject.findMany({ where: { type: 'scholastic' }, select: { name: true } }),
    ]);
    const officeIds = office.map((u) => u.id);
    const scholasticNames = new Set(scholastic.map((s) => s.name));

    // Which groups should exist and who belongs in each.
    const desired = new Map<
      string,
      { name: string; kind: string; classCode?: string; section?: string; description: string; members: Map<string, string> }
    >();
    const add = (map: Map<string, string>, ids: string[], role: string) => {
      for (const id of ids) if (!map.has(id) || role === 'admin') map.set(id, role);
    };

    const staff = new Map<string, string>();
    add(staff, teachers.map((t) => t.id), 'member');
    add(staff, officeIds, 'admin');
    desired.set('staff:all', {
      name: 'All Teachers',
      kind: 'staff',
      description: 'Messages from the school office to every teacher.',
      members: staff,
    });

    for (const t of teachers) {
      const members = new Map<string, string>();
      add(members, [t.id], 'member');
      add(members, officeIds, 'admin');
      desired.set(`admin:${t.id}`, {
        name: t.name,
        kind: 'admin',
        description: `Private line between ${t.name} and the school office.`,
        members,
      });
    }

    const pupilsBySection = new Map<string, string[]>();
    for (const p of profiles) {
      const code = classKey.get(p.class.trim().toLowerCase()) ?? p.class;
      const key = `${code}:${p.section}`;
      pupilsBySection.set(key, [...(pupilsBySection.get(key) ?? []), p.userId]);
    }
    for (const s of sections) {
      const key = `${s.class.code}:${s.name}`;
      const pupils = pupilsBySection.get(key) ?? [];
      // Every section gets a conversation, even before its first pupil is enrolled,
      // so the office can see and open all of them.
      const members = new Map<string, string>();
      add(members, pupils, 'member');
      if (s.classTeacherId) add(members, [s.classTeacherId], 'admin');
      add(members, officeIds, 'admin');
      desired.set(`class:${key}`, {
        name: `${s.class.name} - ${s.name}`,
        kind: 'class',
        classCode: s.class.code,
        section: s.name,
        description: `Class messages for ${s.class.name} section ${s.name}.`,
        members,
      });
    }

    // One group per class-section and subject: the subject teacher(s) write, the pupils read.
    // Parallel electives ("Mathematics / Computer Science") and activities are not subjects of their own.
    const classNameOf = new Map(sections.map((s) => [s.class.code, s.class.name]));
    const subjectTeachers = new Map<string, Set<string>>();
    for (const slot of slots) {
      if (!scholasticNames.has(slot.subject)) continue;
      const key = `${slot.class}:${slot.section}:${slot.subject}`;
      const set = subjectTeachers.get(key) ?? new Set<string>();
      if (slot.teacherId && slot.teacher?.status === 'active') set.add(slot.teacherId);
      subjectTeachers.set(key, set);
    }
    for (const [key, teacherIds] of subjectTeachers) {
      const [code, section, ...rest] = key.split(':');
      const subject = rest.join(':');
      if (!pupilsBySection.has(`${code}:${section}`) && teacherIds.size === 0) continue;
      const members = new Map<string, string>();
      add(members, pupilsBySection.get(`${code}:${section}`) ?? [], 'member');
      add(members, [...teacherIds], 'admin');
      add(members, officeIds, 'admin');
      desired.set(`subject:${key}`, {
        name: `${classNameOf.get(code) ?? code} - ${section} · ${subject}`,
        kind: 'subject',
        classCode: code,
        section,
        description: `${subject} for ${classNameOf.get(code) ?? code} section ${section}. The subject teacher posts here.`,
        members,
      });
    }

    // Reconcile in a handful of bulk queries (the database is remote, so one
    // query per group would take over a minute).
    const existing = await this.prisma.group.findMany({
      where: { systemKey: { not: null } },
      select: { id: true, systemKey: true, name: true, members: { select: { id: true, userId: true, role: true } } },
    });
    const byKey = new Map(existing.map((g) => [g.systemKey as string, g]));

    const toCreate = [...desired].filter(([key]) => !byKey.has(key));
    if (toCreate.length) {
      await this.prisma.group.createMany({
        data: toCreate.map(([key, want]) => ({
          name: want.name,
          kind: want.kind,
          classCode: want.classCode,
          section: want.section,
          description: want.description,
          systemKey: key,
        })),
        skipDuplicates: true,
      });
      const created = await this.prisma.group.findMany({
        where: { systemKey: { in: toCreate.map(([key]) => key) } },
        select: { id: true, systemKey: true, name: true },
      });
      for (const g of created) byKey.set(g.systemKey as string, { ...g, members: [] });
    }

    const addRows: { groupId: string; userId: string; role: string }[] = [];
    const staleIds: string[] = [];
    const roleFixes: { id: string; role: string }[] = [];
    const renames: { id: string; name: string }[] = [];

    for (const [key, want] of desired) {
      const group = byKey.get(key);
      if (!group) continue;
      if (group.name !== want.name) renames.push({ id: group.id, name: want.name });
      const have = new Map(group.members.map((m) => [m.userId, m]));
      for (const [userId, role] of want.members) {
        const current = have.get(userId);
        if (!current) addRows.push({ groupId: group.id, userId, role });
        else if (current.role !== role) roleFixes.push({ id: current.id, role });
      }
      for (const m of group.members) if (!want.members.has(m.userId)) staleIds.push(m.id);
    }
    // Groups whose class or teacher no longer exists keep their history but empty out.
    for (const g of existing) {
      if (g.systemKey && !desired.has(g.systemKey)) staleIds.push(...g.members.map((m) => m.id));
    }

    for (let i = 0; i < addRows.length; i += 1000) {
      await this.prisma.groupMember.createMany({ data: addRows.slice(i, i + 1000), skipDuplicates: true });
    }
    if (staleIds.length) await this.prisma.groupMember.deleteMany({ where: { id: { in: staleIds } } });
    if (roleFixes.length || renames.length) {
      await this.prisma.$transaction([
        ...roleFixes.map((f) => this.prisma.groupMember.update({ where: { id: f.id }, data: { role: f.role } })),
        ...renames.map((r) => this.prisma.group.update({ where: { id: r.id }, data: { name: r.name } })),
      ]);
    }

    // Groups that lost all their pupils and have no history are removed; those with history stay.
    const orphanIds = existing.filter((g) => g.systemKey && !desired.has(g.systemKey)).map((g) => g.id);
    if (orphanIds.length) {
      await this.prisma.group.deleteMany({ where: { id: { in: orphanIds }, messages: { none: {} } } });
    }
  }
  // ─── Permissions ──────────────────────────────────────────────────────

  private async classTeacherOf(code: string | null, section: string | null) {
    if (!code || !section) return null;
    const row = await this.prisma.classSection.findFirst({
      where: { name: section, class: { code } },
      select: { classTeacherId: true },
    });
    return row?.classTeacherId ?? null;
  }

  private canPostIn(
    actor: Actor,
    group: { kind: string },
    classTeacherId: string | null,
    memberRole?: string | null,
  ): boolean {
    if (actor.role === 'parent') return false;
    if (group.kind === 'class') return isOffice(actor.role) || classTeacherId === actor.sub;
    // Subject groups: the office and the teachers of that subject (they are the group's admins).
    if (group.kind === 'subject') return isOffice(actor.role) || memberRole === 'admin';
    if (group.kind === 'staff') return isOffice(actor.role) || actor.role === 'teacher';
    return true; // admin line and custom groups: any member
  }

  private async assertMember(actor: Actor, groupId: string) {
    const group = await this.prisma.group.findUnique({
      where: { id: groupId },
      select: { id: true, name: true, kind: true, classCode: true, section: true },
    });
    if (!group) throw new NotFoundException('Conversation not found.');
    if (isOffice(actor.role)) return { ...group, memberRole: 'admin' as string | null };
    const member = await this.prisma.groupMember.findUnique({
      where: { userId_groupId: { userId: actor.sub, groupId } },
      select: { id: true, role: true },
    });
    if (!member) throw new ForbiddenException('You are not part of this conversation.');
    if (actor.role === 'parent' && group.kind !== 'class' && group.kind !== 'subject') {
      throw new ForbiddenException('Students can only open their class and subject conversations.');
    }
    return { ...group, memberRole: member.role as string | null };
  }

  // ─── Conversations list ───────────────────────────────────────────────

  async getGroups(actor: Actor) {
    await this.ensureSystemGroups();

    const where: Prisma.GroupWhereInput = isOffice(actor.role)
      ? {}
      : { members: { some: { userId: actor.sub } } };
    if (actor.role === 'parent') where.kind = { in: ['class', 'subject'] };

    // A pupil or teacher can be deleted while this runs. One retry is enough to see a consistent list.
    const load = () => Promise.all([
      this.prisma.group.findMany({
        where,
        include: {
          members: {
            include: { user: { select: { id: true, name: true, role: true, department: true } } },
          },
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.classSection.findMany({
        where: { classTeacherId: { not: null } },
        select: { name: true, classTeacherId: true, class: { select: { code: true } } },
      }),
    ]);
    const [groups, teachers] = await load().catch((e: unknown) => (String(e).includes('Inconsistent query result') ? load() : Promise.reject(e)));

    const ids = groups.map((g) => g.id);
    const lastMessages = ids.length
      ? await this.prisma.message.findMany({
          where: { groupId: { in: ids } },
          orderBy: [{ groupId: 'asc' }, { createdAt: 'desc' }],
          distinct: ['groupId'],
          select: {
            groupId: true,
            text: true,
            kind: true,
            attachmentName: true,
            createdAt: true,
            senderId: true,
            sender: { select: { name: true } },
          },
        })
      : [];
    const lastBy = new Map(lastMessages.map((m) => [m.groupId, m]));

    const teacherOf = new Map(teachers.map((t) => [`${t.class.code}:${t.name}`, t.classTeacherId as string]));

    const rows = groups.map((g) => {
      const last = lastBy.get(g.id);
      const classTeacherId = g.kind === 'class' ? teacherOf.get(`${g.classCode}:${g.section}`) ?? null : null;
      // The private teacher line reads "School Office" to the teacher and the
      // teacher's name to the office.
      const ownerId = g.systemKey?.startsWith('admin:') ? g.systemKey.slice(6) : null;
      const displayName = g.kind === 'admin' && ownerId === actor.sub ? 'School Office' : g.name;
      const preview = last
        ? last.kind === 'homework'
          ? `Homework: ${last.text.split('\n')[0]}`
          : last.text || (last.attachmentName ? `Attachment: ${last.attachmentName}` : '')
        : '';
      return {
        id: g.id,
        name: g.name,
        displayName,
        description: g.description,
        kind: g.kind,
        classCode: g.classCode,
        section: g.section,
        classTeacherId,
        canPost: this.canPostIn(actor, g, classTeacherId, g.members.find((m) => m.userId === actor.sub)?.role),
        members: g.members,
        _count: g._count,
        lastMessage: last
          ? { text: preview, at: last.createdAt, sender: last.sender?.name ?? '', senderId: last.senderId }
          : null,
      };
    });

    const rank: Record<string, number> = { staff: 0, admin: 1, class: 2, subject: 3, custom: 4 };
    return rows.sort((a, b) => {
      const at = a.lastMessage ? new Date(a.lastMessage.at).getTime() : 0;
      const bt = b.lastMessage ? new Date(b.lastMessage.at).getTime() : 0;
      if (at !== bt) return bt - at;
      if ((a.kind === 'class' || a.kind === 'subject') && a.kind === b.kind) {
        // School order: PRE KG, LKG, UKG, then Grade 1 to 12, then section.
        const order = (code: string | null) => {
          const c = (code ?? '').toUpperCase();
          if (c === 'PRE KG') return 0;
          if (c === 'LKG') return 1;
          if (c === 'UKG') return 2;
          return Number.isNaN(Number(c)) ? 99 : Number(c) + 2;
        };
        return order(a.classCode) - order(b.classCode) || (a.section ?? '').localeCompare(b.section ?? '') || a.displayName.localeCompare(b.displayName);
      }
      return (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9) || a.displayName.localeCompare(b.displayName, undefined, { numeric: true });
    });
  }

  // ─── Messages ─────────────────────────────────────────────────────────

  /** Oldest first. `before` (ISO time) pages back through history. */
  async getMessages(actor: Actor, groupId: string, opts: { before?: string; limit?: number } = {}) {
    await this.assertMember(actor, groupId);
    const limit = Math.min(Math.max(Number(opts.limit) || 80, 1), 200);
    const before = opts.before ? new Date(opts.before) : null;
    if (before && Number.isNaN(before.getTime())) {
      throw new BadRequestException('before must be a valid date.');
    }
    const rows = await this.prisma.message.findMany({
      where: { groupId, ...(before ? { createdAt: { lt: before } } : {}) },
      include: { sender: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.reverse();
  }

  async sendMessage(
    actor: Actor,
    groupId: string,
    body: { text?: string; attachment?: AttachmentInput },
  ) {
    const group = await this.assertMember(actor, groupId);
    const classTeacherId = group.kind === 'class' ? await this.classTeacherOf(group.classCode, group.section) : null;
    if (!this.canPostIn(actor, group, classTeacherId, group.memberRole)) {
      throw new ForbiddenException(
        group.kind === 'class'
          ? 'Only the class teacher and the school office can write in a class conversation.'
          : group.kind === 'subject'
            ? 'Only this subject\'s teacher and the school office can write here.'
            : 'You cannot write in this conversation.',
      );
    }

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const attachment = body.attachment;
    if (!text && !attachment) throw new BadRequestException('Write a message or attach a file.');
    if (text.length > MAX_MESSAGE_LENGTH) {
      throw new BadRequestException(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters.`);
    }
    if (attachment) {
      // Only files this server stored are accepted, never an arbitrary link.
      if (typeof attachment.url !== 'string' || !/^\/files\/chat\/[\w.-]+$/.test(attachment.url)) {
        throw new BadRequestException('That attachment was not uploaded through the school system.');
      }
      if (attachment.size !== undefined && (!Number.isFinite(attachment.size) || attachment.size > 2 * 1024 * 1024)) {
        throw new BadRequestException('Attachments can be at most 2 MB.');
      }
    }

    const message = await this.prisma.message.create({
      data: {
        text,
        senderId: actor.sub,
        groupId,
        ...(attachment
          ? {
              attachmentUrl: attachment.url,
              attachmentName: (attachment.name ?? 'attachment').slice(0, 200),
              attachmentType: (attachment.type ?? '').slice(0, 100),
              attachmentSize: attachment.size ?? null,
            }
          : {}),
      },
      include: { sender: { select: { id: true, name: true, role: true } } },
    });

    // Tell everyone else in the conversation. This runs after the reply is on
    // its way: the sender should not wait for dozens of notifications to be written.
    const preview = text || `Attachment: ${message.attachmentName}`;
    void this.prisma.groupMember
      .findMany({ where: { groupId, userId: { not: actor.sub } }, select: { userId: true } })
      .then((members) =>
        this.notificationsService.notifyUsers(
          members.map((m) => m.userId),
          group.name,
          `${message.sender.name}: ${preview.length > 80 ? `${preview.slice(0, 77)}...` : preview}`,
          'chat',
          'message',
        ),
      )
      .catch((err) =>
        this.logger.warn(`Message saved but notifying members failed: ${err instanceof Error ? err.message : err}`),
      );
    return message;
  }

  // ─── Custom groups ────────────────────────────────────────────────────

  async createGroup(actor: Actor, name: string, description: string) {
    if (!isOffice(actor.role)) {
      throw new ForbiddenException('Only the school office can create groups.');
    }
    const clean = (name ?? '').trim();
    if (!clean) throw new BadRequestException('Group name is required.');
    return this.prisma.group.create({
      data: {
        name: clean,
        description: (description ?? '').trim(),
        members: { create: { userId: actor.sub, role: 'admin' } },
      },
    });
  }

  async addMember(actor: Actor, groupId: string, userId: string) {
    const group = await this.prisma.group.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Group not found.');
    if (group.kind !== 'custom') {
      throw new BadRequestException('Members of this conversation are managed automatically.');
    }
    if (!isOffice(actor.role)) {
      const mine = await this.prisma.groupMember.findUnique({
        where: { userId_groupId: { userId: actor.sub, groupId } },
      });
      if (mine?.role !== 'admin') throw new ForbiddenException('Only a group admin can add members.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new NotFoundException('User not found.');
    return this.prisma.groupMember.upsert({
      where: { userId_groupId: { userId, groupId } },
      update: {},
      create: { groupId, userId, role: 'member' },
    });
  }

  /** Rename a custom group / change its description. Group admins and the office only. */
  async updateGroup(
    groupId: string,
    requester: { id: string; role: string },
    data: { name?: string; description?: string },
  ) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (!name) throw new BadRequestException('Group name is required.');

    const group = await this.prisma.group.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Group not found.');
    if (group.kind !== 'custom') {
      throw new BadRequestException('This conversation is managed automatically and cannot be renamed.');
    }

    const membership = await this.prisma.groupMember.findUnique({
      where: { userId_groupId: { userId: requester.id, groupId } },
    });
    if (!isOffice(requester.role) && membership?.role !== 'admin') {
      throw new ForbiddenException('Only a group admin can edit this group.');
    }

    return this.prisma.group.update({
      where: { id: groupId },
      data: {
        name,
        description: typeof data.description === 'string' ? data.description.trim() : group.description,
      },
    });
  }

  // ─── Homework in the class conversation ───────────────────────────────

  private homeworkText(hw: HomeworkLike) {
    const due = new Date(hw.dueDate);
    const dueText = Number.isNaN(due.getTime())
      ? hw.dueDate
      : due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return `${hw.subject}: ${hw.title}${hw.description ? `\n${hw.description}` : ''}\nDue ${dueText}`;
  }

  private async classGroupFor(code: string, section: string) {
    const key = `class:${code}:${section}`;
    let group = await this.prisma.group.findUnique({ where: { systemKey: key }, select: { id: true } });
    if (!group) {
      await this.ensureSystemGroups(true);
      group = await this.prisma.group.findUnique({ where: { systemKey: key }, select: { id: true } });
    }
    return group;
  }

  /** Posts a new homework item into its class conversation. Never throws. */
  async postHomework(hw: HomeworkLike) {
    try {
      const classKey = await this.classKeyMap();
      const code = classKey.get(hw.class.trim().toLowerCase()) ?? hw.class;
      const group = await this.classGroupFor(code, hw.section);
      if (!group) return;
      await this.prisma.message.create({
        data: {
          kind: 'homework',
          text: this.homeworkText(hw),
          senderId: hw.teacherId,
          groupId: group.id,
          meta: {
            homeworkId: hw.id,
            subject: hw.subject,
            title: hw.title,
            dueDate: hw.dueDate,
          },
        },
      });
    } catch (err) {
      this.logger.warn(`Could not post homework to the class chat: ${err instanceof Error ? err.message : err}`);
    }
  }

  async updateHomework(hw: HomeworkLike) {
    try {
      await this.prisma.message.updateMany({
        where: { kind: 'homework', meta: { path: ['homeworkId'], equals: hw.id } },
        data: {
          text: this.homeworkText(hw),
          meta: { homeworkId: hw.id, subject: hw.subject, title: hw.title, dueDate: hw.dueDate },
        },
      });
    } catch (err) {
      this.logger.warn(`Could not update the homework message: ${err instanceof Error ? err.message : err}`);
    }
  }

  async removeHomework(homeworkId: string) {
    try {
      await this.prisma.message.deleteMany({
        where: { kind: 'homework', meta: { path: ['homeworkId'], equals: homeworkId } },
      });
    } catch (err) {
      this.logger.warn(`Could not remove the homework message: ${err instanceof Error ? err.message : err}`);
    }
  }
}
