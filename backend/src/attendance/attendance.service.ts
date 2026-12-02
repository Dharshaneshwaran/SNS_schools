import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { assertMayTeach, isOfficeRole } from '../common/utils/teaching';
import { loadScope, sectionKey, type Scope } from '../common/utils/scope';
import { PrismaService } from '../prisma.service';
import { buildDailySummary } from './daily-summary';
import { studentKeys } from '../common/utils/student-keys';
import { classKeyMap, loadClasses, toClassCode } from '../common/utils/class-keys';
import { schoolNow } from '../common/school-time';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Class-by-class present / absent / leave tally for one date. */
  async getDailySummary(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
      throw new BadRequestException('date must be YYYY-MM-DD.');
    }
    return buildDailySummary(this.prisma, date);
  }

  /** Employee id behind a user id (teachers mark their own attendance). */
  async getEmployeeIdForUser(userId?: string) {
    if (!userId) return null;
    const profile = await this.prisma.teacherProfile.findUnique({
      where: { userId },
      select: { employeeId: true },
    });
    return profile?.employeeId ?? null;
  }

  /** Statuses that count as a late arrival. */
  private static readonly LATE_STATUSES = ['L', 'Late', 'late'];

  // ─── Rules (school-wide thresholds) ──────────────────────────────────

  async getRules() {
    const s = await this.prisma.schoolSettings.findFirst();
    return {
      lateAfterMinutes: s?.lateAfterMinutes ?? 15,
      minAttendancePercent: s?.minAttendancePercent ?? 75,
      consecutiveAbsenceAlerts: s?.consecutiveAbsenceAlerts ?? 3,
      monthlyReportDay: s?.monthlyReportDay ?? 1,
    };
  }

  async updateRules(data: {
    lateAfterMinutes?: number;
    minAttendancePercent?: number;
    consecutiveAbsenceAlerts?: number;
    monthlyReportDay?: number;
  }) {
    const bounds: [keyof typeof data, number, number][] = [
      ['lateAfterMinutes', 0, 180],
      ['minAttendancePercent', 1, 100],
      ['consecutiveAbsenceAlerts', 1, 30],
      ['monthlyReportDay', 1, 28],
    ];

    const clean: Record<string, number> = {};
    for (const [key, min, max] of bounds) {
      const value = data[key];
      if (value === undefined) continue;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) {
        throw new BadRequestException(`${key} must be a number.`);
      }
      if (numeric < min || numeric > max) {
        throw new BadRequestException(`${key} must be between ${min} and ${max}.`);
      }
      clean[key] = Math.round(numeric);
    }

    if (Object.keys(clean).length === 0) {
      throw new BadRequestException('No rule values supplied.');
    }

    await this.prisma.schoolSettings.upsert({
      where: { id: 'singleton' },
      create: { id: 'singleton', ...clean },
      update: clean,
    });
    return this.getRules();
  }

  async getStudentAttendance(studentId: string, month?: string) {
    const where: any = { studentId: { in: await studentKeys(this.prisma, studentId) } };
    if (month) where.date = { startsWith: month };
    return this.prisma.attendance.findMany({ where, orderBy: { date: 'asc' } });
  }

  async markAttendance(
    records: { studentId: string; date: string; status: string; reason?: string; class: string; section: string }[],
    actor?: { sub: string; role: string },
  ) {
    const today = schoolNow().date;
    for (const r of records) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '')) throw new BadRequestException('Attendance needs a date like 2026-12-01.');
      if (r.date > today) throw new BadRequestException('Attendance cannot be marked for a future date.');
    }
    if (actor && !isOfficeRole(actor.role)) {
      // Teachers mark pupils of the classes they take. Teacher attendance (class FACULTY) is the office's job.
      const pairs = new Map<string, { cls: string; section: string }>();
      for (const r of records) pairs.set(`${r.class}|${r.section}`, { cls: r.class, section: r.section });
      for (const { cls, section } of pairs.values()) {
        if (cls === 'FACULTY') throw new ForbiddenException('Only the office marks teacher attendance.');
        await assertMayTeach(this.prisma, actor, cls, section);
      }
    }
    const results = await Promise.all(
      records.map((r) =>
        this.prisma.attendance.upsert({
          where: { studentId_date: { studentId: r.studentId, date: r.date } },
          create: { studentId: r.studentId, date: r.date, status: r.status, reason: r.reason ?? null, class: r.class, section: r.section },
          update: { status: r.status, reason: r.reason ?? null },
        }),
      ),
    );
    return { marked: results.length };
  }

  async getAttendance(actor?: { sub: string; role: string }) {
    const scope = actor ? await loadScope(this.prisma, actor) : null;
    const today = schoolNow().date; // YYYY-MM-DD in India time

    // The database is remote: every independent query runs at the same time. The streak and
    // low-attendance figures only need recent history, so older rows are not read on every call.
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString().split('T')[0];
    const [students, todayRecords, structure, teachers, rules, pendingLeaves, allRecords] = await Promise.all([
      this.prisma.user.findMany({ where: { role: 'parent' }, include: { studentProfile: true }, orderBy: { name: 'asc' } }),
      this.prisma.attendance.findMany({ where: { date: today } }),
      loadClasses(this.prisma),
      this.prisma.user.findMany({ where: { role: { in: ['teacher', 'admin'] }, status: 'active' }, include: { teacherProfile: true }, orderBy: { name: 'asc' } }),
      this.getRules(),
      this.prisma.leaveApplication.findMany({ where: { status: 'pending' }, orderBy: { startDate: 'asc' } }),
      this.prisma.attendance.findMany({ where: { class: { not: 'FACULTY' }, date: { gte: since } }, orderBy: { date: 'asc' } }),
    ]);

    // ─── Student attendance ───────────────────────────────────────

    const activeStudents = students.filter((student) => student.status === 'active');

    // Index attendance by studentId for fast lookup
    const attendanceMap = new Map<string, string>();
    todayRecords.forEach((rec) => {
      attendanceMap.set(rec.studentId, rec.status);
    });

    // Every class-section in the school appears, in school order, even before it has pupils.
    const classKeys = classKeyMap(structure);
    const classGroups: Record<string, typeof activeStudents> = {};
    for (const c of structure) {
      for (const s of c.sections) classGroups[`${c.code}-${s.name}`] = [];
    }
    for (const student of activeStudents) {
      const profile = student.studentProfile;
      const className = profile?.class
        ? `${toClassCode(classKeys, profile.class)}${profile.section ? `-${profile.section}` : ''}`
        : 'Unassigned';
      classGroups[className] = [...(classGroups[className] ?? []), student];
    }

    // Build class-wise attendance with real counts
    let totalPresent = 0;
    let totalAbsent = 0;

    const classWiseAttendance = Object.entries(classGroups).map(([className, classStudents]) => {
      let present = 0;
      let absent = 0;

      classStudents.forEach((student) => {
        const sid = student.studentProfile?.studentId ?? student.id.slice(0, 8);
        const status = attendanceMap.get(sid);
        if (status === 'Present' || status === 'P') present++;
        else if (status === 'Absent' || status === 'A') absent++;
      });

      totalPresent += present;
      totalAbsent += absent;

      const marked = present + absent;
      const percentage = marked > 0
        ? `${Math.round((present / marked) * 100)}%`
        : classStudents.length === 0
          ? 'N/A'
          : 'Not marked';

      return {
        class: className,
        total: classStudents.length,
        present,
        absent,
        percentage,
      };
    });

    // Build per-class student lists with today's status
    const studentsAttendance = Object.fromEntries(
      Object.entries(classGroups).map(([className, classStudents]) => [
        className,
        classStudents.map((student) => {
          const sid = student.studentProfile?.studentId ?? student.id.slice(0, 8);
          const dbStatus = attendanceMap.get(sid);
          return {
            rollNo: sid,
            name: student.name,
            status: dbStatus || 'Not Marked',
            photo: '',
          };
        }),
      ]),
    );

    // ─── Teacher attendance ───────────────────────────────────────
    // Look up today's teacher attendance (stored with class = 'FACULTY')
    let teacherPresent = 0;
    let teacherAbsent = 0;

    const teacherList = teachers.map((t) => {
      const teacherId = t.teacherProfile?.employeeId ?? t.id;
      const dbStatus = attendanceMap.get(teacherId);
      if (dbStatus === 'Present' || dbStatus === 'P') teacherPresent++;
      else if (dbStatus === 'Absent' || dbStatus === 'A') teacherAbsent++;
      return {
        id: t.id,
        empId: teacherId,
        name: t.name,
        department: t.department,
        designation: t.teacherProfile?.designation || t.role,
        status: dbStatus || 'Not Marked',
      };
    });

    // ─── Rules, late arrivals, leave requests, low attendance ──────────

    // Students marked "L"/"Late" today. The schema has no clock-in time,
    // so lateness is whatever the marker chose to record rather than a
    // value we can derive from lateAfterMinutes.
    const lateIds = new Set(
      todayRecords
        .filter((rec) => AttendanceService.LATE_STATUSES.includes(rec.status))
        .map((rec) => rec.studentId),
    );

    const nameById = new Map<string, string>();
    activeStudents.forEach((s) => {
      const sid = s.studentProfile?.studentId ?? s.id.slice(0, 8);
      nameById.set(sid, s.name);
    });

    const lateArrivals = [...lateIds].map((rollNo) => ({
      rollNo,
      name: nameById.get(rollNo) ?? rollNo,
      status: 'Late',
      date: today,
    }));

    // Pending leave applications, instead of the hardcoded empty array.
    const leaveRequests = pendingLeaves.map((leave) => ({
      id: leave.id,
      studentName: leave.studentName,
      class: leave.class,
      section: leave.section,
      startDate: leave.startDate,
      endDate: leave.endDate,
      reason: leave.reason,
      appliedBy: leave.userId,
      status: leave.status,
    }));

    // Per-student attendance against the configured floor.
    const perStudent = new Map<
      string,
      { total: number; present: number; streak: number; longestStreak: number }
    >();
    for (const record of allRecords) {
      const tally =
        perStudent.get(record.studentId) ??
        { total: 0, present: 0, streak: 0, longestStreak: 0 };
      tally.total += 1;
      const isPresent =
        record.status === 'Present' ||
        record.status === 'P' ||
        record.status === 'L' ||
        record.status === 'Late';
      if (isPresent) {
        tally.streak = 0;
      } else if (record.status === 'Absent' || record.status === 'A') {
        tally.streak += 1;
        tally.longestStreak = Math.max(tally.longestStreak, tally.streak);
      }
      perStudent.set(record.studentId, tally);
    }

    const lowAttendance: {
      rollNo: string;
      name: string;
      percent: number;
      longestAbsenceStreak: number;
    }[] = [];
    const absenceAlerts: typeof lowAttendance = [];

    for (const [rollNo, tally] of perStudent) {
      if (tally.total === 0) continue;
      const percent = Math.round((tally.present / tally.total) * 100);
      const name = nameById.get(rollNo) ?? rollNo;
      if (percent < rules.minAttendancePercent) {
        lowAttendance.push({
          rollNo,
          name,
          percent,
          longestAbsenceStreak: tally.longestStreak,
        });
      }
      if (tally.longestStreak >= rules.consecutiveAbsenceAlerts) {
        absenceAlerts.push({
          rollNo,
          name,
          percent,
          longestAbsenceStreak: tally.longestStreak,
        });
      }
    }

    lowAttendance.sort((a, b) => a.percent - b.percent);
    absenceAlerts.sort((a, b) => b.longestAbsenceStreak - a.longestAbsenceStreak);

    const result = {
      summary: {
        present: totalPresent,
        onLeave: totalAbsent,
        lateArrivals: lateArrivals.length,
      },
      teacherSummary: {
        total: teacherList.length,
        present: teacherPresent,
        absent: teacherAbsent,
        notMarked: teacherList.length - teacherPresent - teacherAbsent,
      },
      leaveRequests,
      lateArrivals,
      rules,
      lowAttendance,
      absenceAlerts,
      teachers: teacherList,
      classWiseAttendance,
      studentsAttendance,
    };
    if (!scope || scope.all) return { ...result, scope: { all: true, classTeacherOf: [] as string[], coordinator: false } };
    return this.narrowToScope(result, scope, classKeys);
  }

  /** Keeps only the classes this person may see, and recomputes the totals from them. */
  private narrowToScope<T extends {
    summary: { present: number; onLeave: number; lateArrivals: number };
    teacherSummary: { total: number; present: number; absent: number; notMarked: number };
    leaveRequests: { class: string; section: string }[];
    lateArrivals: { rollNo: string }[];
    lowAttendance: { rollNo: string }[];
    absenceAlerts: { rollNo: string }[];
    teachers: unknown[];
    classWiseAttendance: { class: string; present: number; absent: number }[];
    studentsAttendance: Record<string, { rollNo: string }[]>;
  }>(result: T, scope: Scope, classKeys: Map<string, string>) {
    const allowed = (label: string) => {
      const i = label.lastIndexOf('-');
      return i > 0 && scope.sections.has(sectionKey(label.slice(0, i), label.slice(i + 1)));
    };
    const classWiseAttendance = result.classWiseAttendance.filter((c) => allowed(c.class));
    const studentsAttendance = Object.fromEntries(Object.entries(result.studentsAttendance).filter(([label]) => allowed(label)));
    const rolls = new Set(Object.values(studentsAttendance).flatMap((list) => list.map((s) => s.rollNo)));
    const lateArrivals = result.lateArrivals.filter((l) => rolls.has(l.rollNo));
    return {
      ...result,
      summary: {
        present: classWiseAttendance.reduce((n, c) => n + c.present, 0),
        onLeave: classWiseAttendance.reduce((n, c) => n + c.absent, 0),
        lateArrivals: lateArrivals.length,
      },
      // Staff attendance is the office's own register.
      teacherSummary: { total: 0, present: 0, absent: 0, notMarked: 0 },
      teachers: [] as unknown[],
      leaveRequests: result.leaveRequests.filter((l) => scope.sections.has(sectionKey(toClassCode(classKeys, l.class), l.section))),
      lateArrivals,
      lowAttendance: result.lowAttendance.filter((s) => rolls.has(s.rollNo)),
      absenceAlerts: result.absenceAlerts.filter((s) => rolls.has(s.rollNo)),
      classWiseAttendance,
      studentsAttendance,
      scope: {
        all: false,
        classTeacherOf: [...scope.classTeacherOf].map((k) => k.replace('|', '-')),
        coordinator: scope.coordinator,
      },
    };
  }
}
