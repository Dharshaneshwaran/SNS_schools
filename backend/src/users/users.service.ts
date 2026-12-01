import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AuthUser } from '../auth/auth.types';
import { hashPassword, verifyPassword } from '../common/utils/password.util';
import { classKeyMap, loadClasses, toClassCode } from '../common/utils/class-keys';

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.seedAdmin();
  }

  private async seedAdmin() {
    const adminEmail = process.env.DEMO_USER_EMAIL ?? 'admin@sns-erp.local';
    const existing = await this.prisma.user.findUnique({
      where: { email: adminEmail.toLowerCase() },
    });

    if (!existing) {
      await this.prisma.user.create({
        data: {
          email: adminEmail.toLowerCase(),
          password: process.env.DEMO_USER_PASSWORD ?? 'ChangeMe123!',
          name: process.env.DEMO_USER_NAME ?? 'SNS ERP Admin',
          role: 'admin',
          department: 'Administration',
          status: 'active',
        },
      });
    } else if (!verifyPassword(process.env.DEMO_USER_PASSWORD ?? 'ChangeMe123!', existing.password)) {
      // Sync password if it changed in .env. Compare with verifyPassword so a hashed
      // password is not overwritten on every boot.
      await this.prisma.user.update({
        where: { id: existing.id },
        data: { password: process.env.DEMO_USER_PASSWORD ?? 'ChangeMe123!' },
      });
    }
  }

  /** Every class code in the school, in school order, plus any odd values still on pupil records. */
  async getClasses() {
    const classes = await loadClasses(this.prisma);
    const keys = classKeyMap(classes);
    const known = new Set(classes.map((c) => c.code));
    const profiles = await this.prisma.studentProfile.findMany({
      select: { class: true },
      distinct: ['class'],
    });
    const extras = profiles
      .map((p) => toClassCode(keys, p.class))
      .filter((code) => code && !known.has(code));
    return [...classes.map((c) => c.code), ...new Set(extras)];
  }

  async getSystemStats() {
    const [totalStudents, totalTeachers, totalAdmins] = await Promise.all([
      this.prisma.user.count({ where: { role: 'parent' } }),
      this.prisma.user.count({ where: { role: 'teacher' } }),
      this.prisma.user.count({ where: { role: 'admin' } }),
    ]);

    return {
      totalStudents,
      totalTeachers,
      totalAdmins,
      totalUsers: totalStudents + totalTeachers + totalAdmins,
    };
  }

  async findAll() {
    const users = await this.prisma.user.findMany({
      where: { NOT: { email: { startsWith: 'unassigned@' } } },
      include: {
        teacherProfile: true,
        studentProfile: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return users.map(this.mapUser);
  }

  /** Staff-facing directory: everything findAll returns except the password. */
  async findDirectory() {
    const users = await this.prisma.user.findMany({
      where: { NOT: { email: { startsWith: 'unassigned@' } } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        department: true,
        status: true,
        phone: true,
        permissions: true,
        roleGroupId: true,
        createdAt: true,
        updatedAt: true,
        studentProfile: true,
        teacherProfile: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return users.map((user) => this.mapUser(user));
  }

  async findByIdentifier(identifier: string) {
    // Staff may type just their username ("admin", "roshini"): it means name@sns-erp.local.
    const shorthand = identifier.includes('@') ? [] : [{ email: { equals: `${identifier.trim().toLowerCase()}@sns-erp.local` } }];
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: identifier.toLowerCase(), mode: 'insensitive' } },
          ...shorthand,
          { phone: { equals: identifier } },
          { studentProfile: { studentId: { equals: identifier, mode: 'insensitive' } } },
          { studentProfile: { admissionNo: { equals: identifier, mode: 'insensitive' } } },
          { studentProfile: { phone: { equals: identifier } } },
          { studentProfile: { fatherContact: { equals: identifier } } },
          { studentProfile: { motherContact: { equals: identifier } } },
          { teacherProfile: { employeeId: { equals: identifier, mode: 'insensitive' } } },
          { teacherProfile: { phone: { equals: identifier } } },
        ],
      },
      include: {
        studentProfile: true,
        teacherProfile: true,
      },
    });
    return user ? this.mapUser(user) : null;
  }

  async findByEmail(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { studentProfile: true, teacherProfile: true },
    });
    return user ? this.mapUser(user) : null;
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { studentProfile: true, teacherProfile: true },
    });
    return user ? this.mapUser(user) : null;
  }

  async updatePassword(id: string, newPassword: string): Promise<boolean> {
    try {
      await this.prisma.user.update({
        where: { id },
        data: { password: hashPassword(newPassword) },
      });
      return true;
    } catch {
      return false;
    }
  }

  async updateProfile(
    id: string,
    data: { name?: string; email?: string; phone?: string | null },
  ): Promise<boolean> {
    try {
      await this.prisma.user.update({
        where: { id },
        data: {
          ...(data.name && { name: data.name }),
          ...(data.email && { email: data.email.toLowerCase() }),
          // An empty string clears the number.
          ...(data.phone !== undefined && { phone: data.phone ? data.phone : null }),
        },
      });
      if (data.phone !== undefined) {
        // Teachers keep a second copy on their profile; keep the two in step.
        await this.prisma.teacherProfile.updateMany({
          where: { userId: id },
          data: { phone: data.phone ? data.phone : null },
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  async updateStudentProfileFields(
    userId: string,
    data: {
      mobile?: string;
      fatherMobile?: string;
      motherMobile?: string;
      address?: string;
      guardianMobile?: string;
    },
  ): Promise<boolean> {
    try {
      const profile = await this.prisma.studentProfile.findUnique({ where: { userId } });
      if (!profile) return false;
      await this.prisma.studentProfile.update({
        where: { userId },
        data: {
          ...(data.mobile && { phone: data.mobile }),
          ...(data.fatherMobile && { fatherContact: data.fatherMobile }),
          ...(data.motherMobile && { motherContact: data.motherMobile }),
          ...(data.address && { fatherOfficeAddress: data.address }),
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Permanently removes an account and the pupil-specific records that hang off
   * it (marks, attendance). Accounts that other records still point at
   * (timetable slots, substitutions, announcements, chat messages) are refused
   * up front so nothing is half-deleted; those should be marked inactive.
   */
  async deleteUser(id: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { studentProfile: true },
    });
    if (!user) throw new NotFoundException('User not found.');

    const [timetable, absences, covers, announcements, messages] = await Promise.all([
      this.prisma.timetableEntry.count({ where: { teacherId: id } }),
      this.prisma.substitution.count({ where: { absentTeacherId: id } }),
      this.prisma.substitution.count({ where: { substituteTeacherId: id } }),
      this.prisma.announcement.count({ where: { authorId: id } }),
      this.prisma.message.count({ where: { senderId: id } }),
    ]);
    const blockers = [
      timetable && `${timetable} timetable slot${timetable === 1 ? '' : 's'}`,
      absences + covers && `${absences + covers} substitution${absences + covers === 1 ? '' : 's'}`,
      announcements && `${announcements} announcement${announcements === 1 ? '' : 's'}`,
      messages && `${messages} chat message${messages === 1 ? '' : 's'}`,
    ].filter(Boolean);
    if (blockers.length > 0) {
      throw new ConflictException(
        `${user.name} still has ${blockers.join(', ')}. Mark the account inactive instead of deleting it.`,
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const profile = user.studentProfile;
        if (profile) {
          await tx.examResult.deleteMany({
            where: { studentId: { in: [profile.id, profile.studentId, profile.userId] } },
          });
          await tx.attendance.deleteMany({ where: { studentId: profile.studentId } });
        }
        await tx.teacherProfile.deleteMany({ where: { userId: id } });
        await tx.studentProfile.deleteMany({ where: { userId: id } });
        await tx.groupMember.deleteMany({ where: { userId: id } });
        await tx.notification.deleteMany({ where: { userId: id } });
        await tx.fCMToken.deleteMany({ where: { userId: id } });
        await tx.user.delete({ where: { id } });
      }, { timeout: 30_000, maxWait: 10_000 }); // the database is remote, so many statements can exceed the 5 s default
      return true;
    } catch (error) {
      console.error('Delete user error:', error);
      throw new ConflictException('This account is still used by other records. Mark it inactive instead of deleting it.');
    }
  }
  async updateRole(id: string, role: string): Promise<boolean> {
    // Only roles the office may hand out. superadmin is never assigned from the app.
    if (!['parent', 'teacher', 'coordinator', 'leader', 'principal', 'admin'].includes(String(role).toLowerCase())) {
      throw new BadRequestException('That role cannot be assigned.');
    }
    try {
      await this.prisma.user.update({
        where: { id },
        data: { role: role.toLowerCase() as any },
      });
      return true;
    } catch {
      return false;
    }
  }

  async updateStatus(id: string, status: string): Promise<boolean> {
    try {
      await this.prisma.user.update({
        where: { id },
        data: { status: status.toLowerCase() as any },
      });
      return true;
    } catch (error) {
      console.error('Update status error:', error);
      return false;
    }
  }

  private generatePassword(): string {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let password = "";
    for (let i = 0; i < 8; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
  }

  private async generateId(prefix: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.user.count({
      where: { role: prefix === 'TCH' ? 'teacher' : 'parent' }
    });
    const sequence = (count + 1).toString().padStart(4, '0');
    return `${prefix}-${year}-${sequence}`;
  }

  async createTeacher(data: {
    name: string;
    email: string;
    department: string;
    designation: string;
    specialization: string;
    phone?: string;
    employeeId?: string;
    password?: string;
    dateOfBirth?: string;
    weddingDate?: string;
    role?: string;
    permissions?: string[];
  }) {
    const autoId = data.employeeId || await this.generateId('TCH');
    const autoPassword = data.password || this.generatePassword();

    // The wizard's "Primary Identity Role" maps onto the app's roles. Anything else
    // is refused rather than silently downgraded.
    const roleByChoice: Record<string, 'teacher' | 'coordinator' | 'admin'> = {
      teacher: 'teacher',
      dept_head: 'coordinator',
      admin: 'admin',
    };
    const choice = data.role ?? 'teacher';
    const role = roleByChoice[choice];
    if (!role) throw new BadRequestException(`Unknown role "${choice}".`);
    const permissions = [...new Set((data.permissions ?? []).map(String))];
    if (permissions.length > 30 || permissions.some((p) => !/^[a-z][a-z_]{2,39}$/.test(p))) {
      throw new BadRequestException('Permissions must be a short list of access names such as view_attendance.');
    }

    const created = await this.prisma.user.create({
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        password: hashPassword(autoPassword),
        role,
        permissions,
        department: data.department,
        status: 'active',
        teacherProfile: {
          create: {
            employeeId: autoId,
            designation: data.designation,
            specialization: data.specialization,
            phone: data.phone,
            dateOfBirth: data.dateOfBirth,
            weddingDate: data.weddingDate,
          },
        },
      },
    });
    return this.withoutPassword(created, data.password ? undefined : autoPassword);
  }

  /** Never send the stored password back; show a generated one once so the office can pass it on. */
  private withoutPassword<T extends { password?: string }>(user: T, generated?: string) {
    const { password: _stored, ...safe } = user;
    return generated ? { ...safe, temporaryPassword: generated } : safe;
  }

  async createStudent(data: any) {
    const autoId = data.studentId || await this.generateId('STD');
    const autoPassword = data.password || this.generatePassword();

    const created = await this.prisma.user.create({
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        password: hashPassword(autoPassword),
        role: 'parent',
        department: data.department,
        status: 'active',
        studentProfile: {
          create: {
            studentId: autoId,
            class: data.class,
            section: data.section,
            phone: data.phone || data.fatherContact || data.motherContact,
            admissionNo: data.admissionNo || data.studentId || `ADM-${Date.now()}`,
            applicationNo: data.applicationNo || `APP-${Date.now()}`,
            gender: data.gender,
            dob: data.dob,
            birthCertNo: data.birthCertNo,
            nationality: data.nationality,
            religion: data.religion,
            community: data.community,
            bloodGroup: data.bloodGroup,
            presentSchool: data.presentSchool,
            previousGrade: data.previousGrade,
            boardOfEducation: data.boardOfEducation,
            motherTongue: data.motherTongue,
            fatherName: data.fatherName,
            fatherContact: data.fatherContact,
            fatherEmail: data.fatherEmail,
            fatherEducation: data.fatherEducation,
            fatherOccupation: data.fatherOccupation,
            fatherOrganization: data.fatherOrganization,
            fatherDesignation: data.fatherDesignation,
            fatherOfficeAddress: data.fatherOfficeAddress,
            motherName: data.motherName,
            motherContact: data.motherContact,
            motherEmail: data.motherEmail,
            motherEducation: data.motherEducation,
            motherOccupation: data.motherOccupation,
            motherOrganization: data.motherOrganization,
            motherDesignation: data.motherDesignation,
            motherOfficeAddress: data.motherOfficeAddress,
          },
        },
      },
      include: { studentProfile: true },
    });
    return this.withoutPassword(created, data.password ? undefined : autoPassword);
  }

  private mapUser(user: any): AuthUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      password: user.password,
      role: user.role.toLowerCase() as any,
      department: user.department,
      status: user.status.toLowerCase() as any,
      roleGroupId: user.roleGroupId ?? null,
      permissions: user.permissions ?? [],
      phone: user.phone ?? null,
      studentProfile: user.studentProfile,
      teacherProfile: user.teacherProfile,
    };
  }
}

