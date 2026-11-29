import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

export interface AuditEntry {
  userId?: string | null;
  userName?: string;
  userRole?: string;
  action: string;
  entity?: string;
  entityId?: string;
  status?: 'success' | 'failure';
  details?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

export interface AuditQuery {
  page?: number;
  pageSize?: number;
  action?: string;
  userId?: string;
  status?: string;
  q?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Fire-and-forget safe: an audit failure must never break the request. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: entry.userId ?? null,
          userName: entry.userName ?? '',
          userRole: entry.userRole ?? '',
          action: entry.action.slice(0, 120),
          entity: (entry.entity ?? '').slice(0, 80),
          entityId: (entry.entityId ?? '').slice(0, 80),
          status: entry.status ?? 'success',
          details: (entry.details as Prisma.InputJsonValue) ?? undefined,
          ip: (entry.ip ?? '').slice(0, 64),
          userAgent: (entry.userAgent ?? '').slice(0, 400),
        },
      });
    } catch (err) {
      this.logger.warn(`Could not write audit log: ${(err as Error).message}`);
    }
  }

  private buildWhere(query: AuditQuery): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) where.action = { startsWith: query.action };
    if (query.userId) where.userId = query.userId;
    if (query.status === 'success' || query.status === 'failure') where.status = query.status;
    if (query.q) {
      where.OR = [
        { userName: { contains: query.q, mode: 'insensitive' } },
        { action: { contains: query.q, mode: 'insensitive' } },
        { entity: { contains: query.q, mode: 'insensitive' } },
        { ip: { contains: query.q } },
      ];
    }
    const range: Prisma.DateTimeFilter = {};
    if (query.from && !Number.isNaN(Date.parse(query.from))) range.gte = new Date(query.from);
    if (query.to && !Number.isNaN(Date.parse(query.to))) {
      const to = new Date(query.to);
      to.setHours(23, 59, 59, 999);
      range.lte = to;
    }
    if (range.gte || range.lte) where.createdAt = range;
    return where;
  }

  async list(query: AuditQuery) {
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 25, 1), 100);
    const page = Math.max(Number(query.page) || 1, 1);
    const where = this.buildWhere(query);
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { items, total, page, pageSize, totalPages: Math.max(Math.ceil(total / pageSize), 1) };
  }

  /** CSV capped at 10,000 rows so a huge export can't exhaust memory. */
  async exportCsv(query: AuditQuery): Promise<string> {
    const rows = await this.prisma.auditLog.findMany({
      where: this.buildWhere(query),
      orderBy: { createdAt: 'desc' },
      take: 10_000,
    });
    const esc = (v: unknown) => {
      let s = v === null || v === undefined ? '' : String(v);
      // Neutralise spreadsheet formula injection.
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Time', 'User', 'Role', 'Action', 'Entity', 'Entity ID', 'Status', 'IP', 'Details'];
    const lines = rows.map((r) =>
      [
        r.createdAt.toISOString(),
        r.userName,
        r.userRole,
        r.action,
        r.entity,
        r.entityId,
        r.status,
        r.ip,
        r.details ? JSON.stringify(r.details) : '',
      ]
        .map(esc)
        .join(','),
    );
    return [header.join(','), ...lines].join('\r\n');
  }

  async purgeOlderThan(days: number) {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await this.prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
    return result.count;
  }

  recentLogins(userId: string, take = 10) {
    return this.prisma.auditLog.findMany({
      where: { userId, action: { in: ['auth.login', 'auth.login_failed'] } },
      orderBy: { createdAt: 'desc' },
      take,
      select: { id: true, action: true, status: true, ip: true, userAgent: true, createdAt: true, details: true },
    });
  }
}
