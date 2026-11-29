import { Injectable } from '@nestjs/common';
import { appConfig } from '../config/app.config';
import type { DeviceInfo } from '../common/utils/user-agent.util';
import { PrismaService } from '../prisma.service';
import { AppSettingsService } from '../settings/app-settings.service';

const CACHE_MS = 10_000;
const TOUCH_EVERY_MS = 60_000;

/**
 * One UserSession row per signed-in device. Tokens carry the session id
 * (`sid`); the AuthGuard asks `isActive()` so a revoked device is signed out
 * on its next request.
 */
@Injectable()
export class SessionsService {
  private readonly cache = new Map<string, { at: number; ok: boolean }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AppSettingsService,
  ) {}

  async create(userId: string, device: DeviceInfo) {
    const { maxActiveDevices } = (await this.settings.getConfig()).security;

    // Keep at most `maxActiveDevices` live sessions: sign out the oldest extras.
    const active = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastActiveAt: 'asc' },
      select: { id: true },
    });
    const overflow = active.length - (maxActiveDevices - 1);
    if (overflow > 0) {
      const ids = active.slice(0, overflow).map((s) => s.id);
      await this.prisma.userSession.updateMany({
        where: { id: { in: ids } },
        data: { revokedAt: new Date(), revokedReason: 'device_limit' },
      });
      ids.forEach((id) => this.cache.delete(id));
    }

    return this.prisma.userSession.create({
      data: {
        userId,
        deviceName: device.deviceName,
        deviceType: device.deviceType,
        browser: device.browser,
        os: device.os,
        ip: device.ip,
        userAgent: device.userAgent,
        expiresAt: new Date(Date.now() + appConfig.refreshTokenTtlSeconds * 1000),
      },
    });
  }

  /** True when the session exists, is not revoked/expired and not idle too long. */
  async isActive(sid: string): Promise<boolean> {
    const hit = this.cache.get(sid);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.ok;

    const session = await this.prisma.userSession.findUnique({ where: { id: sid } });
    let ok = !!session && !session.revokedAt && session.expiresAt > new Date();

    if (ok && session) {
      const { idleTimeoutMinutes } = (await this.settings.getConfig()).security;
      const idleMs = Date.now() - session.lastActiveAt.getTime();
      if (idleMs > idleTimeoutMinutes * 60_000) {
        ok = false;
        await this.prisma.userSession.update({
          where: { id: sid },
          data: { revokedAt: new Date(), revokedReason: 'idle_timeout' },
        });
      } else if (idleMs > TOUCH_EVERY_MS) {
        await this.prisma.userSession.update({
          where: { id: sid },
          data: { lastActiveAt: new Date() },
        });
      }
    }

    this.cache.set(sid, { at: Date.now(), ok });
    if (this.cache.size > 5000) this.cache.clear();
    return ok;
  }

  async extend(sid: string) {
    await this.prisma.userSession.update({
      where: { id: sid },
      data: {
        lastActiveAt: new Date(),
        expiresAt: new Date(Date.now() + appConfig.refreshTokenTtlSeconds * 1000),
      },
    });
  }

  async list(userId: string, currentSid?: string) {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastActiveAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      deviceName: s.deviceName,
      deviceType: s.deviceType,
      browser: s.browser,
      os: s.os,
      ip: s.ip,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      current: s.id === currentSid,
    }));
  }

  async revoke(userId: string, sid: string, reason = 'revoked_by_user') {
    const result = await this.prisma.userSession.updateMany({
      where: { id: sid, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    this.cache.delete(sid);
    return result.count > 0;
  }

  async revokeOthers(userId: string, keepSid?: string, reason = 'revoked_by_user') {
    const others = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, ...(keepSid ? { id: { not: keepSid } } : {}) },
      select: { id: true },
    });
    if (!others.length) return 0;
    await this.prisma.userSession.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    others.forEach((o) => this.cache.delete(o.id));
    return others.length;
  }
}
