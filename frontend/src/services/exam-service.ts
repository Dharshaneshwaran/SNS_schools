import { apiRequest } from './api-client';

export interface ExamResult {
  id: string;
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

export async function getStudentExamResults(studentId: string, term?: string): Promise<ExamResult[]> {
  const url = term ? `/exams/results/${studentId}?term=${term}` : `/exams/results/${studentId}`;
  return apiRequest<ExamResult[]>(url);
}

export interface ExamScheduleEntry {
  id: string;
  class: string;
  section: string;
  subject: string;
  examDate: string;
  startTime: string;
  duration?: string;
  hall?: string;
  term: string;
  academicYear: string;
}

export async function getExamSchedule(cls: string, section: string, term?: string): Promise<ExamScheduleEntry[]> {
  const url = term
    ? `/exams/schedule?class=${cls}&section=${section}&term=${term}`
    : `/exams/schedule?class=${cls}&section=${section}`;
  return apiRequest<ExamScheduleEntry[]>(url);
}

export async function createExamSchedule(data: Omit<ExamScheduleEntry, 'id'>): Promise<ExamScheduleEntry> {
  return apiRequest<ExamScheduleEntry>('/exams/schedule', { method: 'POST', body: JSON.stringify(data) });
}

export async function deleteExamSchedule(id: string): Promise<void> {
  return apiRequest(`/exams/schedule/${id}`, { method: 'DELETE' });
}

export async function bulkSaveResults(data: {
  class: string;
  section: string;
  term: string;
  academicYear: string;
  students: {
    studentId: string;
    name: string;
    subjects: { subject: string; internal: number; exam: number; absent?: boolean }[];
  }[];
  /** Office only: skip the review and publish straight away. */
  publish?: boolean;
}): Promise<{ saved: number }> {
  return apiRequest('/exams/results/bulk', { method: 'POST', body: JSON.stringify(data) });
}

// ─── Marks workflow: teacher submits, the office checks and publishes ───

export type SubjectStatus = 'empty' | 'draft' | 'submitted' | 'published';

export interface SheetSubject {
  subject: string;
  status: SubjectStatus;
  count: number;
  missing: number;
  absent: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  enteredBy: string | null;
  submittedAt: string | null;
  note: string | null;
  theoryMax: number;
  internalMax: number;
}

export interface SheetResponse {
  class: string;
  section: string;
  term: string;
  /** Subjects the signed-in person may type marks for, or every subject. */
  editable: string[] | 'all';
  students: {
    profileId: string;
    studentId: string;
    name: string;
    marks: Record<string, { internal: number; exam: number; total: number; absent: boolean; grade: string; status: SubjectStatus }>;
  }[];
  subjects: SheetSubject[];
}

export interface PendingMarks {
  class: string;
  section: string;
  term: string;
  subject: string;
  pupils: number;
  enteredBy: string | null;
  submittedAt: string | null;
}

export function getSheet(cls: string, section: string, term: string): Promise<SheetResponse> {
  return apiRequest(`/exams/sheet?class=${encodeURIComponent(cls)}&section=${encodeURIComponent(section)}&term=${encodeURIComponent(term)}`);
}
export function submitMarks(data: { class: string; section: string; term: string; subjects?: string[] }): Promise<{ submitted: number; subjects: string[] }> {
  return apiRequest('/exams/submit', { method: 'POST', body: JSON.stringify(data) });
}
export function getPendingMarks(): Promise<PendingMarks[]> {
  return apiRequest('/exams/pending');
}
export function returnMarks(data: { class: string; section: string; term: string; subject: string; note: string }): Promise<{ returned: number }> {
  return apiRequest('/exams/return', { method: 'POST', body: JSON.stringify(data) });
}
export function publishMarks(data: { class: string; section: string; term: string; subjects?: string[] }): Promise<{ published: number }> {
  return apiRequest('/exams/publish', { method: 'POST', body: JSON.stringify(data) });
}

// ─── Report cards ─────────────────────────────────────────────────────

export interface GradingBand {
  minMark: number;
  maxMark: number;
  grade: string;
  remark: string;
}

export interface GradingScale {
  name: string;
  passMark: number;
  bands: GradingBand[];
}

export interface SchoolInfo {
  name: string;
  academicYear: string;
  mediumOfInstruction: string;
  board: string;
  contactPhone: string;
  address: string;
  affiliationNo?: string;
  schoolCode?: string;
  website?: string;
}

export interface ReportCardSubject {
  subject: string;
  internal: number;
  exam: number;
  total: number;
  maxMark: number;
  theoryMax: number;
  internalMax: number;
  absent: boolean;
  grade: string;
  remark: string;
  passed: boolean;
}

export interface ReportCard {
  student: {
    profileId: string;
    userId: string;
    rollNo: string;
    name: string;
    class: string;
    section: string;
    admissionNo: string;
    gender: string;
    dob: string;
    classRoll: number | null;
    className: string;
    fatherName: string;
    motherName: string;
  };
  term: string;
  displayTerm: string;
  subjects: ReportCardSubject[];
  summary: {
    totalObtained: number;
    totalMax: number;
    percentage: number;
    overallGrade: string;
    overallRemark: string;
    passed: boolean;
    subjectsAttempted: number;
    subjectsFailed: string[];
  };
  gradingScale: GradingScale;
  school: SchoolInfo;
}

export interface ReportCardsResponse {
  term: string;
  academicYear: string;
  class: string;
  section: string;
  generatedAt: string;
  gradingScale: GradingScale | null;
  school: SchoolInfo;
  summary: { total: number; withResults: number; passed: number; failed: number };
  students: ReportCard[];
}

/** Terms that actually have marks recorded, newest first. */
export function getTerms(): Promise<{ term: string; academicYear: string }[]> {
  return apiRequest('/exams/terms');
}

export function getReportCards(
  cls: string,
  section: string,
  term: string,
): Promise<ReportCardsResponse> {
  const query = new URLSearchParams({ class: cls, section, term });
  return apiRequest<ReportCardsResponse>(`/exams/report-cards?${query}`);
}

/** Theory / internal maximums for a class and exam (default 80 + 20). */
export interface ExamScheme {
  classCode: string;
  term: string;
  displayTerm: string;
  default: { theoryMax: number; internalMax: number };
  overrides: Record<string, { theoryMax: number; internalMax: number }>;
}

export function getExamScheme(cls: string, term: string): Promise<ExamScheme> {
  const query = new URLSearchParams({ class: cls, term });
  return apiRequest<ExamScheme>(`/exams/scheme?${query}`);
}
