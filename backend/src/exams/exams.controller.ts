import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ExamScheduleService } from './exam-schedule.service';
import { ExamsReviewService } from './exams-review.service';
import { studentKeys } from '../common/utils/student-keys';
import { PrismaService } from '../prisma.service';
import { ExamsService, CreateExamResultDto } from './exams.service';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { FacultyPermission } from '../common/guards/faculty-access.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('exams')
export class ExamsController {
  constructor(
    private readonly examsService: ExamsService,
    private readonly review: ExamsReviewService,
    private readonly schedule: ExamScheduleService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('results')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  @FacultyPermission('enterMarks')
  async createResult(@Body() data: CreateExamResultDto) {
    return this.examsService.createResult(data);
  }

  @Post('results/bulk')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  @FacultyPermission('enterMarks')
  async bulkSaveResults(@Body() data: any, @CurrentUser() user: { sub: string; role: string }) {
    const allowed = await this.review.editableSubjects(user, String(data?.class ?? ''), String(data?.section ?? ''));
    return this.examsService.bulkSaveResults(data, { ...user, allowed });
  }

  /** Published marks of one pupil. A parent may only ask about their own child. */
  @Get('results/:studentId')
  @UseGuards(AuthGuard)
  async getStudentResults(
    @Param('studentId') studentId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Query('term') term?: string,
  ) {
    if (user.role === 'parent') {
      const mine = await studentKeys(this.prisma, user.sub);
      if (!(await studentKeys(this.prisma, studentId)).some((k) => mine.includes(k))) {
        throw new ForbiddenException('You can only view your own results.');
      }
    }
    if (term) return this.examsService.getStudentTermResults(studentId, term);
    return this.examsService.getStudentResults(studentId);
  }

  // ─── Marks workflow: teacher enters -> submits -> office checks -> publishes ───

  /** The class sheet with every subject's status and the numbers the office cross-checks. */
  @Get('sheet')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  sheet(@Query('class') cls: string, @Query('section') section: string, @Query('term') term: string, @CurrentUser() user: { sub: string; role: string }) {
    return this.review.sheet({ class: cls, section, term }, user);
  }

  @Post('submit')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  submit(@Body() body: any, @CurrentUser() user: { sub: string; role: string }) {
    return this.review.submit(user, body);
  }

  /** Everything waiting for the office to check. */
  @Get('pending')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  pending() {
    return this.review.pending();
  }

  @Post('return')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  sendBack(@Body() body: any, @CurrentUser() user: { sub: string; role: string }) {
    return this.review.sendBack(user, body);
  }

  @Post('publish')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  publish(@Body() body: any, @CurrentUser() user: { sub: string; role: string }) {
    return this.review.publish(user, body);
  }

  // ─── Report cards ─────────────────────────────────────────────────────

  /** Marks structure (theory / internal maximums) for a class and exam. */
  @Get('scheme')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  getScheme(@Query('class') cls?: string, @Query('term') term?: string) {
    return this.examsService.getScheme(cls ?? '', term ?? '');
  }

  /** Terms that actually have marks - drives the term dropdowns. */
  @Get('terms')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  listTerms() {
    return this.examsService.listTerms();
  }

  /**
   * Whole-class report cards. Returns every pupil's marks already graded
   * against the configured CBSE scale, ready to render or export.
   */
  @Get('report-cards')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  getReportCards(
    @Query('class') cls?: string,
    @Query('section') section?: string,
    @Query('term') term?: string,
    @Query('academicYear') academicYear?: string,
  ) {
    return this.examsService.getReportCards({ class: cls, section, term, academicYear });
  }

  /** The signed-in pupil's own report card (parent portal). */
  @Get('my-report-card')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('parent')
  getMyReportCard(@CurrentUser() user: { sub: string }, @Query('term') term?: string) {
    return this.examsService.getReportCard(user.sub, term ?? '');
  }

  /** One student's report card for a term. */
  @Get('report-card/:studentId')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  getReportCard(@Param('studentId') studentId: string, @Query('term') term?: string) {
    return this.examsService.getReportCard(studentId, term ?? '');
  }

  // ── Exam timetable (date sheet) ─────────────────────────────────────────

  /** The signed-in person's own papers: a parent's child, a teacher's classes and invigilation, or everything for the office. */
  @Get('schedule/mine')
  @UseGuards(AuthGuard)
  async myExams(@CurrentUser() user: { sub: string; role: string }) {
    return this.schedule.mine(user);
  }

  /** The office's overview of every date sheet, drafts included. */
  @Get('schedule/office')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async officeSchedule(@Query('term') term?: string, @Query('class') cls?: string) {
    return this.schedule.office({ term, class: cls });
  }

  /** One class's sheet as the builder edits it. */
  @Get('schedule/sheet')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async scheduleSheet(@Query('class') cls: string, @Query('term') term: string) {
    return this.schedule.sheet(cls, term);
  }

  @Put('schedule/sheet')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async saveSheet(@CurrentUser() user: { sub: string; role: string }, @Body() body: any) {
    return this.schedule.saveSheet(user, body);
  }

  @Delete('schedule/sheet')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async removeSheet(@Query('class') cls: string, @Query('term') term: string) {
    return this.schedule.removeSheet(cls, term);
  }

  @Post('schedule/publish')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async publishSheet(@CurrentUser() user: { sub: string; role: string }, @Body() body: any) {
    return this.schedule.publish(user, body);
  }

  /** One class-section, for the older screens. Parents and teachers see published papers only. */
  @Get('schedule')
  @UseGuards(AuthGuard)
  async getSchedule(
    @CurrentUser() user: { sub: string; role: string },
    @Query('class') cls: string,
    @Query('section') section: string,
    @Query('term') term?: string,
  ) {
    return this.schedule.byClass(user, cls, section, term);
  }

  @Post('schedule')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async createSchedule(@Body() data: any) {
    return this.examsService.createSchedule(data);
  }

  @Delete('schedule/:id')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async deleteSchedule(@Param('id') id: string) {
    return this.examsService.deleteSchedule(id);
  }
}
