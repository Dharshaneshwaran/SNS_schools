import type { PrismaService } from '../prisma.service';

export interface DailySummaryRow {
  /** Display label as on the school's sheet, e.g. "PRE KG-A" or "Grade XI-B". */
  label: string;
  present: number;
  absent: number;
  /** Admission numbers of the absentees (falls back to the name). */
  absentees: string[];
  leave: number;
  holiday: number;
  total: number;
  /** Whole percent, rounded down like the school's sheet. */
  percent: number;
  marked: boolean;
}

export interface DailySummary {
  date: string;
  rows: DailySummaryRow[];
  totals: Omit<DailySummaryRow, 'label' | 'absentees' | 'marked'> & { absentees: string[] };
}

const PRESENT = new Set(['P', 'PRESENT', 'L', 'LATE']);
const ABSENT = new Set(['A', 'ABSENT']);
const LEAVE = new Set(['LEAVE', 'LV', 'OD']);
const HOLIDAY = new Set(['H', 'HOLIDAY']);

/**
 * One row per class-section for a date, in the layout of the school's
 * "Daily Summary Report" sheet. Late arrivals count as present. A section
 * with no attendance rows for the date is reported as not marked.
 */
export async function buildDailySummary(prisma: PrismaService, date: string): Promise<DailySummary> {
  const [classes, profiles, records] = await Promise.all([
    prisma.schoolClass.findMany({
      select: { code: true, name: true, sections: { select: { name: true }, orderBy: { name: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.studentProfile.findMany({
      where: { user: { status: 'active' } },
      select: { studentId: true, class: true, section: true, admissionNo: true, user: { select: { name: true } } },
    }),
    prisma.attendance.findMany({ where: { date }, select: { studentId: true, status: true } }),
  ]);

  // Profiles store the class as "10", "Grade 10" or "Grade X": index every spelling.
  const classKey = new Map<string, string>();
  for (const c of classes) {
    classKey.set(c.code.toLowerCase(), c.code);
    classKey.set(c.name.toLowerCase(), c.code);
    classKey.set(`grade ${c.code}`.toLowerCase(), c.code);
  }
  const status = new Map(records.map((r) => [r.studentId, r.status.trim().toUpperCase()] as const));

  const bySection = new Map<string, typeof profiles>();
  for (const p of profiles) {
    const code = classKey.get(p.class.trim().toLowerCase()) ?? p.class;
    const key = `${code}|${p.section}`;
    bySection.set(key, [...(bySection.get(key) ?? []), p]);
  }

  const rows: DailySummaryRow[] = [];
  for (const c of classes) {
    for (const s of c.sections) {
      const students = bySection.get(`${c.code}|${s.name}`) ?? [];
      let present = 0;
      let absent = 0;
      let leave = 0;
      let holiday = 0;
      const absentees: string[] = [];
      let marked = false;
      for (const student of students) {
        const st = status.get(student.studentId);
        if (!st) continue;
        marked = true;
        if (PRESENT.has(st)) present++;
        else if (ABSENT.has(st)) {
          absent++;
          absentees.push(student.admissionNo || student.user.name);
        } else if (LEAVE.has(st)) leave++;
        else if (HOLIDAY.has(st)) holiday++;
      }
      const total = marked ? present + absent + leave + holiday : 0;
      rows.push({
        label: `${c.name}-${s.name}`,
        present,
        absent,
        absentees,
        leave,
        holiday,
        total,
        percent: total > 0 ? Math.floor((present / total) * 100) : 0,
        marked,
      });
    }
  }

  const sum = (pick: (r: DailySummaryRow) => number) => rows.reduce((n, r) => n + pick(r), 0);
  const total = sum((r) => r.total);
  const present = sum((r) => r.present);
  return {
    date,
    rows,
    totals: {
      present,
      absent: sum((r) => r.absent),
      absentees: [],
      leave: sum((r) => r.leave),
      holiday: sum((r) => r.holiday),
      total,
      percent: total > 0 ? Math.floor((present / total) * 100) : 0,
    },
  };
}
