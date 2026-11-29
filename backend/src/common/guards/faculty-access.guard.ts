import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthTokenPayload } from '../../auth/auth.types';
import { AppSettingsService } from '../../settings/app-settings.service';
import type { FacultyAccessSettings } from '../../settings/settings-defaults';

export const FACULTY_PERMISSION_KEY = 'facultyPermission';

/** Marks a route as switchable for teachers in Settings > Faculty Access. */
export const FacultyPermission = (key: keyof FacultyAccessSettings) =>
  SetMetadata(FACULTY_PERMISSION_KEY, key);

/**
 * Global guard: when a route is tagged with @FacultyPermission and the caller
 * is a teacher, the matching switch in Settings must be on. Admins, leaders and
 * every other role are unaffected.
 */
@Injectable()
export class FacultyAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly settings: AppSettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<keyof FacultyAccessSettings>(
      FACULTY_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!key) return true;

    const user = context.switchToHttp().getRequest<Request & { user?: AuthTokenPayload }>().user;
    if (!user || user.role !== 'teacher') return true;

    const { facultyAccess } = await this.settings.getConfig();
    if (!facultyAccess[key]) {
      throw new ForbiddenException(
        'This action has been switched off for teachers by the administrator.',
      );
    }
    return true;
  }
}
