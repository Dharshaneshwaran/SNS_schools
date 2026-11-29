import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { appConfig } from '../config/app.config';
import { hashPassword, needsRehash, verifyPassword } from '../common/utils/password.util';
import { clientIp, parseDevice } from '../common/utils/user-agent.util';
import { PrismaService } from '../prisma.service';
import { AppSettingsService } from '../settings/app-settings.service';
import { UsersService } from '../users/users.service';
import type { AuthSession, AuthTokenPayload, LoginDto } from './auth.types';
import { MailService } from './mail.service';
import { SessionsService } from './sessions.service';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
    private readonly mail: MailService,
  ) {}

  /** Throws when the new password breaks the rules configured in Settings > Security. */
  async assertPasswordPolicy(password: string) {
    const { minPasswordLength, requireComplexPassword } = (await this.settings.getConfig()).security;
    if (!password || password.length < minPasswordLength) {
      throw new UnprocessableEntityException(
        `New password must be at least ${minPasswordLength} characters.`,
      );
    }
    if (
      requireComplexPassword &&
      !(/[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password))
    ) {
      throw new UnprocessableEntityException(
        'New password must contain an uppercase letter, a lowercase letter and a number.',
      );
    }
  }

  /** Counts recent failures for this identifier (stored in the audit log, so it survives restarts). */
  private async assertNotLockedOut(identifier: string, req?: Request) {
    const { maxFailedLogins, lockoutMinutes } = (await this.settings.getConfig()).security;
    const since = new Date(Date.now() - lockoutMinutes * 60_000);

    const lastSuccess = await this.prisma.auditLog.findFirst({
      where: { action: 'auth.login', details: { path: ['identifier'], equals: identifier } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const from = lastSuccess && lastSuccess.createdAt > since ? lastSuccess.createdAt : since;

    const failures = await this.prisma.auditLog.count({
      where: {
        action: 'auth.login_failed',
        createdAt: { gt: from },
        details: { path: ['identifier'], equals: identifier },
      },
    });

    if (failures >= maxFailedLogins) {
      void this.audit.log({
        action: 'auth.login_blocked',
        status: 'failure',
        details: { identifier },
        ip: req ? clientIp(req) : '',
        userAgent: String(req?.headers['user-agent'] ?? ''),
      });
      throw new HttpException(
        `Too many failed attempts. Try again in ${lockoutMinutes} minutes or reset your password.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async login(payload: LoginDto, req?: Request): Promise<AuthSession> {
    const email = payload.email?.trim() ?? '';
    const password = payload.password ?? '';

    if (!email || !password) {
      throw new UnprocessableEntityException(
        'Email and password are required.',
      );
    }

    const identifier = email.toLowerCase();
    await this.assertNotLockedOut(identifier, req);

    const user = await this.usersService.findByIdentifier(email);

    if (!user || !verifyPassword(password, user.password)) {
      void this.audit.log({
        userId: user?.id ?? null,
        userName: user?.name ?? '',
        userRole: user?.role ?? '',
        action: 'auth.login_failed',
        status: 'failure',
        details: { identifier },
        ip: req ? clientIp(req) : '',
        userAgent: String(req?.headers['user-agent'] ?? ''),
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    // Upgrade legacy plaintext passwords to a salted hash on first successful login.
    if (needsRehash(user.password)) {
      await this.usersService.updatePassword(user.id, password);
    }

    const session = await this.createSession(user, req);
    void this.audit.log({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'auth.login',
      details: { identifier, sessionId: session.sessionId },
      ip: req ? clientIp(req) : '',
      userAgent: String(req?.headers['user-agent'] ?? ''),
    });
    return session;
  }

  async refresh(refreshToken?: string): Promise<AuthSession> {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required.');
    }

    const payload = this.verifyToken(
      refreshToken,
      appConfig.refreshSecret,
      'refresh',
    );
    const user = await this.usersService.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    if (payload.sid) {
      if (!(await this.sessions.isActive(payload.sid))) {
        throw new UnauthorizedException('This session has ended. Please sign in again.');
      }
      await this.sessions.extend(payload.sid);
      return this.buildSession(user, payload.sid);
    }

    // Token from before device tracking: attach it to a fresh session record.
    return this.createSession(user);
  }

  async logout(userId: string, sid?: string, req?: Request) {
    if (sid) await this.sessions.revoke(userId, sid, 'logout');
    void this.audit.log({
      userId,
      action: 'auth.logout',
      details: { sessionId: sid },
      ip: req ? clientIp(req) : '',
      userAgent: String(req?.headers['user-agent'] ?? ''),
    });
    return { message: 'Signed out.' };
  }

  // ─── Forgot / reset password ──────────────────────────────────────────

  async forgotPassword(identifier: string | undefined, req?: Request) {
    const generic = {
      message: 'If an account exists for that email, a reset link has been sent.',
    } as { message: string; devResetLink?: string };

    const value = identifier?.trim();
    if (!value) throw new UnprocessableEntityException('Email is required.');

    const user = await this.usersService.findByIdentifier(value);
    if (!user) {
      void this.audit.log({
        action: 'auth.forgot_password',
        status: 'failure',
        details: { identifier: value.toLowerCase(), reason: 'unknown_account' },
        ip: req ? clientIp(req) : '',
      });
      return generic;
    }

    // At most 3 reset mails per hour per account.
    const recent = await this.prisma.passwordResetToken.count({
      where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
    });
    if (recent >= 3) return generic;

    await this.prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    const token = randomBytes(32).toString('base64url');
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(token),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        ip: req ? clientIp(req) : '',
      },
    });

    const link = `${appConfig.publicWebUrl.replace(/\/$/, '')}/reset-password?token=${token}`;
    const sent = await this.mail.send(
      user.email,
      'Reset your SNS Academy ERP password',
      `Hello ${user.name},\n\nUse this link to choose a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
      `<p>Hello ${this.escapeHtml(user.name)},</p><p><a href="${link}">Choose a new password</a> (valid for 30 minutes).</p><p>If you did not ask for this, you can ignore this email.</p>`,
    );

    void this.audit.log({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'auth.forgot_password',
      status: sent ? 'success' : 'failure',
      details: { emailSent: sent },
      ip: req ? clientIp(req) : '',
      userAgent: String(req?.headers['user-agent'] ?? ''),
    });

    // Without SMTP there is no way to deliver the link. Outside production we hand
    // it back so the flow can be tested; in production it is never exposed.
    if (!sent && !appConfig.isProduction) generic.devResetLink = link;
    return generic;
  }

  async resetPassword(token: string | undefined, newPassword: string | undefined, req?: Request) {
    if (!token || !newPassword) {
      throw new UnprocessableEntityException('Token and new password are required.');
    }
    await this.assertPasswordPolicy(newPassword);

    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.hashToken(token) },
    });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new UnprocessableEntityException('This reset link is invalid or has expired.');
    }

    const user = await this.usersService.findById(record.userId);
    if (!user) throw new UnprocessableEntityException('This reset link is invalid or has expired.');

    await this.usersService.updatePassword(user.id, newPassword);
    await this.prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    // A reset signs the account out everywhere.
    const revoked = await this.sessions.revokeOthers(user.id, undefined, 'password_reset');

    void this.audit.log({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'auth.password_reset',
      details: { sessionsRevoked: revoked },
      ip: req ? clientIp(req) : '',
      userAgent: String(req?.headers['user-agent'] ?? ''),
    });
    return { message: 'Password updated. You can sign in with your new password.' };
  }

  // ─── Devices / sessions ───────────────────────────────────────────────

  async listDevices(userId: string, currentSid?: string) {
    const [devices, recentLogins] = await Promise.all([
      this.sessions.list(userId, currentSid),
      this.audit.recentLogins(userId, 10),
    ]);
    return { devices, recentLogins };
  }

  async revokeDevice(userId: string, sid: string, req?: Request) {
    const ok = await this.sessions.revoke(userId, sid);
    if (!ok) throw new NotFoundException('Device session not found.');
    void this.audit.log({
      userId,
      action: 'auth.session_revoked',
      details: { sessionId: sid },
      ip: req ? clientIp(req) : '',
    });
    return { message: 'Device signed out.' };
  }

  async revokeOtherDevices(userId: string, currentSid?: string, req?: Request) {
    const count = await this.sessions.revokeOthers(userId, currentSid);
    void this.audit.log({
      userId,
      action: 'auth.sessions_revoked_all',
      details: { count },
      ip: req ? clientIp(req) : '',
    });
    return { message: `Signed out of ${count} other device(s).`, count };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      status: user.status,
      phone: user.phone ?? null,
      studentProfile: user.studentProfile,
      teacherProfile: user.teacherProfile,
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSid?: string,
    req?: Request,
  ) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    if (!verifyPassword(currentPassword ?? '', user.password)) {
      void this.audit.log({
        userId,
        userName: user.name,
        userRole: user.role,
        action: 'auth.change_password',
        status: 'failure',
        details: { reason: 'wrong_current_password' },
        ip: req ? clientIp(req) : '',
      });
      throw new UnauthorizedException('Current password is incorrect.');
    }

    await this.assertPasswordPolicy(newPassword);

    await this.usersService.updatePassword(userId, newPassword);
    // Other devices must sign in again with the new password; this one stays signed in.
    const revoked = await this.sessions.revokeOthers(userId, currentSid, 'password_changed');
    void this.audit.log({
      userId,
      userName: user.name,
      userRole: user.role,
      action: 'auth.change_password',
      details: { otherSessionsRevoked: revoked },
      ip: req ? clientIp(req) : '',
      userAgent: String(req?.headers['user-agent'] ?? ''),
    });

    return { message: 'Password changed successfully.' };
  }

  async updateProfile(userId: string, data: { name?: string; email?: string; phone?: string }) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    const clean: { name?: string; email?: string; phone?: string } = {};
    if (data.name !== undefined) {
      clean.name = String(data.name).trim();
      if (!clean.name) throw new UnprocessableEntityException('Name cannot be empty.');
    }
    if (data.email !== undefined) {
      clean.email = String(data.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) {
        throw new UnprocessableEntityException('Enter a valid email address.');
      }
    }
    if (data.phone !== undefined) {
      clean.phone = String(data.phone).trim();
      if (clean.phone && !/^[+()\d\s-]{7,20}$/.test(clean.phone)) {
        throw new UnprocessableEntityException('Enter a valid phone number.');
      }
    }

    if (clean.email && clean.email !== user.email) {
      const existing = await this.usersService.findByEmail(clean.email);
      if (existing && existing.id !== userId) {
        throw new UnprocessableEntityException('Email is already in use.');
      }
    }

    const saved = await this.usersService.updateProfile(userId, clean);
    if (!saved) {
      throw new UnprocessableEntityException('Could not save your profile.');
    }
    const updated = await this.usersService.findById(userId);

    return {
      message: 'Profile updated successfully.',
      user: {
        id: updated!.id,
        name: updated!.name,
        email: updated!.email,
        phone: updated!.phone ?? null,
        role: updated!.role,
        department: updated!.department,
        status: updated!.status,
      },
    };
  }

  async createProfileRequest(userId: string, changes: Record<string, string>) {
    if (!changes || Object.keys(changes).length === 0) {
      throw new UnprocessableEntityException('No changes provided.');
    }
    const existing = await this.prisma.profileUpdateRequest.findFirst({
      where: { userId, status: 'pending' },
    });
    if (existing) {
      await this.prisma.profileUpdateRequest.update({
        where: { id: existing.id },
        data: { changes, updatedAt: new Date() },
      });
      return { message: 'Existing pending request updated.' };
    }
    await this.prisma.profileUpdateRequest.create({
      data: { userId, changes },
    });
    return { message: 'Profile update request submitted for admin approval.' };
  }

  async getProfileRequests() {
    return this.prisma.profileUpdateRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });
  }

  async resolveProfileRequest(
    requestId: string,
    action: 'approved' | 'rejected',
    adminNote?: string,
  ) {
    const request = await this.prisma.profileUpdateRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) throw new NotFoundException('Request not found.');
    if (request.status !== 'pending') {
      throw new UnprocessableEntityException('Request already resolved.');
    }

    if (action === 'approved') {
      const changes = request.changes as Record<string, string>;

      // Update User fields (name, email)
      if (changes.name || changes.email) {
        await this.usersService.updateProfile(request.userId, {
          name: changes.name,
          email: changes.email,
        });
      }

      // Update StudentProfile fields (contact numbers, address)
      await this.usersService.updateStudentProfileFields(request.userId, {
        mobile: changes.mobile,
        fatherMobile: changes.fatherMobile,
        motherMobile: changes.motherMobile,
        address: changes.address,
        guardianMobile: changes.guardianMobile,
      });
    }

    await this.prisma.profileUpdateRequest.update({
      where: { id: requestId },
      data: { status: action, adminNote: adminNote ?? null },
    });

    return { message: `Request ${action}.` };
  }

  async verifyStudent(studentId: string, password: string) {
    if (!studentId || !password) {
      throw new UnprocessableEntityException('Student ID and password are required.');
    }
    const user = await this.usersService.findByIdentifier(studentId);
    if (!user || !verifyPassword(password, user.password)) {
      throw new UnauthorizedException('Invalid student ID or password.');
    }
    if (user.role !== 'parent') {
      throw new UnauthorizedException('This account is not a student account.');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      studentProfile: user.studentProfile,
    };
  }

  async getMyProfileRequests(userId: string) {
    return this.prisma.profileUpdateRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, changes: true, status: true, adminNote: true, createdAt: true },
    });
  }

  verifyAccessToken(token: string): AuthTokenPayload {
    return this.verifyToken(token, appConfig.jwtSecret, 'access');
  }

  private async createSession(user: any, req?: Request): Promise<AuthSession> {
    if (!user) {
      throw new UnauthorizedException('User not found.');
    }
    const device = req
      ? parseDevice(req)
      : {
          deviceName: 'Unknown device',
          deviceType: 'unknown' as const,
          browser: '',
          os: '',
          ip: '',
          userAgent: '',
        };
    const record = await this.sessions.create(user.id, device);
    return this.buildSession(user, record.id);
  }

  private buildSession(
    user: any, // Use any or specific mapped user type
    sid: string,
  ): AuthSession {
    const accessToken = this.signToken(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        sid,
      },
      appConfig.jwtSecret,
      appConfig.accessTokenTtlSeconds,
      'access',
    );
    const refreshToken = this.signToken(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        sid,
      },
      appConfig.refreshSecret,
      appConfig.refreshTokenTtlSeconds,
      'refresh',
    );

    return {
      sessionId: sid,
      accessToken,
      refreshToken,
      expiresIn: appConfig.accessTokenTtlSeconds,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        status: user.status,
        phone: user.phone ?? null,
        studentProfile: user.studentProfile,
        teacherProfile: user.teacherProfile,
      },
    };
  }

  private signToken(
    payload: Omit<AuthTokenPayload, 'exp' | 'iat' | 'type'>,
    secret: string,
    ttlSeconds: number,
    type: 'access' | 'refresh',
  ) {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: AuthTokenPayload = {
      ...payload,
      type,
      iat: now,
      exp: now + ttlSeconds,
    };

    const encodedHeader = this.toBase64Url(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    );
    const encodedPayload = this.toBase64Url(JSON.stringify(fullPayload));
    const signature = this.createSignature(
      `${encodedHeader}.${encodedPayload}`,
      secret,
    );

    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }

  private verifyToken(
    token: string,
    secret: string,
    expectedType: 'access' | 'refresh',
  ): AuthTokenPayload {
    const [encodedHeader, encodedPayload, signature] = token.split('.');

    if (!encodedHeader || !encodedPayload || !signature) {
      throw new UnauthorizedException('Invalid token format.');
    }

    const expectedSignature = this.createSignature(
      `${encodedHeader}.${encodedPayload}`,
      secret,
    );

    if (!this.safeCompare(signature, expectedSignature)) {
      throw new UnauthorizedException('Invalid token signature.');
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as AuthTokenPayload;

    if (payload.type !== expectedType) {
      throw new UnauthorizedException('Invalid token type.');
    }

    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedException('Token has expired.');
    }

    return payload;
  }

  private createSignature(value: string, secret: string) {
    return createHmac('sha256', secret).update(value).digest('base64url');
  }

  private toBase64Url(value: string) {
    return Buffer.from(value, 'utf8').toString('base64url');
  }

  private safeCompare(left: string, right: string) {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);

    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return timingSafeEqual(leftBuffer, rightBuffer);
  }
}
