"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Table,
  CloudArrowUp,
  CheckCircle,
  CaretLeft,
  FilePdf,
  Warning,
  SpinnerGap,
  Printer,
  X,
  DownloadSimple
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { getUsersDirectory } from "../../services/users-service";
import {
  bulkSaveResults, getReportCards, getTerms, getExamScheme, getSheet, submitMarks, getPendingMarks, returnMarks, publishMarks,
  type ExamScheme, type ReportCardsResponse, type SheetResponse, type PendingMarks, type SubjectStatus,
} from "../../services/exam-service";
import { useAuth } from "../../hooks/use-auth";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { apiRequest } from "../../services/api-client";
import { exportMarksExcel } from "../../services/excel-service";

type Step = 1 | 2 | 3;

/** Marks are keyed by subject name so a class with 13 subjects works like one with 3. */
interface MarkCell {
  /** Theory paper marks, or "AB" when the pupil was absent. */
  theory: string;
  internal: string;
}

interface MarkEntry {
  name: string;
  studentProfileId: string;
  subjects: Record<string, MarkCell>;
}

const isAbsent = (v: string) => /^a\.?b\.?$/i.test(v.trim());

interface ClassInfo {
  label: string;
  count: number;
  students: { name: string; profileId: string }[];
  rawClass: string;
  rawSection: string;
}

interface SubjectOption { name: string; type: string; }

/** Used when the class has no matching structure yet, so entry still works. */
const FALLBACK_SUBJECTS = ["English", "Mathematics", "Science"];

interface OverviewSubject {
  name: string;
  type: "scholastic" | "co-scholastic" | "assessment" | string;
}

interface OverviewClass {
  code: string;
  name: string;
  sections?: { name: string }[];
  subjects: { subject: OverviewSubject }[];
}

interface AcademicsOverview {
  classes: OverviewClass[];
  examTypes: { name: string }[];
}

export function ResultsPage() {
  const [step, setStep] = useState<Step>(1);
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedClassInfo, setSelectedClassInfo] = useState<ClassInfo | null>(null);
  const [term, setTerm] = useState("Term 1");
  const [publishError, setPublishError] = useState<string | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);
  const [marks, setMarks] = useState<MarkEntry[]>([]);
  const [scheme, setScheme] = useState<ExamScheme | null>(null);
  const [subjectsLoading, setSubjectsLoading] = useState(false);

  // Academic structure: which subjects a class takes, and which terms exist.
  const [subjectNames, setSubjectNames] = useState<string[]>(FALLBACK_SUBJECTS);
  const [examTypes, setExamTypes] = useState<string[]>([]);
  const [recordedTerms, setRecordedTerms] = useState<string[]>([]);

  // Report cards
  const [cards, setCards] = useState<ReportCardsResponse | null>(null);
  const [isGeneratingCards, setIsGeneratingCards] = useState(false);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [showCards, setShowCards] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Marks workflow: the teacher types and submits, the office checks and publishes.
  const { session } = useAuth();
  const isOffice = ["admin", "leader", "principal", "coordinator", "superadmin"].includes(session?.user?.role ?? "");
  const [sheet, setSheet] = useState<SheetResponse | null>(null);
  const [pending, setPending] = useState<PendingMarks[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [doneKind, setDoneKind] = useState<"published" | "submitted">("published");
  const [busy, setBusy] = useState<"save" | "submit" | "publish" | null>(null);
  const [returnFor, setReturnFor] = useState<string | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [returning, setReturning] = useState(false);

  const statusOf = (subject: string): SubjectStatus => sheet?.subjects.find((s) => s.subject === subject)?.status ?? "empty";
  /** The office edits anything; a teacher edits her own subjects while they are still drafts. */
  const canEdit = (subject: string) => {
    if (isOffice) return true;
    const e = sheet?.editable;
    const s = subject.toLowerCase();
    const mine = e === "all" || (Array.isArray(e) && e.some((a) => a.toLowerCase().includes(s) || s.includes(a.toLowerCase())));
    return Boolean(mine) && (statusOf(subject) === "empty" || statusOf(subject) === "draft");
  };

  /** Terms that already carry marks, so the office can see what exists.
   *  Declared before the mount effect that calls it. */
  const getTermsSafe = async () => {
    try {
      const terms = await getTerms();
      if (terms.length) setRecordedTerms(terms.map((t) => t.term));
    } catch {
      /* no marks recorded yet */
    }
  };

  useEffect(() => {
    // Every class-section in the school is listed (from Academic Structure), with
    // the pupils enrolled in it. Classes with nobody enrolled yet show as empty.
    Promise.all([getUsersDirectory(), apiRequest<AcademicsOverview>("/academics/overview")])
      .then(([data, overview]) => {
        const structure = overview?.classes ?? [];
        const keys = new Map<string, string>();
        for (const c of structure) {
          keys.set(String(c.code).toLowerCase(), c.code);
          keys.set(c.name.toLowerCase(), c.code);
          keys.set(`grade ${c.code}`.toLowerCase(), c.code);
        }
        const pupils: Record<string, { name: string; profileId: string }[]> = {};
        for (const u of data) {
          if (u.role !== 'parent') continue;
          const profile = u.studentProfile;
          if (!profile?.class) continue;
          const code = keys.get(String(profile.class).trim().toLowerCase()) ?? profile.class;
          const key = `${code}|${profile.section ?? ''}`;
          (pupils[key] ??= []).push({ name: u.name, profileId: profile.id });
        }

        const list: ClassInfo[] = [];
        for (const c of structure) {
          for (const s of c.sections ?? []) {
            const students = (pupils[`${c.code}|${s.name}`] ?? []).sort((a, b) => a.name.localeCompare(b.name));
            list.push({
              label: /^\d+$/.test(String(c.code)) ? `Class ${c.code}${s.name}` : `${c.code} ${s.name}`,
              count: students.length,
              students,
              rawClass: c.code,
              rawSection: s.name,
            });
            delete pupils[`${c.code}|${s.name}`];
          }
        }
        // Pupils recorded against a class that is not in the structure still get a card.
        for (const [key, students] of Object.entries(pupils)) {
          const [code, section] = key.split('|');
          list.push({ label: `Class ${code}${section}`, count: students.length, students, rawClass: code, rawSection: section });
        }
        setClasses(list);

        const types: string[] = (overview?.examTypes ?? []).map((t) => t.name);
        if (types.length) {
          setExamTypes(types);
          setTerm((prev) => (types.includes(prev) ? prev : types[0]));
        }
      })
      .catch(console.error)
      .finally(() => setIsLoadingClasses(false));

    getTermsSafe();
  }, []);

  const refreshPending = () => {
    if (isOffice) getPendingMarks().then(setPending).catch(() => setPending([]));
  };
  useEffect(() => { refreshPending(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [isOffice]);

  /** Loads what is already saved for this class and term, with each subject's status. */
  const loadSheet = async (info: ClassInfo, examName: string) => {
    try {
      const s = await getSheet(info.rawClass, info.rawSection, examName);
      setSheet(s);
      setMarks(
        info.students.map((st) => {
          const row = s.students.find((x) => x.profileId === st.profileId);
          const subjects: Record<string, MarkCell> = {};
          for (const [subject, m] of Object.entries(row?.marks ?? {})) {
            subjects[subject] = { theory: m.absent ? "AB" : String(m.exam), internal: String(m.internal) };
          }
          return { name: st.name, studentProfileId: st.profileId, subjects };
        }),
      );
    } catch {
      setSheet(null);
    }
  };

  /** Scholastic subjects for the chosen class, in configured order. */
  const loadSubjectsFor = async (classCode: string) => {
    setSubjectsLoading(true);
    try {
      const overview = await apiRequest<AcademicsOverview>("/academics/overview");
      const match = (overview?.classes ?? []).find((c) => String(c.code) === String(classCode));
      const scholastic: SubjectOption[] = (match?.subjects ?? [])
        .filter((s) => s?.subject?.type === "scholastic")
        .map((s) => ({ name: s.subject.name, type: s.subject.type }));
      setSubjectNames(scholastic.length ? scholastic.map((s) => s.name) : FALLBACK_SUBJECTS);
    } catch {
      setSubjectNames(FALLBACK_SUBJECTS);
    } finally {
      setSubjectsLoading(false);
    }
  };

  const handleSelectClass = (info: ClassInfo) => {
    setSelectedClass(info.label);
    setSelectedClassInfo(info);
    void loadSubjectsFor(info.rawClass);
    void loadScheme(info.rawClass, term);
    setMarks(info.students.map((s) => ({ name: s.name, studentProfileId: s.profileId, subjects: {} })));
    setSheet(null);
    setNotice(null);
    setPublishError(null);
    void loadSheet(info, term);
    setCards(null);
    setShowCards(false);
    setCardsError(null);
    setExportError(null);
    setStep(2);
  };

  const updateMark = (index: number, subject: string, part: keyof MarkCell, value: string) => {
    setMarks((prev) =>
      prev.map((m, i) => {
        if (i !== index) return m;
        const current = m.subjects[subject] ?? { theory: "", internal: "" };
        return { ...m, subjects: { ...m.subjects, [subject]: { ...current, [part]: value } } };
      }),
    );
  };

  const safeTotal = (m: MarkEntry) => {
    let sum = 0;
    let any = false;
    for (const cell of Object.values(m.subjects)) {
      const theory = isAbsent(cell.theory) ? 0 : parseFloat(cell.theory);
      const internal = parseFloat(cell.internal);
      if (!Number.isNaN(theory)) { sum += theory; any = true; }
      if (!Number.isNaN(internal)) { sum += internal; any = true; }
    }
    return any ? sum : "—";
  };

  /** Full marks for each part of a subject in this exam. */
  const limitsFor = (subject: string) => {
    const hit = Object.entries(scheme?.overrides ?? {}).find(([name]) => name.toLowerCase() === subject.toLowerCase());
    return hit?.[1] ?? scheme?.default ?? { theoryMax: 80, internalMax: 20 };
  };

  const loadScheme = async (classCode: string, examName: string) => {
    try {
      setScheme(await getExamScheme(classCode, examName));
    } catch {
      setScheme(null); // the 80 + 20 default still applies
    }
  };

  const changeTerm = (next: string) => {
    setTerm(next);
    if (selectedClassInfo) {
      void loadScheme(selectedClassInfo.rawClass, next);
      setNotice(null);
      void loadSheet(selectedClassInfo, next);
    }
  };

  /** Returns the first mark that breaks its limit, so the office can fix it before publishing. */
  const findMarkProblem = () => {
    for (const student of marks) {
      for (const [subject, cell] of Object.entries(student.subjects)) {
        const { theoryMax, internalMax } = limitsFor(subject);
        if (cell.theory.trim() && !isAbsent(cell.theory)) {
          const v = Number(cell.theory);
          if (!Number.isFinite(v) || v < 0 || v > theoryMax) {
            return `${student.name} - ${subject}: theory must be 0 to ${theoryMax} (or AB).`;
          }
        }
        if (cell.internal.trim()) {
          const v = Number(cell.internal);
          if (!Number.isFinite(v) || v < 0 || v > internalMax) {
            return `${student.name} - ${subject}: internal must be 0 to ${internalMax}.`;
          }
        }
      }
    }
    return null;
  };

  /** The cells to send: only subjects this person may change. */
  const studentsToSave = () =>
    marks
      .map((m) => ({
        studentId: m.studentProfileId,
        name: m.name,
        subjects: Object.entries(m.subjects)
          .filter(([subject, cell]) => canEdit(subject) && (cell.theory.trim() !== "" || cell.internal.trim() !== ""))
          .map(([subject, cell]) => ({
            subject,
            exam: isAbsent(cell.theory) ? 0 : Number(cell.theory) || 0,
            internal: Number(cell.internal) || 0,
            absent: isAbsent(cell.theory),
          })),
      }))
      .filter((s) => s.subjects.length > 0);

  const saveDraft = async (): Promise<boolean> => {
    if (!selectedClassInfo) return false;
    const problem = findMarkProblem();
    if (problem) { setPublishError(problem); return false; }
    const students = studentsToSave();
    if (!students.length) { setPublishError("Enter at least one mark first."); return false; }
    const year = new Date().getFullYear();
    await bulkSaveResults({ class: selectedClassInfo.rawClass, section: selectedClassInfo.rawSection, term, academicYear: `${year}-${year + 1}`, students });
    return true;
  };

  const handleSave = async () => {
    setBusy("save"); setPublishError(null); setNotice(null);
    try {
      if (await saveDraft()) {
        setNotice("Saved. Nothing is visible to parents until the office publishes it.");
        if (selectedClassInfo) await loadSheet(selectedClassInfo, term);
        await getTermsSafe();
      }
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : "Could not save the marks.");
    } finally { setBusy(null); }
  };

  /** Teacher: save, then send her subjects to the office. */
  const handleSubmit = async () => {
    if (!selectedClassInfo) return;
    setBusy("submit"); setPublishError(null); setNotice(null);
    try {
      if (!(await saveDraft())) return;
      const subjects = [...new Set(studentsToSave().flatMap((s) => s.subjects.map((x) => x.subject)))];
      await submitMarks({ class: selectedClassInfo.rawClass, section: selectedClassInfo.rawSection, term, subjects });
      await getTermsSafe();
      setDoneKind("submitted");
      setStep(3);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : "Could not submit the marks.");
    } finally { setBusy(null); }
  };

  /** Office: make every submitted subject visible to parents and pupils. */
  const handlePublish = async () => {
    if (!selectedClassInfo) return;
    setBusy("publish"); setPublishError(null); setNotice(null);
    try {
      const problem = findMarkProblem();
      if (problem) { setPublishError(problem); return; }
      // Anything the office typed or corrected is saved before it goes out.
      if (studentsToSave().length) await saveDraft();
      const r = await publishMarks({ class: selectedClassInfo.rawClass, section: selectedClassInfo.rawSection, term });
      if (!r.published) { setPublishError("Nothing to publish yet. Ask the teachers to submit their marks, or enter them here first."); await loadSheet(selectedClassInfo, term); return; }
      await getTermsSafe();
      refreshPending();
      setDoneKind("published");
      setStep(3);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : "Failed to publish results.");
    } finally { setBusy(null); }
  };

  const handleReturn = async () => {
    if (!selectedClassInfo || !returnFor) return;
    setReturning(true);
    try {
      await returnMarks({ class: selectedClassInfo.rawClass, section: selectedClassInfo.rawSection, term, subject: returnFor, note: returnNote });
      setReturnFor(null); setReturnNote("");
      setNotice("Sent back to the teacher with your note.");
      await loadSheet(selectedClassInfo, term);
      refreshPending();
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : "Could not return the marks.");
      setReturnFor(null);
    } finally { setReturning(false); }
  };

  const openPending = (p: PendingMarks) => {
    const info = classes.find((c) => c.rawClass === p.class && c.rawSection === p.section);
    if (!info) return;
    setTerm(p.term);
    setSelectedClass(info.label);
    setSelectedClassInfo(info);
    void loadSubjectsFor(info.rawClass);
    void loadScheme(info.rawClass, p.term);
    setMarks(info.students.map((s) => ({ name: s.name, studentProfileId: s.profileId, subjects: {} })));
    setSheet(null);
    setNotice(null);
    void loadSheet(info, p.term);
    setStep(2);
  };

  const handleGenerateCards = async () => {
    if (!selectedClassInfo) return;
    setIsGeneratingCards(true);
    setCardsError(null);
    try {
      const res = await getReportCards(
        selectedClassInfo.rawClass,
        selectedClassInfo.rawSection,
        term,
      );
      setCards(res);
      setShowCards(true);
    } catch (err) {
      setCardsError(err instanceof Error ? err.message : "Could not build the report cards.");
      setShowCards(true);
    } finally {
      setIsGeneratingCards(false);
    }
  };

  const handleExportMarks = async () => {
    if (!selectedClassInfo) return;
    setExporting(true);
    setExportError(null);
    try {
      await exportMarksExcel(selectedClassInfo.rawClass, selectedClassInfo.rawSection, term);
    } catch (err) {
      setExportError(`Export failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setExporting(false);
    }
  };

  /** Only subjects with marks entered are published, so optional rows stay empty. */
  const enteredCount = marks.reduce(
    (n, m) =>
      n + Object.values(m.subjects).filter((c) => c.theory.trim() !== "" || c.internal.trim() !== "").length,
    0,
  );

  const resetFlow = () => {
    setStep(1);
    setSelectedClass("");
    setSelectedClassInfo(null);
    setCards(null);
    setShowCards(false);
    setCardsError(null);
    setExportError(null);
    setSubjectNames(FALLBACK_SUBJECTS);
  };

  return (
    <PageSection card
      eyebrow="Academic Performance"
      title="Results"
      description="Record, validate, and publish academic results following the official grading workflow."
    >
      {/* Keeps the report cards readable when the office prints to PDF. */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #report-cards-print, #report-cards-print * { visibility: visible !important; }
          #report-cards-print {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: 0 !important;
            background: #fff !important;
          }
          #report-cards-print .no-print { display: none !important; }
          @page { margin: 12mm; }
        }
      `}</style>

      <div>
        <div>
          <div>
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-5"
                >
                  <div className="max-w-md py-1">
                    <h4 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Select Class</h4>
                    <p className="text-[13px] text-slate-500">Choose the class to begin mark entry for the current term.</p>
                  </div>

                  {isOffice && pending.length > 0 && (
                    <div className="border border-orange-200 bg-[var(--fg-orange-soft)] px-4 py-3">
                      <p className="text-[13px] font-bold text-[var(--fg-ink)]">Waiting for your review ({pending.length})</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {pending.map((p) => (
                          <button
                            key={`${p.class}-${p.section}-${p.term}-${p.subject}`}
                            onClick={() => openPending(p)}
                            className="rounded-lg border border-orange-200 bg-white px-3 py-1.5 text-left text-[12.5px] hover:border-[var(--fg-orange)]"
                          >
                            <span className="font-semibold text-[var(--fg-ink)]">{p.class}-{p.section} · {p.subject}</span>
                            <span className="block text-[11px] text-slate-500">{p.term} · {p.enteredBy ?? "Office"} · {p.pupils} pupils</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isLoadingClasses ? (
                    <div className="flex items-center justify-center py-12">
                      <SpinnerGap size={28} className="animate-spin text-[var(--fg-orange)]" />
                    </div>
                  ) : classes.length === 0 ? (
                    <p className="text-center text-[13px] text-slate-400 py-12">No classes found. Add students via Admission first.</p>
                  ) : (
                    <div className="space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {classes.filter((c) => c.count > 0).map((c) => (
                        <button
                          key={c.label}
                          onClick={() => handleSelectClass(c)}
                          className={`p-4 rounded-xl border text-left transition-all group ${
                            selectedClass === c.label ? "border-[var(--fg-orange)] bg-[var(--fg-orange-soft)]" : "border-[var(--fg-line)] bg-white hover:border-slate-300"
                          }`}
                        >
                          <Table size={22} className={`mb-2 transition-colors ${selectedClass === c.label ? "text-[var(--fg-orange-deep)]" : "text-slate-300 group-hover:text-slate-400"}`} />
                          <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{c.label}</div>
                          <div className="text-[10.5px] font-medium text-slate-500 uppercase mt-0.5">{c.count} {c.count === 1 ? "Student" : "Students"}</div>
                        </button>
                      ))}
                    </div>
                    {classes.some((c) => c.count === 0) && (
                      <div>
                        <p className="text-[12px] font-semibold text-slate-500">No students enrolled yet</p>
                        <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
                          {classes.filter((c) => c.count === 0).map((c) => c.label).join(" · ")}
                        </p>
                      </div>
                    )}
                    </div>
                  )}
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-3"
                >
                  {/* Toolbar: what you are editing on the left, actions on the right */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setStep(1)}
                        className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                      >
                        <CaretLeft size={14} weight="bold" /> Classes
                      </button>
                      <div>
                        <h4 className="text-[15px] font-bold leading-tight text-[var(--fg-ink)]">Class {selectedClass.replace(/^Class\s+/, "")}</h4>
                        <p className="text-[11.5px] text-slate-500">
                          {marks.length} student{marks.length === 1 ? "" : "s"} · {subjectNames.length} subject{subjectNames.length === 1 ? "" : "s"} · {enteredCount} mark{enteredCount === 1 ? "" : "s"} entered
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={term}
                        onChange={(e) => changeTerm(e.target.value)}
                        title="Terms marked ✓ already have marks recorded"
                        aria-label="Term"
                        className="h-8 rounded-lg border border-[var(--fg-line)] bg-white px-3 text-[13px] text-slate-700 outline-none focus:border-[var(--fg-orange)]"
                      >
                        {(examTypes.length ? examTypes : [term]).map((t) => (
                          <option key={t} value={t}>{t}{recordedTerms.includes(t) ? " ✓" : ""}</option>
                        ))}
                      </select>
                      <button
                        onClick={handleExportMarks}
                        disabled={exporting}
                        title="Download the mark sheet as .xlsx"
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
                      >
                        {exporting ? <SpinnerGap size={15} className="animate-spin" /> : <DownloadSimple size={15} weight="bold" />}
                        Excel
                      </button>
                      <button
                        onClick={handleSave}
                        disabled={busy !== null}
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                      >
                        {busy === "save" ? "Saving…" : isOffice ? "Save changes" : "Save draft"}
                      </button>
                      {isOffice ? (
                        <button
                          onClick={handlePublish}
                          disabled={busy !== null || !((sheet?.subjects ?? []).some((s) => s.status === "submitted") || studentsToSave().length > 0)}
                          title="Publishes the subjects the teachers submitted and any marks you entered yourself"
                          className="flex h-8 items-center gap-2 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                        >
                          {busy === "publish" ? "Publishing…" : "Publish results"}
                          <CloudArrowUp size={15} weight="fill" />
                        </button>
                      ) : (
                        <button
                          onClick={handleSubmit}
                          disabled={busy !== null}
                          className="flex h-8 items-center gap-2 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                        >
                          {busy === "submit" ? "Submitting…" : "Submit to office"}
                          <CloudArrowUp size={15} weight="fill" />
                        </button>
                      )}
                    </div>
                  </div>

                  {publishError && <p role="alert" className="rounded-lg border border-orange-200 bg-[var(--fg-orange-soft)] px-3 py-2 text-[13px] font-semibold text-[var(--fg-ink)]">{publishError}</p>}
                  {exportError && <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-600">{exportError}</p>}
                  {notice && <p role="status" className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-700">{notice}</p>}

                  {/* Cross-check panel: who entered what, how complete it is, and the numbers to compare */}
                  {sheet && sheet.subjects.length > 0 && (
                    <div className="overflow-x-auto border border-slate-300 bg-white">
                      <table className="w-full border-collapse text-[12.5px]">
                        <thead className="bg-[#F1F3F6] text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                          <tr>
                            {["Subject", "Status", "Entered by", "Pupils", "Average", "High", "Low", "Absent", ""].map((h) => (
                              <th key={h} className="border border-slate-300 px-3 py-1.5 text-left">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sheet.subjects.map((s) => (
                            <tr key={s.subject}>
                              <td className="border border-slate-300 px-3 py-1.5 font-semibold text-[var(--fg-ink)]">{s.subject}</td>
                              <td className="border border-slate-300 px-3 py-1.5"><StatusChip status={s.status} /></td>
                              <td className="border border-slate-300 px-3 py-1.5 text-slate-600">{s.enteredBy ?? "Office"}</td>
                              <td className="border border-slate-300 px-3 py-1.5 tabular-nums">{s.count}{s.missing > 0 ? <span className="text-rose-600"> ({s.missing} missing)</span> : null}</td>
                              <td className="border border-slate-300 px-3 py-1.5 tabular-nums">{s.average ?? "—"}</td>
                              <td className="border border-slate-300 px-3 py-1.5 tabular-nums">{s.highest ?? "—"}</td>
                              <td className="border border-slate-300 px-3 py-1.5 tabular-nums">{s.lowest ?? "—"}</td>
                              <td className="border border-slate-300 px-3 py-1.5 tabular-nums">{s.absent}</td>
                              <td className="border border-slate-300 px-3 py-1.5">
                                {s.note && s.status === "draft" ? <span className="text-rose-600">Returned: {s.note}</span> : null}
                                {isOffice && s.status === "submitted" ? (
                                  <button onClick={() => { setReturnFor(s.subject); setReturnNote(""); }} className="rounded-md border border-slate-200 px-2 py-0.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50">Return to teacher</button>
                                ) : null}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {subjectsLoading ? (
                    <p className="border border-dashed border-slate-300 px-4 py-10 text-center text-[13px] text-slate-500">Loading subjects…</p>
                  ) : (
                    /* The sheet: grid lines, sticky headers, sticky name column, one cell per mark */
                    <div className="max-h-[calc(100vh-290px)] overflow-auto border border-slate-300 bg-white">
                      <table className="border-collapse text-[13px]" style={{ tableLayout: "fixed", width: 40 + 180 + subjectNames.length * 2 * 66 + 72 }}>
                        <colgroup>
                          <col style={{ width: 40 }} />
                          <col style={{ width: 180 }} />
                          {subjectNames.flatMap((s) => [<col key={s + "t"} style={{ width: 66 }} />, <col key={s + "i"} style={{ width: 66 }} />])}
                          <col style={{ width: 72 }} />
                        </colgroup>
                        <thead className="sticky top-0 z-20 bg-[#F1F3F6] text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                          <tr>
                            <th rowSpan={2} className="sticky left-0 z-30 border border-slate-300 bg-[#F1F3F6] px-2 py-1 text-center">#</th>
                            <th rowSpan={2} className="sticky left-10 z-30 border border-slate-300 bg-[#F1F3F6] px-3 py-1 text-left">Student</th>
                            {subjectNames.map((s) => (
                              <th key={s} colSpan={2} className="border border-slate-300 px-2 py-1 text-center leading-tight">{s}<div className="mt-0.5 flex justify-center"><StatusChip status={statusOf(s)} small /></div></th>
                            ))}
                            <th rowSpan={2} className="min-w-[72px] border border-slate-300 px-3 py-1 text-center">Total</th>
                          </tr>
                          <tr className="text-[10px] normal-case tracking-normal text-slate-500">
                            {subjectNames.map((s) => {
                              const lim = limitsFor(s);
                              return (
                                <React.Fragment key={s}>
                                  <th className="border border-slate-300 px-1 py-1 text-center font-medium leading-tight">Theory<span className="block text-slate-400">/{lim.theoryMax}</span></th>
                                  <th className="border border-slate-300 px-1 py-1 text-center font-medium leading-tight">Internal<span className="block text-slate-400">/{lim.internalMax}</span></th>
                                </React.Fragment>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {marks.map((student, i) => (
                            <tr key={student.studentProfileId ?? i} className="group">
                              <td className="sticky left-0 z-10 border border-slate-300 bg-[#F8F9FB] px-2 text-center text-[11px] tabular-nums text-slate-500">{i + 1}</td>
                              <td className="sticky left-10 z-10 whitespace-nowrap border border-slate-300 bg-white px-3 font-semibold text-[var(--fg-ink)] group-hover:bg-slate-50">{student.name}</td>
                              {subjectNames.map((s, si) => {
                                const cell = student.subjects[s] ?? { theory: "", internal: "" };
                                const lim = limitsFor(s);
                                const bad = (value: string, max: number, allowAb: boolean) => {
                                  if (!value.trim() || (allowAb && isAbsent(value))) return false;
                                  const n = Number(value);
                                  return !Number.isFinite(n) || n < 0 || n > max;
                                };
                                const cellCls = (invalid: boolean) =>
                                  `block h-9 w-full min-w-[56px] bg-transparent px-1 text-center text-[13px] tabular-nums text-[var(--fg-ink)] outline-none focus:bg-[var(--fg-orange-soft)] focus:ring-2 focus:ring-inset focus:ring-[var(--fg-orange)] ${
                                    invalid ? "bg-rose-50 text-rose-600" : ""
                                  }`;
                                // Enter / arrow keys move through the sheet like a spreadsheet.
                                const move = (e: React.KeyboardEvent<HTMLInputElement>, col: number) => {
                                  const dr = e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey) ? 1 : e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 0;
                                  if (!dr) return;
                                  e.preventDefault();
                                  document.querySelector<HTMLInputElement>(`[data-cell="${i + dr}-${col}"]`)?.focus();
                                };
                                return (
                                  <React.Fragment key={s}>
                                    <td className="border border-slate-300 p-0 group-hover:bg-slate-50/60">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        data-cell={`${i}-${si * 2}`}
                                        value={cell.theory}
                                        onChange={(e) => updateMark(i, s, "theory", e.target.value)}
                                        onKeyDown={(e) => move(e, si * 2)}
                                        onFocus={(e) => e.currentTarget.select()}
                                        aria-label={`${student.name} ${s} theory`}
                                        readOnly={!canEdit(s)}
                                        className={`${cellCls(bad(cell.theory, lim.theoryMax, true))} ${canEdit(s) ? "" : "cursor-not-allowed bg-slate-100/70 text-slate-500"}`}
                                      />
                                    </td>
                                    <td className="border border-slate-300 p-0 group-hover:bg-slate-50/60">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        data-cell={`${i}-${si * 2 + 1}`}
                                        value={cell.internal}
                                        onChange={(e) => updateMark(i, s, "internal", e.target.value)}
                                        onKeyDown={(e) => move(e, si * 2 + 1)}
                                        onFocus={(e) => e.currentTarget.select()}
                                        aria-label={`${student.name} ${s} internal`}
                                        readOnly={!canEdit(s)}
                                        className={`${cellCls(bad(cell.internal, lim.internalMax, false))} ${canEdit(s) ? "" : "cursor-not-allowed bg-slate-100/70 text-slate-500"}`}
                                      />
                                    </td>
                                  </React.Fragment>
                                );
                              })}
                              <td className="border border-slate-300 bg-[#F8F9FB] px-3 text-center font-bold tabular-nums text-[var(--fg-orange-deep)]">
                                {safeTotal(student)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p className="flex items-center gap-1.5 text-[12px] text-slate-500">
                    <Warning size={14} className="shrink-0 text-[var(--fg-orange-deep)]" />
                    {isOffice ? "Cross-check each subject against the answer scripts, then publish. Return a subject to its teacher if something is wrong." : "Marks stay private until the office publishes them. Submit a subject only when every pupil has a mark."} Type AB for absent. Enter or the arrow keys move between cells.
                  </p>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div 
                  key="step3"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center py-8"
                >
                  <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] mb-4">
                    <CheckCircle size={32} weight="fill" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--fg-ink)] mb-1.5">{doneKind === "submitted" ? "Sent to the office" : "Results Published"}</h3>
                  <p className="text-[13px] text-slate-500 max-w-sm mx-auto mb-6">
                    <span className="font-semibold text-[var(--fg-ink)]">{term}</span> results for <span className="font-semibold text-[var(--fg-ink)]">{selectedClass}</span> {doneKind === "submitted" ? "are with the office for checking. You will be told if anything is sent back." : "are now visible to parents and pupils."}
                  </p>
                  
                  <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <button 
                      onClick={resetFlow}
                      className="flex h-9 items-center justify-center gap-2 px-5 bg-[var(--fg-ink)] text-white rounded-lg text-[13px] font-semibold hover:bg-slate-800 transition-all"
                    >
                      Process Another Class
                    </button>
                    <button
                      onClick={handleGenerateCards}
                      disabled={isGeneratingCards}
                      className="flex h-9 items-center justify-center gap-2 px-5 bg-white border border-slate-200 text-slate-700 rounded-lg text-[13px] font-semibold hover:bg-slate-50 transition-all disabled:opacity-60"
                    >
                      {isGeneratingCards ? <SpinnerGap size={16} className="animate-spin" /> : <FilePdf size={16} />}
                      {isGeneratingCards ? "Building..." : "Generate Report Cards"}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ═══════════ Report cards (printable) ═══════════ */}
        {showCards && (
          <div
            id="report-cards-print"
            className="mt-4 rounded-2xl border border-[var(--fg-line)] bg-white p-5"
          >
            <div className="no-print flex items-center justify-between mb-5 pb-3 border-b border-[var(--fg-line)]">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowCards(false)}
                  className="flex h-8 items-center gap-1.5 px-3 border border-slate-200 bg-white rounded-lg text-[13px] font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  <X size={14} weight="bold" /> Close
                </button>
              </div>
              <button
                onClick={() => window.print()}
                className="flex h-9 items-center gap-2 px-4 bg-[var(--fg-ink)] text-white rounded-lg font-semibold text-[13px] hover:bg-slate-800 transition-all"
              >
                <Printer size={16} weight="bold" /> Print / Save as PDF
              </button>
            </div>

            {cardsError && (
              <p className="text-[13px] font-semibold text-[var(--fg-ink)] bg-[var(--fg-orange-soft)] border border-orange-200 px-3 py-2 rounded-lg mb-4">
                {cardsError}
              </p>
            )}

            {cards && (
              <>
                <div className="no-print text-center mb-5">
                  <h3 className="text-lg font-bold text-[var(--fg-ink)]">{cards.school.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {cards.school.address ? `${cards.school.address} · ` : ""}
                    {cards.school.board} · {cards.school.mediumOfInstruction} medium
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 mt-1">
                    Academic Year {cards.academicYear} · Class {cards.class}-{cards.section} · {cards.term}
                  </p>
                </div>

                {cards.summary.withResults === 0 ? (
                  <p className="text-center text-sm text-slate-400 py-10">
                    No marks have been recorded for {cards.term} in Class {cards.class}-{cards.section} yet.
                  </p>
                ) : (
                  <div className="space-y-6">
                    <div className="no-print flex flex-wrap gap-2 text-xs font-semibold">
                      <span className="text-slate-600 border border-dashed border-slate-300 px-2.5 py-0.5 rounded-full">{cards.summary.withResults} report card{cards.summary.withResults === 1 ? "" : "s"}</span>
                      <span className="text-[var(--fg-orange-deep)] bg-[var(--fg-orange-soft)] px-2.5 py-0.5 rounded-full">{cards.summary.passed} passed</span>
                      <span className="text-white bg-[var(--fg-ink)] px-2.5 py-0.5 rounded-full">{cards.summary.failed} failed</span>
                      {cards.gradingScale && (
                        <span className="text-slate-600 border border-dashed border-slate-300 px-2.5 py-0.5 rounded-full">
                          Scale: {cards.gradingScale.name} (pass {cards.gradingScale.passMark})
                        </span>
                      )}
                    </div>

                    {cards.students.map((card) => (
                      <ReportCardView key={card.student.profileId} card={card} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={returnFor !== null}
        title={`Return ${returnFor ?? ""} to the teacher?`}
        confirmLabel="Return with note"
        loading={returning}
        loadingLabel="Returning…"
        onConfirm={handleReturn}
        onClose={() => setReturnFor(null)}
      >
        <p className="mb-2">The marks go back to draft so the teacher can correct them. Say what to fix.</p>
        <textarea
          value={returnNote}
          onChange={(e) => setReturnNote(e.target.value)}
          rows={3}
          placeholder="For example: Sneha's theory mark looks too high. Please check the script."
          className="w-full rounded-lg border border-slate-200 p-2 text-[13px] text-[var(--fg-ink)] outline-none focus:border-[var(--fg-orange)]"
        />
      </ConfirmDialog>
    </PageSection>
  );
}

const STATUS_STYLE: Record<SubjectStatus, string> = {
  empty: "bg-slate-100 text-slate-500",
  draft: "bg-amber-50 text-amber-700",
  submitted: "bg-sky-50 text-sky-700",
  published: "bg-emerald-50 text-emerald-700",
};
const STATUS_LABEL: Record<SubjectStatus, string> = { empty: "No marks", draft: "Draft", submitted: "Submitted", published: "Published" };

function StatusChip({ status, small = false }: { status: SubjectStatus; small?: boolean }) {
  return (
    <span className={`inline-block rounded-full font-semibold normal-case tracking-normal ${STATUS_STYLE[status]} ${small ? "px-1.5 py-px text-[9.5px]" : "px-2 py-0.5 text-[11px]"}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** dd/mm/yyyy, as printed on the school's cards. Leaves unrecognised values alone. */
function formatDob(value: string) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return value || "—";
}

/**
 * One pupil's printable report card, laid out like the school's own cards:
 * student block, scholastic table (theory + internal), grand total, grading
 * scale and the three signatures.
 */
function ReportCardView({ card }: { card: ReportCardsResponse["students"][number] }) {
  const { student, subjects, summary, school, gradingScale } = card;
  const head = subjects[0];
  const theoryMax = head?.theoryMax ?? 80;
  const internalMax = head?.internalMax ?? 20;
  const fullMax = theoryMax + internalMax;
  const bands = gradingScale?.bands ?? [];
  const termLabel = card.displayTerm || card.term;

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white print:break-after-page print:rounded-none print:border-0">
      <div className="border-b border-[var(--fg-line)] px-5 py-4 text-center">
        <p className="text-[17px] font-bold uppercase tracking-wide text-[var(--fg-ink)]">{school.name}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">{school.address}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {[
            school.board ?? "",
            school.affiliationNo ? `Affiliation No. ${school.affiliationNo}` : "",
            school.schoolCode ? `School Code ${school.schoolCode}` : "",
            school.website ?? "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-600">
          Report Card{school.academicYear ? ` · Academic Session ${school.academicYear}` : ""}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 border-b border-[var(--fg-line)] px-5 py-3 text-[12.5px] sm:grid-cols-2">
        <p><span className="text-slate-500">Student&apos;s Name: </span><span className="font-semibold text-[var(--fg-ink)]">{student.name}</span></p>
        <p><span className="text-slate-500">Class / Section: </span><span className="font-semibold text-[var(--fg-ink)]">{student.className} ({student.section})</span></p>
        <p><span className="text-slate-500">Roll No.: </span><span className="font-semibold text-[var(--fg-ink)]">{student.classRoll ?? "—"}</span></p>
        <p><span className="text-slate-500">Adm No.: </span><span className="font-semibold text-[var(--fg-ink)]">{student.admissionNo || student.rollNo}</span></p>
        <p><span className="text-slate-500">Date of Birth: </span><span className="font-semibold text-[var(--fg-ink)]">{formatDob(student.dob)}</span></p>
        <p><span className="text-slate-500">Mother&apos;s Name: </span><span className="font-semibold text-[var(--fg-ink)]">{student.motherName || "—"}</span></p>
        <p className="sm:col-start-2"><span className="text-slate-500">Father&apos;s Name: </span><span className="font-semibold text-[var(--fg-ink)]">{student.fatherName || "—"}</span></p>
      </div>

      {subjects.length === 0 ? (
        <p className="px-5 py-4 text-xs text-slate-500">No marks recorded for this term.</p>
      ) : (
        <div className="px-5 py-3">
          <p className="mb-1 text-[12px] font-bold uppercase tracking-[0.1em] text-[var(--fg-ink)]">Scholastic</p>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">{termLabel}</p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-[#F6F7F9] text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                  <th className="border border-[var(--fg-line)] px-3 py-2">Subjects</th>
                  <th className="border border-[var(--fg-line)] px-3 py-2 text-center">{termLabel} Theory ({theoryMax})</th>
                  <th className="border border-[var(--fg-line)] px-3 py-2 text-center">{termLabel} Internal ({internalMax})</th>
                  <th className="border border-[var(--fg-line)] px-3 py-2 text-center">Total ({fullMax})</th>
                  <th className="border border-[var(--fg-line)] px-3 py-2 text-center">Grade</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((s) => (
                  <tr key={s.subject}>
                    <td className="border border-[var(--fg-line)] px-3 py-2 font-semibold text-[var(--fg-ink)]">{s.subject}</td>
                    <td className="border border-[var(--fg-line)] px-3 py-2 text-center">
                      {s.absent ? "AB" : s.exam}
                      {s.theoryMax !== theoryMax ? <span className="text-slate-400"> /{s.theoryMax}</span> : null}
                    </td>
                    <td className="border border-[var(--fg-line)] px-3 py-2 text-center">
                      {s.internal}
                      {s.internalMax !== internalMax ? <span className="text-slate-400"> /{s.internalMax}</span> : null}
                    </td>
                    <td className="border border-[var(--fg-line)] px-3 py-2 text-center font-bold text-[var(--fg-ink)]">
                      {s.total}
                      {s.maxMark !== fullMax ? <span className="font-normal text-slate-400"> /{s.maxMark}</span> : null}
                    </td>
                    <td className="border border-[var(--fg-line)] px-3 py-2 text-center font-bold text-[var(--fg-orange-deep)]">{s.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-[12.5px] font-semibold text-[var(--fg-ink)]">
            Grand Total: {summary.totalObtained}/{summary.totalMax}
            <span className="mx-3 text-slate-300">|</span>
            Percentage: {Number.isInteger(summary.percentage) ? summary.percentage : summary.percentage.toFixed(1)}%
            <span className="mx-3 text-slate-300">|</span>
            Overall Grade: {summary.overallGrade}
            {summary.subjectsFailed.length > 0 && (
              <span className="ml-3 font-normal text-slate-500">Needs support in: {summary.subjectsFailed.join(", ")}</span>
            )}
          </p>
        </div>
      )}

      {bands.length > 0 && (
        <div className="px-5 pb-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Grading Scale · Scholastic Areas</p>
          <table className="w-full border-collapse text-center text-[11px]">
            <tbody>
              <tr>
                <td className="border border-[var(--fg-line)] bg-[#F6F7F9] px-2 py-1 text-left font-semibold">Marks Range</td>
                {bands.map((b) => (
                  <td key={b.grade} className="border border-[var(--fg-line)] px-2 py-1">{b.minMark}–{b.maxMark}</td>
                ))}
              </tr>
              <tr>
                <td className="border border-[var(--fg-line)] bg-[#F6F7F9] px-2 py-1 text-left font-semibold">Grade</td>
                {bands.map((b) => (
                  <td key={b.grade} className="border border-[var(--fg-line)] px-2 py-1 font-semibold">{b.grade}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-3 gap-6 px-5 pb-5 pt-10 text-center text-[11.5px] text-slate-600">
        {["Class Teacher Sign", "Parent Sign", "Principal Sign"].map((label) => (
          <div key={label} className="border-t border-slate-300 pt-1.5">{label}</div>
        ))}
      </div>
    </div>
  );
}
