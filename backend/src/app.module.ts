import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditModule } from './audit/audit.module';
import { FacultyAccessGuard } from './common/guards/faculty-access.guard';
import { AppSettingsModule } from './settings/app-settings.service';
import { AttendanceModule } from './attendance/attendance.module';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/guards/auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthModule } from './health/health.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { SubstitutionsModule } from './substitutions/substitutions.module';
import { TeachersModule } from './teachers/teachers.module';
import { TimetableModule } from './timetable/timetable.module';
import { UsersModule } from './users/users.module';
import { MessagingModule } from './messaging/messaging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { LeavesModule } from './leaves/leaves.module';
import { RoleGroupsModule } from './role-groups/role-groups.module';
import { HomeworkModule } from './homework/homework.module';
import { ExamsModule } from './exams/exams.module';
import { UploadsModule } from './uploads/uploads.module';
import { AcademicsModule } from './academics/academics.module';
import { CalendarModule } from './calendar/calendar.module';
import { GalleryModule } from './gallery/gallery.module';
import { ExcelModule } from './excel/excel.module';
import { ActivitiesModule } from './activities/activities.module';

import { DatabaseModule } from './database/database.module';

@Module({
  imports: [
    // Global rate limit per client IP: 1000 requests/minute (a whole school can share one IP).
    // Login, refresh and password-reset routes set much stricter limits with @Throttle().
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 1000 }]),
    DatabaseModule,
    AppSettingsModule,
    AuditModule,
    HealthModule,
    UsersModule,
    AuthModule,
    DashboardModule,
    TeachersModule,
    TimetableModule,
    AttendanceModule,
    SubstitutionsModule,
    ReportsModule,
    SettingsModule,
    MessagingModule,
    NotificationsModule,
    AnnouncementsModule,
    LeavesModule,
    RoleGroupsModule,
    HomeworkModule,
    ExamsModule,
    UploadsModule,
    AcademicsModule,
    CalendarModule,
    GalleryModule,
    ExcelModule,
    ActivitiesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: FacultyAccessGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
})
export class AppModule {}
