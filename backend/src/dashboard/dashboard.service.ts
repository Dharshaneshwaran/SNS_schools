import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma.service';
import { studentKeys } from '../common/utils/student-keys';

@Injectable()
export class DashboardService {
  constructor(
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
  ) {}

  async getCounts(userId: string) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [notifications, profileRequests, substitutions, leaves, admission] = await Promise.all([
      this.prisma.notification.count({ where: { userId, isRead: false } }),
      this.prisma.profileUpdateRequest.count({ where: { status: 'pending' } }),
      this.prisma.substitution.count({ where: { status: 'pending' } }),
      this.prisma.leaveApplication.count({ where: { status: 'pending' } }),
      this.prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    ]);

    return { notifications, profileRequests, substitutions, leaves, admission };
  }

  async getOverview() {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const currentYear = now.getFullYear();
    const yearStart = new Date(currentYear, 0, 1);

    let stats = { totalStudents: 0, totalTeachers: 0, totalAdmins: 0, totalUsers: 0 };
    let activeStudents = 0;
    let inactiveStudents = 0;
    let activeStaff = 0;
    let unreadNotifications = 0;
    let groups = 0;
    let messages = 0;
    let newUsersThisWeek = 0;
    let recentUsers: { id: string; name: string; role: string; createdAt: Date; status: string }[] = [];
    let enrollmentByMonth: { createdAt: Date; studentProfile: { gender: string | null } | null }[] = [];

    try {
      [stats, activeStudents, inactiveStudents, activeStaff] = await Promise.all([
        this.usersService.getSystemStats(),
        this.prisma.user.count({ where: { role: 'parent', status: 'active' } }),
        this.prisma.user.count({ where: { role: 'parent', status: 'inactive' } }),
        this.prisma.user.count({
          where: {
            role: { in: ['teacher', 'admin', 'leader'] },
            status: 'active',
          },
        }),
      ]);
    } catch (error) {
      console.error('Dashboard batch 1 (stats) failed:', error);
    }

    try {
      [unreadNotifications, groups, messages] = await Promise.all([
        this.prisma.notification.count({ where: { isRead: false } }),
        this.prisma.group.count(),
        this.prisma.message.count(),
      ]);
    } catch (error) {
      console.error('Dashboard batch 2 (notifications/groups/messages) failed:', error);
    }

    try {
      [newUsersThisWeek, recentUsers, enrollmentByMonth] = await Promise.all([
        this.prisma.user.count({
          where: { createdAt: { gte: sevenDaysAgo }, status: { not: 'inactive' } },
        }),
        this.prisma.user.findMany({
          // Inactive accounts (alumni, the "unassigned teacher" placeholder) are not registrations.
          where: { role: { in: ['parent', 'teacher'] }, status: { not: 'inactive' } },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            name: true,
            role: true,
            createdAt: true,
            status: true,
          },
        }),
        this.prisma.user.findMany({
          where: {
            role: 'parent',
            createdAt: { gte: yearStart },
          },
          select: {
            createdAt: true,
            studentProfile: { select: { gender: true } },
          },
        }),
      ]);
    } catch (error) {
      console.error('Dashboard batch 3 (users) failed:', error);
    }

    const monthlyEnrollment = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      boys: 0,
      girls: 0,
    }));

    for (const user of enrollmentByMonth) {
      const month = user.createdAt.getMonth();
      const gender = (user.studentProfile?.gender ?? '').toLowerCase();
      if (gender === 'female' || gender === 'girl') {
        monthlyEnrollment[month].girls += 1;
      } else {
        monthlyEnrollment[month].boys += 1;
      }
    }

    const maxCount = Math.max(
      1,
      ...monthlyEnrollment.map((m) => m.boys + m.girls),
    );
    const monthlyChart = monthlyEnrollment.map((m) => ({
      month: m.month,
      boys: Math.round((m.boys / maxCount) * 100),
      girls: Math.round((m.girls / maxCount) * 100),
      boysCount: m.boys,
      girlsCount: m.girls,
    }));

    const recentRegistrations = recentUsers.map((u) => {
      const roleLabel =
        u.role === 'parent'
          ? 'New Student'
          : u.role === 'teacher'
            ? 'New Teacher'
            : u.role.charAt(0).toUpperCase() + u.role.slice(1);
      const diffMs = Date.now() - new Date(u.createdAt).getTime();
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffHours / 24);
      const dateLabel =
        diffDays === 0
          ? diffHours === 0
            ? 'Just now'
            : `Today, ${new Date(u.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
          : diffDays === 1
            ? 'Yesterday'
            : `${diffDays} days ago`;
      return { name: u.name, type: roleLabel, date: dateLabel };
    });

    return {
      stats: [
        {
          label: 'Total Students',
          value: activeStudents.toString(),
          hint: 'Live count of enrolled students in the database.',
          trend: 'Live',
        },
        {
          label: 'Total Staff',
          value: activeStaff.toString(),
          hint: 'Active faculty and administrators.',
          trend: 'Live',
        },
        {
          label: 'Inactive Students',
          value: inactiveStudents.toString(),
          hint: 'Student accounts marked inactive in the database.',
          trend: 'Live',
        },
        {
          label: 'Unread Notifications',
          value: unreadNotifications.toString(),
          hint: 'Notifications not yet marked as read.',
          trend: 'Live',
        },
      ],
      panels: [
        {
          title: 'Enrollment Summary',
          body: `${activeStudents} active students and ${inactiveStudents} inactive student records are currently stored.`,
        },
        {
          title: 'Staff Directory',
          body: `${activeStaff} active staff accounts are available across the configured departments.`,
        },
        {
          title: 'Messaging Activity',
          body: `${groups} groups and ${messages} messages are stored in the communication module.`,
        },
        {
          title: 'System Users',
          body: `${stats.totalUsers} total user accounts exist in the database.`,
        },
      ],
      quickActions: [
        {
          title: 'Manage students',
          description: 'Review active and inactive student records from the user directory.',
        },
        {
          title: 'Manage staff',
          description: 'Create teacher accounts and update department assignments.',
        },
        {
          title: 'Send notifications',
          description: 'Broadcast messages to parents, teachers, and leaders.',
        },
      ],
      newUsersThisWeek,
      recentRegistrations,
      monthlyChart,
    };
  }

  async getParentOverview(studentId: string) {
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    const monthStr = `${currentYear}-${currentMonth.toString().padStart(2, '0')}`;

    // Get attendance records for current month. The caller may pass the profile
    // id or the student number, so look the pupil up under every identifier.
    const keys = await studentKeys(this.prisma, studentId);
    const [attendance, examResults] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { studentId: { in: keys }, date: { startsWith: monthStr.slice(0, 7) } },
      }),
      this.prisma.examResult.findMany({
        where: { studentId: { in: keys }, status: 'published' },
        orderBy: { createdAt: 'desc' },
        take: 1,
      }),
    ]);

    const presentDays = attendance.filter((a) => a.status === 'P' || a.status === 'Present').length;
    // Excused leave (L) and holidays (H) are not counted against the student,
    // so an approved leave never drags the percentage down.
    const countedDays = attendance.filter(
      (a) => !['L', 'Leave', 'H', 'Holiday'].includes(a.status),
    ).length;
    const attendancePercentage =
      countedDays > 0 ? ((presentDays / countedDays) * 100).toFixed(1) : '0';

    const latestExam = examResults[0];
    const examGrade = latestExam ? latestExam.grade : 'N/A';
    const examTerm = latestExam ? latestExam.term : 'No recent results';

    return {
      attendance: {
        value: `${attendancePercentage}%`,
        sub: `Month of ${now.toLocaleString('default', { month: 'long' })}`,
      },
      exam: {
        value: examGrade,
        sub: examTerm,
      },
    };
  }

  async getTeacherOverview(teacherId: string) {
    const today = new Date();
    const dateString = today.toISOString().split('T')[0];
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');
    const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][today.getDay()];
    const currentTime = today.toTimeString().slice(0, 5); // HH:MM

    // 1. School Presence: today's pupil attendance (teacher rows are stored under class FACULTY).
    const todayAttendance = await this.prisma.attendance.findMany({
      where: { date: dateString, NOT: { class: 'FACULTY' } }
    });
    const isPresent = (s: string) => s === 'Present' || s === 'P';
    const totalPresent = todayAttendance.filter(a => isPresent(a.status)).length;
    const totalAbsent = todayAttendance.filter(a => !isPresent(a.status)).length;

    // The classes this teacher takes (from the timetable) and the ones she is class teacher of.
    const [taught, classTeacherOf] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { teacherId }, select: { class: true, section: true }, distinct: ['class', 'section'] }),
      this.prisma.classSection.findMany({ where: { classTeacherId: teacherId }, select: { name: true, class: { select: { code: true } } } }),
    ]);
    const myClasses = new Map<string, { class: string; section: string; classTeacher: boolean }>();
    for (const t of taught) myClasses.set(`${t.class}|${t.section}`, { class: t.class, section: t.section, classTeacher: false });
    for (const c of classTeacherOf) myClasses.set(`${c.class.code}|${c.name}`, { class: c.class.code, section: c.name, classTeacher: true });

    // 2. Celebrations (Birthdays)
    const [studentProfiles, teacherProfiles] = await Promise.all([
      this.prisma.studentProfile.findMany({
        where: { dob: { contains: `-${month}-` } },
        include: { user: { select: { name: true } } }
      }),
      this.prisma.teacherProfile.findMany({
        where: { dateOfBirth: { contains: `-${month}-` } },
        include: { user: { select: { name: true } } }
      })
    ]);

    const studentBirthdays = studentProfiles.map(s => ({
      name: s.user.name,
      grade: `Grade ${s.class}${s.section}`,
      date: s.dob?.endsWith(`-${month}-${day}`) ? 'Today' : (s.dob || 'Unknown')
    })).slice(0, 5);

    const staffBirthdays = teacherProfiles.map(t => ({
      name: t.user.name,
      role: t.designation || 'Staff',
      date: t.dateOfBirth?.endsWith(`-${month}-${day}`) ? 'Today' : (t.dateOfBirth || 'Unknown')
    })).slice(0, 5);

    // 3. Upcoming Class
    const upcomingClass = await this.prisma.timetableEntry.findFirst({
      where: {
        teacherId,
        day: dayName,
        startTime: { gte: currentTime }
      },
      orderBy: { startTime: 'asc' }
    });

    let upcomingClassStudentsCount = 0;
    if (upcomingClass) {
      upcomingClassStudentsCount = await this.prisma.studentProfile.count({
        where: { class: upcomingClass.class, section: upcomingClass.section }
      });
    }

    // 4. Class Attendance Summary (for the teacher's next or main class, but let's just get today's stats for their upcoming class if exists)
    let classAttendance = { present: 0, absent: 0, percentage: 0, grade: 'N/A' };
    if (upcomingClass) {
      const classAtt = await this.prisma.attendance.findMany({
        where: { 
          date: dateString,
          class: upcomingClass.class,
          section: upcomingClass.section
        }
      });
      const pres = classAtt.filter(a => a.status === 'P').length;
      const abs = classAtt.filter(a => a.status !== 'P').length;
      classAttendance = {
        grade: `Grade ${upcomingClass.class}${upcomingClass.section}`,
        present: pres,
        absent: abs,
        percentage: upcomingClassStudentsCount > 0 ? Math.round((pres / upcomingClassStudentsCount) * 100) : 0
      };
    }

    // 5. Important Note from Admin
    const latestAnnouncement = await this.prisma.announcement.findFirst({
      where: { target: { in: ['all', 'staff'] } },
      orderBy: { createdAt: 'desc' },
      include: { author: { select: { name: true } } }
    });

    return {
      myClasses: [...myClasses.values()],
      schoolPresence: {
        present: totalPresent,
        absent: totalAbsent,
      },
      celebrations: {
        studentBirthdays,
        staffBirthdays,
      },
      upcomingClass: upcomingClass ? {
        subject: upcomingClass.subject,
        grade: `Grade ${upcomingClass.class}${upcomingClass.section}`,
        time: `Today, ${upcomingClass.startTime}`,
        students: upcomingClassStudentsCount
      } : null,
      classAttendance,
      announcement: latestAnnouncement ? {
        title: latestAnnouncement.title,
        message: latestAnnouncement.content,
        author: latestAnnouncement.author.name,
        date: latestAnnouncement.createdAt
      } : null
    };
  }
}
