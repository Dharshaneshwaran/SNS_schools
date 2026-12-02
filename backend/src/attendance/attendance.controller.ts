import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { FacultyPermission } from '../common/guards/faculty-access.guard';

@Controller('attendance')
@UseGuards(AuthGuard, RolesGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  /**
   * The office sees the whole school. A class teacher sees her class, a subject teacher the classes she takes, and a
   * wing coordinator every class of her wing. Pupils and parents never read this list.
   */
  @Get()
  @Roles('admin', 'leader', 'principal', 'teacher', 'coordinator')
  getAttendance(@Req() req: { user: { sub: string; role: string } }) {
    return this.attendanceService.getAttendance(req.user);
  }

  /** The school's "Daily Summary Report": every class-section for a date. */
  @Get('daily-summary')
  @Roles('admin', 'leader', 'teacher')
  getDailySummary(@Query('date') date: string) {
    return this.attendanceService.getDailySummary(date);
  }

  @Get('student/:studentId')
  getStudentAttendance(
    @Param('studentId') studentId: string,
    @Query('month') month?: string,
  ) {
    return this.attendanceService.getStudentAttendance(studentId, month);
  }

  /** Attendance thresholds (late grace, minimum %, absence streak). */
  @Get('rules')
  getRules() {
    return this.attendanceService.getRules();
  }

  @Patch('rules')
  @Roles('admin')
  updateRules(
    @Body()
    body: {
      lateAfterMinutes?: number;
      minAttendancePercent?: number;
      consecutiveAbsenceAlerts?: number;
      monthlyReportDay?: number;
    },
  ) {
    return this.attendanceService.updateRules(body);
  }

  @Post('mark')
  @Roles('admin', 'teacher')
  @FacultyPermission('markAttendance')
  markAttendance(
    @Body() body: {
      date: string;
      class: string;
      section: string;
      records: { studentId: string; status: string; reason?: string }[];
    },
    @Req() req: { user: { sub: string; role: string } },
  ) {
    const fullRecords = body.records.map((r) => ({
      ...r,
      date: body.date,
      class: body.class,
      section: body.section,
    }));
    return this.attendanceService.markAttendance(fullRecords, req.user);
  }

  @Post('mark-teacher')
  @Roles('admin', 'teacher')
  async markTeacherAttendance(
    @Req() req: any,
    @Body() body: {
      date: string;
      records: { teacherId: string; status: string; department?: string }[];
    },
  ) {
    let records = body.records;

    // A teacher may only record their own attendance.
    if (req.user?.role !== 'admin') {
      const ownEmployeeId = await this.attendanceService.getEmployeeIdForUser(req.user?.sub);
      records = records.filter((r) => r.teacherId === ownEmployeeId);
      if (!records.length) {
        throw new ForbiddenException('You can only mark your own attendance.');
      }
    }

    const fullRecords = records.map((r) => ({
      studentId: r.teacherId,
      date: body.date,
      status: r.status,
      reason: undefined,
      class: 'FACULTY',
      section: r.department ?? '',
    }));
    return this.attendanceService.markAttendance(fullRecords);
  }
}
