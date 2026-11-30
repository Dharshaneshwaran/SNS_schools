import { ConflictException, ForbiddenException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '@prisma/client';
import { studentKeys } from '../common/utils/student-keys';
import { classSpellings, loadClasses } from '../common/utils/class-keys';

export class CreateExamResultDto {
  studentId: string;
  term: string;
  subject: string;
  internal: number;
  exam: number;
  total: number;
  grade: string;
  remarks?: string;
  academicYear: string;
}

/** One row of the class report-card grid. */
export interface SubjectMark {
  subject: string;
  internal: number;
  exam: number;
  total: number;
  maxMark: number;
  /** Full marks of each component, from the class's exam scheme. */
  theoryMax: number;
  internalMax: number;
  /** Absent for the theory paper (printed "AB"). */
  absent: boolean;
  grade: string | null;
  remark: string;
  passed: boolean;
}

export interface MarkScheme {
  theoryMax: number;
  internalMax: number;
}

/** Used when a class/exam has no scheme row: theory 80 + internal 20. */
const DEFAULT_SCHEME: MarkScheme = { theoryMax: 80, internalMax: 20 };

/** The school prints periodic tests as "ASSESSMENT-n" on report cards. */
export function displayTerm(term: string): string {
  const m = /^periodic test\s*(\d+)$/i.exec(term.trim());
  return m ? `ASSESSMENT-${m[1]}` : term;
}

type ScaleWithBands = Prisma.GradingScaleGetPayload<{
  include: { bands: true };
}>;

@Injectable()
export class ExamsService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Grading ──────────────────────────────────────────────────────────

  /**
   * The configured default scale (falls back to the only scale if no
   * default is flagged). Replaces the hardcoded A+/A/A- ladder that used
   * to live in calcGrade() and disagreed with the CBSE 9-point scale.
   */
  private async loadScale(): Promise<ScaleWithBands | null> {
    const scale =
      (await this.prisma.gradingScale.findFirst({
        where: { isDefault: true },
        include: { bands: { orderBy: { sortOrder: 'desc' } } },
      })) ??
      (await this.prisma.gradingScale.findFirst({
        include: { bands: { orderBy: { sortOrder: 'desc' } } },
      }));
    return scale;
  }

  /** Map a percentage onto a band of the default scale. */
  private bandFor(scale: ScaleWithBands, percentage: number) {
    return (
      scale.bands.find(
        (band) => percentage >= band.minMark && percentage <= band.maxMark,
      ) ?? null
    );
  }

  /** Grade a raw score out of `max` using the configured scale. */
  private gradeOf(
    scale: ScaleWithBands | null,
    total: number,
    max: number,
  ): { grade: string; passed: boolean; remark: string } {
    if (!scale) {
      // No scale configured: never invent a grade, just report the facts.
      return { grade: '', passed: total >= Math.round(max * 0.33), remark: '' };
    }
    const percentage = max > 0 ? (total / max) * 100 : 0;
    const band = this.bandFor(scale, percentage);
    return {
      grade: band?.grade ?? '',
      passed: percentage >= scale.passMark,
      remark: band?.remark ?? '',
    };
  }

  // ─── Mark schemes ─────────────────────────────────────────────────────

  /**
   * Existing rows hold the class as "10", "Grade 10" or "Grade X" depending on
   * who wrote them. Resolve any of those to the SchoolClass code.
   */
  private async classCodeOf(value: string): Promise<string> {
    const v = (value ?? '').trim();
    if (!v) return v;
    const match = await this.prisma.schoolClass.findFirst({
      where: {
        OR: [
          { code: { equals: v, mode: 'insensitive' } },
          { name: { equals: v, mode: 'insensitive' } },
        ],
      },
      select: { code: true },
    });
    return match?.code ?? v.replace(/^grade\s+/i, '');
  }

  /** Returns a function giving the mark scheme for any subject of this class and exam. */
  async schemeFor(classValue: string, examName: string) {
    const classCode = await this.classCodeOf(classValue);
    const rows = await this.prisma.examScheme.findMany({ where: { classCode, examName } });
    const base = rows.find((r) => r.subject === '');
    const fallback: MarkScheme = base
      ? { theoryMax: base.theoryMax, internalMax: base.internalMax }
      : DEFAULT_SCHEME;
    const bySubject = new Map(
      rows.filter((r) => r.subject).map((r) => [r.subject.toLowerCase(), r] as const),
    );
    return {
      classCode,
      forSubject: (subject: string): MarkScheme => {
        const hit = bySubject.get(subject.toLowerCase());
        return hit ? { theoryMax: hit.theoryMax, internalMax: hit.internalMax } : fallback;
      },
      default: fallback,
      overrides: Object.fromEntries(
        [...bySubject.values()].map((r) => [r.subject, { theoryMax: r.theoryMax, internalMax: r.internalMax }]),
      ) as Record<string, MarkScheme>,
    };
  }

  /** Marks structure the results grid needs for a class and exam. */
  async getScheme(cls: string, term: string) {
    if (!cls || !term) throw new BadRequestException('class and term are required.');
    const scheme = await this.schemeFor(cls, term);
    return {
      classCode: scheme.classCode,
      term,
      displayTerm: displayTerm(term),
      default: scheme.default,
      overrides: scheme.overrides,
    };
  }

  // ─── Results ──────────────────────────────────────────────────────────

  async createResult(data: CreateExamResultDto) {
    const scale = await this.loadScale();
    const graded = this.gradeOf(scale, data.total, 100);
    return this.prisma.examResult.create({
      data: {
        ...data,
        // The caller may supply a grade, but the configured scale wins so
        // stored rows can never disagree with the report card.
        grade: graded.grade || data.grade || '',
        remarks: data.remarks ?? graded.remark,
      },
    });
  }

  async getStudentResults(studentId: string) {
    return this.prisma.examResult.findMany({
      where: { studentId: { in: await studentKeys(this.prisma, studentId) }, status: 'published' },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getStudentTermResults(studentId: string, term: string) {
    return this.prisma.examResult.findMany({
      where: { studentId: { in: await studentKeys(this.prisma, studentId) }, term, status: 'published' },
    });
  }

  async bulkSaveResults(data: {
    class: string;
    section: string;
    term: string;
    academicYear: string;
    students: {
      studentId: string;
      name: string;
      subjects: {
        subject: string;
        internal?: number;
        exam?: number;
        total?: number;
        absent?: boolean;
      }[];
    }[];
    /** Office only: save straight to published, skipping the review step. */
    publish?: boolean;
  }, actor?: { sub: string; role: string; allowed?: string[] | 'all' }) {
    if (!Array.isArray(data.students)) {
      throw new BadRequestException('students must be an array.');
    }
    const isOfficeUser = !actor || ['admin', 'leader', 'principal', 'coordinator', 'superadmin'].includes(actor.role);
    if (actor && !isOfficeUser) {
      // A teacher can only touch her own subjects, and only while they are still drafts.
      const subjectsInBody = [...new Set(data.students.flatMap((s) => s.subjects.map((x) => x.subject)))];
      const allowed = actor.allowed ?? [];
      const covers = (subject: string) =>
        allowed === 'all' ||
        allowed.some((a) => a.toLowerCase() === subject.toLowerCase() || a.toLowerCase().includes(subject.toLowerCase()) || subject.toLowerCase().includes(a.toLowerCase()));
      const denied = subjectsInBody.filter((s) => !covers(s));
      if (denied.length) throw new ForbiddenException(`You do not teach ${denied.join(', ')} in this class.`);
      const locked = await this.prisma.examResult.findFirst({
        where: { term: data.term, studentId: { in: data.students.map((s) => s.studentId) }, subject: { in: subjectsInBody }, status: { in: ['submitted', 'published'] } },
        select: { subject: true, status: true },
      });
      if (locked) {
        throw new ConflictException(`${locked.subject} is already ${locked.status}. Ask the office to return it if it needs a change.`);
      }
    }

    const scale = await this.loadScale();
    const scheme = await this.schemeFor(data.class, data.term);

    // Validate every mark against the scheme before writing anything, so a
    // typo in one cell never leaves the class half-saved.
    const toWrite = data.students.flatMap((student) =>
      student.subjects.map((s) => {
        const limits = scheme.forSubject(s.subject);
        const absent = Boolean(s.absent);
        const exam = absent ? 0 : Number(s.exam ?? 0);
        const internal = Number(s.internal ?? 0);
        if (!Number.isFinite(exam) || !Number.isFinite(internal) || exam < 0 || internal < 0) {
          throw new BadRequestException(`${student.name} - ${s.subject}: marks must be zero or more.`);
        }
        if (exam > limits.theoryMax) {
          throw new BadRequestException(
            `${student.name} - ${s.subject}: theory is out of ${limits.theoryMax}, got ${exam}.`,
          );
        }
        if (internal > limits.internalMax) {
          throw new BadRequestException(
            `${student.name} - ${s.subject}: internal is out of ${limits.internalMax}, got ${internal}.`,
          );
        }
        const maxMark = limits.theoryMax + limits.internalMax;
        const total = exam + internal;
        const graded = this.gradeOf(scale, total, maxMark);
        return { student, subject: s.subject, exam, internal, total, maxMark, absent, grade: graded.grade };
      }),
    );

    const results = await this.prisma.$transaction(
      toWrite.map((row) =>
        this.prisma.examResult.upsert({
          where: {
            studentId_term_subject: {
              studentId: row.student.studentId,
              term: data.term,
              subject: row.subject,
            },
          },
          create: {
            studentId: row.student.studentId,
            term: data.term,
            subject: row.subject,
            internal: row.internal,
            exam: row.exam,
            total: row.total,
            maxMark: row.maxMark,
            absent: row.absent,
            grade: row.grade,
            academicYear: data.academicYear,
            status: isOfficeUser && data.publish ? 'published' : 'draft',
            enteredById: actor?.sub ?? null,
            reviewedById: isOfficeUser && data.publish ? actor?.sub ?? null : null,
            reviewedAt: isOfficeUser && data.publish ? new Date() : null,
          },
          update: {
            internal: row.internal,
            exam: row.exam,
            total: row.total,
            maxMark: row.maxMark,
            absent: row.absent,
            grade: row.grade,
            ...(isOfficeUser && data.publish ? { status: 'published', reviewedById: actor?.sub ?? null, reviewedAt: new Date() } : {}),
          },
        }),
      ),
    );
    return { saved: results.length };
  }

  // ─── Report cards ─────────────────────────────────────────────────────

  /**
   * ExamResult.studentId has historically held a StudentProfile.id (the
   * results wizard passes profile.id), a roll number or a User.id. Accept
   * all three so report cards resolve regardless of which wrote the row.
   */
  private async resolveStudent(rawId: string) {
    const byProfileId = await this.prisma.studentProfile.findUnique({
      where: { id: rawId },
      include: { user: true },
    });
    if (byProfileId) return byProfileId;

    const byRollNo = await this.prisma.studentProfile.findUnique({
      where: { studentId: rawId },
      include: { user: true },
    });
    if (byRollNo) return byRollNo;

    const byUserId = await this.prisma.studentProfile.findUnique({
      where: { userId: rawId },
      include: { user: true },
    });
    if (byUserId) return byUserId;

    const user = await this.prisma.user.findUnique({
      where: { id: rawId },
      include: { studentProfile: true },
    });
    if (!user?.studentProfile) return null;

    // Re-fetch with `user` so every caller sees the same shape as the
    // three earlier branches.
    return this.prisma.studentProfile.findUnique({
      where: { id: user.studentProfile.id },
      include: { user: true },
    });
  }

  /** School header printed on every report card. */
  private async schoolHeader() {
    const settings = await this.prisma.schoolSettings.findFirst();
    return {
      name: settings?.name ?? 'SNS Academy',
      academicYear: settings?.academicYear ?? '',
      mediumOfInstruction: settings?.mediumOfInstruction ?? '',
      board: settings?.board ?? '',
      contactPhone: settings?.contactPhone ?? '',
      address: settings?.address ?? '',
      affiliationNo: settings?.affiliationNo ?? '',
      schoolCode: settings?.schoolCode ?? '',
      website: settings?.website ?? '',
    };
  }

  /** Build one student's report card for a term. */
  private async buildReportCard(
    profile: NonNullable<Awaited<ReturnType<ExamsService['resolveStudent']>>>,
    term: string,
    scale: ScaleWithBands | null,
    classRoll?: number,
  ) {
    const results = await this.prisma.examResult.findMany({
      where: { studentId: { in: [profile.id, profile.studentId, profile.userId] }, term },
      orderBy: { subject: 'asc' },
    });
    const scheme = await this.schemeFor(profile.class, term);
    const classRow = await this.prisma.schoolClass.findUnique({
      where: { code: scheme.classCode },
      select: { name: true },
    });

    const marks: SubjectMark[] = results.map((r) => {
      const maxMark = r.maxMark || 100;
      const graded = this.gradeOf(scale, r.total, maxMark);
      const limits = scheme.forSubject(r.subject);
      return {
        subject: r.subject,
        internal: r.internal,
        exam: r.exam,
        total: r.total,
        maxMark,
        theoryMax: limits.theoryMax,
        internalMax: limits.internalMax,
        absent: r.absent,
        grade: r.grade || graded.grade || null,
        remark: r.remarks ?? '',
        passed: graded.passed,
      };
    });

    const totalObtained = marks.reduce((sum, m) => sum + m.total, 0);
    const totalMax = marks.reduce((sum, m) => sum + m.maxMark, 0);
    const percentage = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;
    const overall = this.gradeOf(scale, totalObtained, totalMax);
    const failed = marks.filter((m) => !m.passed);

    return {
      student: {
        profileId: profile.id,
        userId: profile.userId,
        rollNo: profile.studentId,
        classRoll: classRoll ?? null,
        name: profile.user.name,
        class: profile.class,
        className: classRow?.name ?? `Class ${profile.class}`,
        section: profile.section,
        admissionNo: profile.admissionNo ?? '',
        gender: profile.gender ?? '',
        dob: profile.dob ?? '',
        fatherName: profile.fatherName ?? '',
        motherName: profile.motherName ?? '',
      },
      term,
      displayTerm: displayTerm(term),
      subjects: marks,
      summary: {
        totalObtained,
        totalMax,
        percentage: Math.round(percentage * 100) / 100,
        overallGrade: overall.grade,
        overallRemark: overall.remark,
        passed: failed.length === 0 && marks.length > 0,
        subjectsAttempted: marks.length,
        subjectsFailed: failed.map((m) => m.subject),
      },
      gradingScale: scale
        ? {
            name: scale.name,
            passMark: scale.passMark,
            bands: [...scale.bands]
              .sort((a, b) => b.minMark - a.minMark)
              .map((b) => ({
                minMark: b.minMark,
                maxMark: b.maxMark,
                grade: b.grade,
                remark: b.remark,
              })),
          }
        : null,
      school: await this.schoolHeader(),
    };
  }

  /** Every student in a class/section, report cards for one term. */
  async getReportCards(query: {
    class?: string;
    section?: string;
    term?: string;
    academicYear?: string;
  }) {
    const term = query.term?.trim();
    if (!term) throw new BadRequestException('term is required.');

    const where: Prisma.StudentProfileWhereInput = {};
    if (query.class) {
      // Pupils may be stored as "10", "Grade 10" or "Grade X"; match them all.
      where.class = { in: classSpellings(await loadClasses(this.prisma), [query.class]) };
    }
    if (query.section) where.section = query.section;

    const profiles = await this.prisma.studentProfile.findMany({
      where,
      include: { user: true },
      orderBy: [{ class: 'asc' }, { section: 'asc' }, { studentId: 'asc' }],
    });

    if (profiles.length === 0) {
      throw new NotFoundException('No students found for that class/section.');
    }

    const scale = await this.loadScale();
    // Class roll numbers follow alphabetical order within a class and section,
    // as on the school's printed cards.
    const rollOf = new Map<string, number>();
    const groups = new Map<string, typeof profiles>();
    for (const p of profiles) {
      const key = `${p.class}|${p.section}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    for (const group of groups.values()) {
      [...group]
        .sort((a, b) => a.user.name.localeCompare(b.user.name))
        .forEach((p, i) => rollOf.set(p.id, i + 1));
    }
    const cards = await Promise.all(
      profiles.map((p) => this.buildReportCard(p, term!, scale, rollOf.get(p.id))),
    );

    const attempted = cards.filter((c) => c.subjects.length > 0);

    return {
      term,
      academicYear: query.academicYear ?? (await this.schoolHeader()).academicYear,
      gradingScale: cards[0]?.gradingScale ?? null,
      school: cards[0]?.school ?? (await this.schoolHeader()),
      class: query.class ?? '',
      section: query.section ?? '',
      generatedAt: new Date().toISOString(),
      students: cards,
      summary: {
        total: cards.length,
        withResults: attempted.length,
        passed: attempted.filter((c) => c.summary.passed).length,
        failed: attempted.filter((c) => !c.summary.passed).length,
      },
    };
  }

  /** Single report card - used by the printable view and parent portal. */
  async getReportCard(studentId: string, term: string) {
    if (!term) throw new BadRequestException('term is required.');
    const profile = await this.resolveStudent(studentId);
    if (!profile) throw new NotFoundException('Student not found.');

    const scale = await this.loadScale();
    const peers = await this.prisma.studentProfile.findMany({
      where: { class: profile.class, section: profile.section },
      include: { user: { select: { name: true } } },
    });
    const roll =
      [...peers].sort((a, b) => a.user.name.localeCompare(b.user.name)).findIndex((p) => p.id === profile.id) + 1;
    const card = await this.buildReportCard(profile, term, scale, roll || undefined);
    if (card.subjects.length === 0) {
      throw new NotFoundException(
        `No results recorded for ${profile.user.name} in ${term}.`,
      );
    }
    return card;
  }

  /** Distinct terms that actually have results - drives the term dropdown. */
  async listTerms() {
    const rows = await this.prisma.examResult.groupBy({
      by: ['term', 'academicYear'],
      orderBy: { term: 'asc' },
    });
    return rows.map((r) => ({ term: r.term, academicYear: r.academicYear }));
  }

  // ─── Exam schedule ────────────────────────────────────────────────────

  async createSchedule(data: {
    class: string;
    section: string;
    subject: string;
    examDate: string;
    startTime: string;
    duration?: string;
    hall?: string;
    term: string;
    academicYear: string;
  }) {
    return this.prisma.examSchedule.create({ data });
  }

  async getScheduleByClass(cls: string, section: string, term?: string) {
    const where: Prisma.ExamScheduleWhereInput = { class: cls, section };
    if (term) where.term = term;
    return this.prisma.examSchedule.findMany({
      where,
      orderBy: { examDate: 'asc' },
    });
  }

  async deleteSchedule(id: string) {
    return this.prisma.examSchedule.delete({ where: { id } });
  }
}
