import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { FcmService } from './fcm.service';
import { AppSettingsService } from '../settings/app-settings.service';
import { classSpellings, loadClasses } from '../common/utils/class-keys';

@Injectable()
export class NotificationsService {
  constructor(
    private prisma: PrismaService,
    private fcm: FcmService,
    private settings: AppSettingsService,
  ) {}

  /**
   * Automated test runs create people and messages whose names start with "ZZ". They are saved in the app like any
   * other notification, but no phone or browser alert is sent for them outside production.
   */
  private isTestData(...texts: string[]) {
    return process.env.NODE_ENV !== 'production' && texts.some((x) => /(^|\s)ZZ[\s_-]/.test(x ?? ''));
  }

  /** Push is skipped when switched off, when the category is off, or during quiet hours. */
  private async pushAllowed(category: 'leave' | 'chat' | 'announcements'): Promise<boolean> {
    const n = (await this.settings.getConfig()).notifications;
    if (!n.pushEnabled) return false;
    if (category === 'leave' && !n.notifyLeave) return false;
    if (category === 'chat' && !n.notifyChat) return false;
    if (category === 'announcements' && !n.notifyAnnouncements) return false;
    if (n.quietHoursEnabled) {
      // Compare in the school's timezone, not the server's.
      const tz = (await this.prisma.schoolSettings.findUnique({
        where: { id: 'singleton' },
        select: { timezone: true },
      }))?.timezone ?? 'Asia/Kolkata';
      let now: string;
      try {
        now = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz,
        }).format(new Date());
      } catch {
        now = new Date().toTimeString().slice(0, 5);
      }
      const { quietStart: s, quietEnd: e } = n;
      const inQuiet = s <= e ? now >= s && now < e : now >= s || now < e;
      if (inQuiet) return false;
    }
    return true;
  }

  async createNotification(userId: string, title: string, message: string, type: string = 'info') {
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        title,
        message,
        type,
      },
    });

    // Send push notification
    const tokens = !this.isTestData(title, message) && (await this.pushAllowed(type === 'message' ? 'chat' : 'leave'))
      ? await this.prisma.fCMToken.findMany({
          where: { userId },
          select: { token: true },
        })
      : [];

    if (tokens.length > 0) {
      const result = await this.fcm.sendPushNotification(
        tokens.map((t) => t.token),
        title,
        message,
        { notificationId: notification.id },
      );

      if (result.invalidTokens.length > 0) {
        await this.cleanupInvalidTokens(result.invalidTokens);
      }
    }

    return notification;
  }

  async broadcastNotification(audience: 'parents' | 'staff' | 'both', title: string, message: string, targetClasses?: string[]) {
    const roles: string[] = [];
    if (audience === 'parents') roles.push('parent');
    else if (audience === 'staff') roles.push('teacher', 'admin', 'leader');
    else roles.push('parent', 'teacher', 'admin', 'leader');

    // Pupils' classes are stored as "10", "Grade 10" or "Grade X": match every spelling.
    const classFilter =
      targetClasses && targetClasses.length > 0 && audience === 'parents'
        ? classSpellings(await loadClasses(this.prisma), targetClasses)
        : null;

    const users = await this.prisma.user.findMany({
      where: { 
        role: { in: roles as any },
        ...(classFilter && { studentProfile: { class: { in: classFilter } } })
      },
      select: { id: true },
    });

    const userIds = users.map((u) => u.id);

    if (userIds.length === 0) {
      return { recipients: 0 };
    }

    // Create notifications in DB for everyone
    await this.prisma.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        title,
        message,
        type: 'alert',
      })),
    });

    // Get all tokens for these users
    const tokens = !this.isTestData(title, message) && (await this.pushAllowed('announcements'))
      ? await this.prisma.fCMToken.findMany({
          where: { userId: { in: userIds } },
          select: { token: true },
        })
      : [];

    if (tokens.length > 0) {
      const result = await this.fcm.sendPushNotification(
        tokens.map((t) => t.token),
        title,
        message,
      );

      if (result.invalidTokens.length > 0) {
        await this.cleanupInvalidTokens(result.invalidTokens);
      }
    }

    return { recipients: userIds.length };
  }

  /**
   * Create an in-app notification for each user and push it to their devices
   * in one multicast. Used for bulk sends such as homework. Never throws on a
   * push failure: the in-app notifications are already saved by then.
   */
  async notifyUsers(
    userIds: string[],
    title: string,
    message: string,
    category: 'announcements' | 'chat' | 'leave' = 'announcements',
    type = 'alert',
  ) {
    const ids = Array.from(new Set(userIds));
    if (ids.length === 0) {
      return { recipients: 0, devices: 0, pushed: 0, pushSkipped: false };
    }

    await this.prisma.notification.createMany({
      data: ids.map((userId) => ({ userId, title, message, type })),
    });

    if (this.isTestData(title, message) || !(await this.pushAllowed(category))) {
      return { recipients: ids.length, devices: 0, pushed: 0, pushSkipped: true };
    }

    const tokens = await this.prisma.fCMToken.findMany({
      where: { userId: { in: ids } },
      select: { token: true },
    });
    if (tokens.length === 0) {
      return { recipients: ids.length, devices: 0, pushed: 0, pushSkipped: false };
    }

    // FCM accepts at most 500 tokens per multicast call.
    const list = tokens.map((t) => t.token);
    let pushed = 0;
    const invalid: string[] = [];
    try {
      for (let i = 0; i < list.length; i += 500) {
        const result = await this.fcm.sendPushNotification(list.slice(i, i + 500), title, message);
        pushed += result.successCount;
        invalid.push(...result.invalidTokens);
      }
    } catch (error) {
      console.error('Bulk push failed:', error instanceof Error ? error.message : error);
    }
    if (invalid.length > 0) await this.cleanupInvalidTokens(invalid);

    return { recipients: ids.length, devices: list.length, pushed, pushSkipped: false };
  }

  async getUserNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markAsRead(userId: string, notificationId: string) {
    return this.prisma.notification.update({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  async registerToken(userId: string, token: string, device?: string) {
    return this.prisma.fCMToken.upsert({
      where: { token },
      update: { userId, updatedAt: new Date(), device },
      create: { userId, token, device },
    });
  }

  async deleteNotification(userId: string, id: string) {
    return this.prisma.notification.delete({
      where: { id, userId },
    });
  }

  async updateNotification(userId: string, id: string, data: { title?: string, message?: string }) {
    return this.prisma.notification.update({
      where: { id, userId },
      data,
    });
  }

  private async cleanupInvalidTokens(tokens: string[]) {
    try {
      await this.prisma.fCMToken.deleteMany({
        where: { token: { in: tokens } },
      });
      console.log(`Cleaned up ${tokens.length} invalid FCM tokens`);
    } catch (error) {
      console.error('Failed to cleanup invalid tokens:', error);
    }
  }
}
