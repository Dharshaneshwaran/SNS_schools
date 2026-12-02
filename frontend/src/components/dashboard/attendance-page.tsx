"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate } from "../../lib/screen-names";
import { useAuthResource } from "../../hooks/use-auth-resource";
import { getAttendance } from "../../services/mock-data-service";
import { PageSection } from "./page-section";
import { DailySummaryPanel } from "./daily-summary-panel";
import { ResourceError, ResourceLoading } from "./resource-states";
import { Users, Check, X, CaretLeft, CaretRight, MagnifyingGlass, FloppyDisk, SpinnerGap, Clock, CalendarBlank, TrendDown, BellRinging } from "@phosphor-icons/react";
import { markAttendance, markTeacherAttendance, updateAttendanceRules } from "../../services/attendance-service";
import { useAuth } from "../../hooks/use-auth";
import { apiRequest } from "../../services/api-client";

export function AttendancePage() {
  const { session } = useAuth();
  const [view, setView] = useState<"teacher" | "class" | "student" | "daily" | "rules">("teacher");
  // A class teacher opens straight onto her pupils; the office starts on the staff register.
  const roleNow = session?.user.role;
  useEffect(() => {
    if (roleNow === "teacher") setView("student");
  }, [roleNow]);
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  // localAttendance: keyed by class for students, "__TEACHERS__" for teachers
  const [localAttendance, setLocalAttendance] = useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  // What a tick-box click records: "Present" or "Absent".
  const [mode, setMode] = useState<"Present" | "Absent">("Present");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [classSearch, setClassSearch] = useState("");
  const [pctFilter, setPctFilter] = useState("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState("All");

  // Attendance rules panel (admin-only writes)
  const [rulesDraft, setRulesDraft] = useState<Record<string, number> | null>(null);
  const [rulesMsg, setRulesMsg] = useState<string | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [savingRules, setSavingRules] = useState(false);

  const loadAttendance = useCallback(
    (accessToken: string) => getAttendance(accessToken),
    [],
  );
  const { data, error, isLoading } = useAuthResource(loadAttendance);

  // The office and the coordinator of a wing answer leave requests here. Other teachers can read them.
  const [answeredLeaves, setAnsweredLeaves] = useState<Record<string, string>>({});
  const canAnswerLeave = roleNow === "admin" || roleNow === "leader" || Boolean(data?.scope?.coordinator);
  const answerLeave = async (id: string, status: "approved" | "rejected") => {
    try {
      await apiRequest(`/leaves/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setAnsweredLeaves((p) => ({ ...p, [id]: status }));
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : "Could not save the answer.");
    }
  };

  // Seed the editable draft from whatever the server last saved.
  useEffect(() => {
    if (data?.rules) setRulesDraft({ ...data.rules });
  }, [data?.rules]);

  // Backend only lets `admin` write rules; everyone else sees them read-only.
  const canEditRules = session?.user.role === "admin";

  // Teachers may record their own attendance only (backend enforces this too).
  const myEmpId = session?.user.teacherProfile?.employeeId;
  const canMarkAllTeachers = session?.user.role === "admin";
  const teacherRows = (data?.teachers ?? []).filter((t) =>
    canMarkAllTeachers ? true : Boolean(myEmpId) && t.empId === myEmpId,
  );

  const RULE_FIELDS = [
    { key: "lateAfterMinutes", label: "Late arrival after", suffix: "minutes", min: 0, max: 180,
      hint: "A pupil arriving later than this past roll call is recorded as Late." },
    { key: "minAttendancePercent", label: "Minimum attendance", suffix: "%", min: 1, max: 100,
      hint: "Pupils below this are listed under low attendance." },
    { key: "consecutiveAbsenceAlerts", label: "Absence alert after", suffix: "days", min: 1, max: 30,
      hint: "Consecutive days absent before a guardian is alerted." },
    { key: "monthlyReportDay", label: "Monthly report day", suffix: "of month", min: 1, max: 28,
      hint: "Day the monthly attendance report is generated." },
  ] as const;

  const handleSaveRules = async () => {
    if (!rulesDraft) return;
    setSavingRules(true);
    setRulesMsg(null);
    setRulesError(null);
    try {
      const updated = await updateAttendanceRules(rulesDraft);
      setRulesDraft({ ...updated });
      setRulesMsg("Rules saved.");
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : "Could not save the rules.");
    } finally {
      setSavingRules(false);
      setTimeout(() => { setRulesMsg(null); setRulesError(null); }, 6000);
    }
  };

  const TEACHER_KEY = "__TEACHERS__";

  // ─── Student helpers ────────────────────────────────────────────
  const toggleStudentStatus = (rollNo: string) => {
    if (!selectedClass) return;
    const currentStatus = localAttendance[selectedClass]?.[rollNo] ||
      data?.studentsAttendance[selectedClass]?.find(s => s.rollNo === rollNo)?.status ||
      "Present";
    const newStatus = currentStatus === mode ? (mode === "Present" ? "Absent" : "Present") : mode;
    setLocalAttendance({
      ...localAttendance,
      [selectedClass]: { ...(localAttendance[selectedClass] || {}), [rollNo]: newStatus },
    });
  };

  const markAllStudentsPresent = () => {
    if (!selectedClass || !data) return;
    const students = data.studentsAttendance[selectedClass] || [];
    const all: Record<string, string> = {};
    students.forEach(s => { all[s.rollNo] = "Present"; });
    setLocalAttendance({ ...localAttendance, [selectedClass]: { ...(localAttendance[selectedClass] || {}), ...all } });
  };

  const markAllStudentsAbsent = () => {
    if (!selectedClass || !data) return;
    const students = data.studentsAttendance[selectedClass] || [];
    const all: Record<string, string> = {};
    students.forEach(s => { all[s.rollNo] = "Absent"; });
    setLocalAttendance({ ...localAttendance, [selectedClass]: { ...(localAttendance[selectedClass] || {}), ...all } });
  };

  const handleSaveStudentAttendance = async () => {
    if (!selectedClass || !data || !session?.accessToken) return;
    const students = data.studentsAttendance[selectedClass] || [];
    const [cls, sec] = selectedClass.split('-');
    const today = new Date().toISOString().split('T')[0];
    const records = students.map(s => ({
      studentId: s.rollNo,
      status: localAttendance[selectedClass]?.[s.rollNo] || s.status || "Present",
    }));
    setSaving(true); setSaveMsg(null);
    try {
      const res = await markAttendance({ date: today, class: cls, section: sec ?? '', records });
      setSaveMsg(`✓ Saved ${res.marked} student records`);
    } catch { setSaveMsg("Failed to save. Try again."); }
    finally { setSaving(false); setTimeout(() => setSaveMsg(null), 4000); }
  };

  const getStudentCount = () => {
    if (!selectedClass || !data) return { present: 0, absent: 0, notMarked: 0, total: 0 };
    const students = data.studentsAttendance[selectedClass] || [];
    let present = 0, absent = 0, notMarked = 0;
    students.forEach(s => {
      const st = localAttendance[selectedClass]?.[s.rollNo] || s.status;
      if (st === "Present") present++; else if (st === "Absent") absent++; else notMarked++;
    });
    return { present, absent, notMarked, total: students.length };
  };

  // ─── Teacher helpers ────────────────────────────────────────────
  const toggleTeacherStatus = (empId: string) => {
    const teacher = data?.teachers?.find(t => t.empId === empId);
    const currentStatus = localAttendance[TEACHER_KEY]?.[empId] || teacher?.status || "Not Marked";
    const newStatus = currentStatus === mode ? (mode === "Present" ? "Absent" : "Present") : mode;
    setLocalAttendance({
      ...localAttendance,
      [TEACHER_KEY]: { ...(localAttendance[TEACHER_KEY] || {}), [empId]: newStatus },
    });
  };

  const markAllTeachersPresent = () => {
    if (!data?.teachers) return;
    const all: Record<string, string> = {};
    data.teachers.forEach(t => { all[t.empId] = "Present"; });
    setLocalAttendance({ ...localAttendance, [TEACHER_KEY]: { ...(localAttendance[TEACHER_KEY] || {}), ...all } });
  };

  const markAllTeachersAbsent = () => {
    if (!data?.teachers) return;
    const all: Record<string, string> = {};
    data.teachers.forEach(t => { all[t.empId] = "Absent"; });
    setLocalAttendance({ ...localAttendance, [TEACHER_KEY]: { ...(localAttendance[TEACHER_KEY] || {}), ...all } });
  };

  const handleSaveTeacherAttendance = async () => {
    if (!teacherRows.length || !session?.accessToken) return;
    const today = new Date().toISOString().split('T')[0];
    const records = teacherRows.map(t => ({
      teacherId: t.empId,
      status: localAttendance[TEACHER_KEY]?.[t.empId] || t.status || "Present",
      department: t.department,
    }));
    setSaving(true); setSaveMsg(null);
    try {
      const res = await markTeacherAttendance({ date: today, records });
      setSaveMsg(`✓ Saved ${res.marked} teacher records`);
    } catch { setSaveMsg("Failed to save. Try again."); }
    finally { setSaving(false); setTimeout(() => setSaveMsg(null), 4000); }
  };

  const getTeacherCount = () => {
    if (!data?.teachers) return { present: 0, absent: 0, notMarked: 0, total: 0 };
    let present = 0, absent = 0, notMarked = 0;
    // A teacher only marks herself, so her counts are her own row, not the whole staff.
    const rows = canMarkAllTeachers ? data.teachers : teacherRows;
    rows.forEach(t => {
      const st = localAttendance[TEACHER_KEY]?.[t.empId] || t.status;
      if (st === "Present") present++; else if (st === "Absent") absent++; else notMarked++;
    });
    return { present, absent, notMarked, total: rows.length };
  };

  // Derive class list
  const CLASSES = data ? Object.keys(data.studentsAttendance ?? {}).filter(k => k !== 'Unassigned') : [];

  const pctOf = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  const tabs = (
    [
      { id: "teacher", label: roleNow === "teacher" ? "My Attendance" : "Teacher Attendance" },
      { id: "class", label: "Class-wise Summary" },
      { id: "student", label: "Student Attendance" },
      { id: "daily", label: "Daily Report" },
      { id: "rules", label: "Rules & Alerts" },
    ] as const
  ).filter((t) => t.id !== "rules" || roleNow !== "teacher").map((t) => (
    <button
      key={t.id}
      onClick={() => { setView(t.id); setSelectedClass(null); }}
      className={`h-8 rounded-full px-4 text-[12.5px] font-medium transition-colors ${
        view === t.id
          ? "bg-[var(--fg-soft)] text-[var(--fg-ink)] font-semibold border border-slate-200"
          : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
      }`}
    >
      {t.label}
    </button>
  ));

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  // ── Teacher tab derived data ──
  const teacherCounts = getTeacherCount();
  const teacherStatusOf = (t: { empId: string; status: string }) =>
    localAttendance[TEACHER_KEY]?.[t.empId] || t.status || "Not Marked";
  const departments = Array.from(new Set(teacherRows.map((t) => t.department).filter(Boolean)));
  const visibleTeachers = teacherRows.filter((t) => {
    const q = teacherSearch.trim().toLowerCase();
    if (q && !`${t.name} ${t.empId}`.toLowerCase().includes(q)) return false;
    if (deptFilter && t.department !== deptFilter) return false;
    if (statusFilter !== "All") {
      const st = teacherStatusOf(t);
      if (statusFilter === "Not Marked" ? st === "Present" || st === "Absent" : st !== statusFilter) return false;
    }
    return true;
  });

  // ── Class / student tab derived data ──
  const classRows = (data?.classWiseAttendance ?? []).filter((entry) => {
    const q = classSearch.trim().toLowerCase();
    if (q && !entry.class.toLowerCase().includes(q)) return false;
    if (pctFilter !== "all") {
      const p = parseInt(entry.percentage, 10);
      if (Number.isNaN(p)) return false;
      if (pctFilter === "95" && p < 95) return false;
      if (pctFilter === "90" && (p < 90 || p >= 95)) return false;
      if (pctFilter === "low" && p >= 90) return false;
    }
    return true;
  });
  const totalStudents = Object.entries(data?.studentsAttendance ?? {})
    .filter(([k]) => k !== "Unassigned")
    .reduce((n, [, list]) => n + list.length, 0);
  const marked = (data?.summary.present ?? 0) + (data?.summary.onLeave ?? 0);

  const studentStatusOf = (s: { rollNo: string; status: string }) =>
    (selectedClass && localAttendance[selectedClass]?.[s.rollNo]) || s.status;
  const visibleStudents = (selectedClass ? data?.studentsAttendance?.[selectedClass] ?? [] : []).filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (q && !`${s.name} ${s.rollNo}`.toLowerCase().includes(q)) return false;
    if (studentStatusFilter !== "All") {
      const st = studentStatusOf(s);
      const norm = st === "P" ? "Present" : st === "A" ? "Absent" : st;
      if (norm !== studentStatusFilter) return false;
    }
    return true;
  });
  const visibleClassCards = CLASSES.filter((c) => c.toLowerCase().includes(classSearch.trim().toLowerCase()));

  const markControls = (
    counts: { present: number; absent: number; notMarked: number },
    onAllPresent: (() => void) | null,
    onAllAbsent: (() => void) | null,
    onSave: () => void,
  ) => (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-lg bg-slate-100 p-0.5">
        {(["Present", "Absent"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
              mode === m ? "bg-white text-[var(--fg-ink)] shadow-sm" : "text-slate-600"
            }`}
          >
            {m === "Present" ? <Check size={12} weight="bold" /> : <X size={12} weight="bold" />}
            Mark {m}
          </button>
        ))}
      </div>

      {onAllPresent && (
        <button onClick={onAllPresent} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors">
          All Present
        </button>
      )}
      {onAllAbsent && (
        <button onClick={onAllAbsent} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors">
          All Absent
        </button>
      )}
      <button
        onClick={onSave}
        disabled={saving}
        className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-60"
      >
        {saving && <SpinnerGap size={13} className="animate-spin" />}
        {saving ? "Saving..." : "Save Attendance"}
      </button>
      {saveMsg && <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-600">{saveMsg}</span>}
    </div>
  );

  return (
    <PageSection
      card
      eyebrow="Attendance"
      title={selectedClass ? `Attendance · Class ${selectedClass}` : "Attendance"}
      description="Mark and review daily attendance for teachers and students."
      tabs={tabs}
    >
      {isLoading ? <ResourceLoading label="attendance" /> : null}
      {error ? <ResourceError label="attendance" message={error} /> : null}

      {data && (
        <div className="space-y-4">

          {/* ═══════════════════════════════════════════════════════
              TEACHER ATTENDANCE TAB
              ═══════════════════════════════════════════════════════ */}
          {view === "daily" && <DailySummaryPanel />}

          {view === "teacher" && (
            <div className="space-y-4">
              <StatStrip
                cells={[
                  { label: "Total Faculty", value: String(teacherCounts.total), dot: "bg-[var(--fg-ink)]" },
                  { label: "Present", value: String(teacherCounts.present), tag: `${pctOf(teacherCounts.present, teacherCounts.total)}%`, dot: "bg-[var(--fg-ink)]", warm: true },
                  { label: "Absent", value: String(teacherCounts.absent), tag: `${pctOf(teacherCounts.absent, teacherCounts.total)}%`, dot: "bg-[var(--fg-ink)]" },
                  { label: "Not Marked", value: String(teacherCounts.notMarked), tag: `${pctOf(teacherCounts.notMarked, teacherCounts.total)}%`, dot: "bg-slate-400" },
                ]}
                bar={[
                  { pct: pctOf(teacherCounts.present, teacherCounts.total), cls: "bg-[var(--fg-ink)]" },
                  { pct: pctOf(teacherCounts.absent, teacherCounts.total), cls: "bg-[var(--fg-ink)]" },
                ]}
              />

              <div>
                <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Faculty Attendance</h3>
                <p className="mt-0.5 text-[11.5px] text-slate-600">
                  {canMarkAllTeachers
                    ? `Mode: Click any tick box to mark ${mode} (unmarked stay as-is) · ${today}`
                    : `Mark your own attendance · ${today}`}
                </p>
              </div>

              {markControls(
                teacherCounts,
                canMarkAllTeachers ? markAllTeachersPresent : null,
                canMarkAllTeachers ? markAllTeachersAbsent : null,
                handleSaveTeacherAttendance,
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <SearchBox value={teacherSearch} onChange={setTeacherSearch} placeholder="Search teacher or Emp ID..." />
                  <select
                    value={deptFilter} aria-label="Filter by department"
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="h-8 rounded-lg border border-[var(--fg-line)] bg-white px-2.5 text-xs text-slate-600 outline-none"
                  >
                    <option value="">All Departments / Wings</option>
                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <ChipGroup options={["All", "Present", "Absent", "Not Marked"]} value={statusFilter} onChange={setStatusFilter} />
              </div>

              {teacherRows.length > 0 ? (
                <AttTable
                  columns={[
                    { label: "Photo", cls: "w-16" },
                    { label: "Emp ID" },
                    { label: "Teacher Name" },
                    { label: "Department / Wing" },
                    { label: "Status" },
                    { label: "Tick", cls: "w-14 text-center" },
                  ]}
                  rows={visibleTeachers.map((teacher) => {
                    const st = teacherStatusOf(teacher);
                    return {
                      key: teacher.id,
                      cells: [
                        <Initials key="p" name={teacher.name} />,
                        <span key="e" className="text-xs font-bold text-slate-600">{teacher.empId.length > 14 ? `#${teacher.empId.slice(0, 8)}` : teacher.empId}</span>,
                        <div key="n">
                          <div className="font-bold text-[var(--fg-ink)]">{teacher.name}</div>
                          <div className="text-[11px] text-slate-600">{teacher.designation}</div>
                        </div>,
                        <span key="d" className="text-slate-600">{teacher.department || "N/A"}</span>,
                        <StatusPill key="s" status={st} />,
                        <div key="t" className="flex justify-center">
                          <TickBox status={st} onClick={() => toggleTeacherStatus(teacher.empId)} />
                        </div>,
                      ],
                    };
                  })}
                  empty="No teachers match your filters."
                />
              ) : (
                <div className="py-16 text-center">
                  <Users size={40} weight="duotone" className="mx-auto mb-3 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-600">
                    {canMarkAllTeachers ? "No teachers found in the database." : "Your attendance record was not found."}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {canMarkAllTeachers ? "Add teacher accounts to see them here." : "Ask the admin to add your faculty profile."}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════
              CLASS-WISE SUMMARY TAB
              ═══════════════════════════════════════════════════════ */}
          {view === "class" && (
            <div className="space-y-4">
              <StatStrip
                cells={[
                  { label: "Total Present", value: String(data.summary.present), tag: `${pctOf(data.summary.present, marked)}%`, dot: "bg-[var(--fg-ink)]", warm: true },
                  { label: "Absent", value: String(data.summary.onLeave), tag: `${pctOf(data.summary.onLeave, marked)}%`, dot: "bg-[var(--fg-ink)]" },
                  { label: "Late Arrivals", value: String(data.summary.lateArrivals), tag: `${pctOf(data.summary.lateArrivals, marked)}%`, dot: "bg-slate-400" },
                ]}
                bar={[
                  { pct: pctOf(data.summary.present, marked), cls: "bg-[var(--fg-ink)]" },
                  { pct: pctOf(data.summary.onLeave, marked), cls: "bg-[var(--fg-ink)]" },
                ]}
              />

              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--fg-line)] pb-3">
                <div>
                  <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Class-wise Report</h3>
                  <p className="mt-0.5 text-[11.5px] text-slate-600">Click any class to mark or view student attendance</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SearchBox value={classSearch} onChange={setClassSearch} placeholder="Search class..." />
                  <select
                    value={pctFilter} aria-label="Filter by attendance"
                    onChange={(e) => setPctFilter(e.target.value)}
                    className="h-8 rounded-lg border border-[var(--fg-line)] bg-white px-2.5 text-xs text-slate-600 outline-none"
                  >
                    <option value="all">All Attendance %</option>
                    <option value="95">95% and above</option>
                    <option value="90">90% – 94%</option>
                    <option value="low">Below 90%</option>
                  </select>
                </div>
              </div>

              <AttTable
                columns={[
                  { label: "Class" },
                  { label: "Total Students" },
                  { label: "Present" },
                  { label: "Absent" },
                  { label: "Percentage" },
                ]}
                rows={classRows.map((entry) => ({
                  key: entry.class,
                  cells: [
                    <button
                      key="c"
                      onClick={() => { setSelectedClass(entry.class); setView("student"); }}
                      className="flex items-center gap-1 font-bold text-[var(--fg-ink)] hover:text-[var(--fg-ink)] transition-colors"
                    >
                      {entry.class} <CaretRight size={11} weight="bold" />
                    </button>,
                    <span key="t" className="text-slate-600">{entry.total}</span>,
                    <span key="p" className="text-slate-600">{entry.present}</span>,
                    <span key="a" className="text-slate-600">{entry.absent}</span>,
                    <span key="pc" className="rounded-full bg-[var(--fg-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-ink)]">
                      {entry.percentage}
                    </span>,
                  ],
                }))}
                empty="No classes match your filters."
              />
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════
              STUDENT ATTENDANCE TAB
              ═══════════════════════════════════════════════════════ */}
          {view === "student" && (
            !selectedClass ? (
              <div className="space-y-4">
                <StatStrip
                  cells={[
                    { label: "Total Students", value: totalStudents.toLocaleString(), tag: `${CLASSES.length} Classes`, dot: "bg-[var(--fg-ink)]" },
                    { label: "Present", value: String(data.summary.present), tag: `${pctOf(data.summary.present, marked)}%`, dot: "bg-[var(--fg-ink)]", warm: true },
                    { label: "Absent", value: String(data.summary.onLeave), tag: `${pctOf(data.summary.onLeave, marked)}%`, dot: "bg-[var(--fg-ink)]" },
                    { label: "Late Arrivals", value: String(data.summary.lateArrivals), tag: `${pctOf(data.summary.lateArrivals, marked)}%`, dot: "bg-slate-400" },
                  ]}
                  bar={[
                    { pct: pctOf(data.summary.present, marked), cls: "bg-[var(--fg-ink)]" },
                    { pct: pctOf(data.summary.onLeave, marked), cls: "bg-[var(--fg-ink)]" },
                  ]}
                />
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--fg-line)] pb-3">
                  <div>
                    <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Select Class &amp; Section</h3>
                    <p className="mt-0.5 text-[11.5px] text-slate-600">{CLASSES.length} active sections</p>
                  </div>
                  <SearchBox value={classSearch} onChange={setClassSearch} placeholder="Search class..." />
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                  {visibleClassCards.map((cls) => (
                    <button
                      key={cls}
                      onClick={() => setSelectedClass(cls)}
                      className="rounded-xl border border-[var(--fg-line)] bg-white p-3 text-left transition-colors hover:border-[var(--fg-ink)]"
                    >
                      <span className="block text-[14px] font-bold text-[var(--fg-ink)]">{cls}</span>
                      <span className="mt-0.5 block text-[11.5px] text-slate-600">
                        {data.studentsAttendance[cls]?.length || 0} students
                      </span>
                    </button>
                  ))}
                  {visibleClassCards.length === 0 && (
                    <p className="col-span-full py-8 text-center text-sm text-slate-500">No classes found.</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedClass(null)}
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <CaretLeft size={12} weight="bold" /> Back to Classes
                  </button>
                  <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Student Attendance</h3>
                </div>
                <p className="-mt-2 text-[11.5px] text-slate-600">Currently viewing records for Class {selectedClass}</p>

                {markControls(getStudentCount(), markAllStudentsPresent, markAllStudentsAbsent, handleSaveStudentAttendance)}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SearchBox value={studentSearch} onChange={setStudentSearch} placeholder="Search student or roll no..." />
                  <ChipGroup options={["All", "Present", "Absent"]} value={studentStatusFilter} onChange={setStudentStatusFilter} />
                </div>

                <AttTable
                  columns={[
                    { label: "Photo", cls: "w-16" },
                    { label: "Roll No" },
                    { label: "Student Name" },
                    { label: "Status" },
                    { label: "Tick", cls: "w-14 text-center" },
                  ]}
                  rows={visibleStudents.map((student) => {
                    const st = studentStatusOf(student);
                    return {
                      key: student.rollNo,
                      cells: [
                        student.photo ? (
                          <div key="p" className="h-8 w-8 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                            <img src={student.photo} alt={student.name} className="h-full w-full object-cover" />
                          </div>
                        ) : (
                          <Initials key="p" name={student.name} />
                        ),
                        <span key="r" className="text-xs font-bold text-slate-600">{student.rollNo}</span>,
                        <span key="n" className="font-bold text-[var(--fg-ink)]">{student.name}</span>,
                        <StatusPill key="s" status={st} />,
                        <div key="t" className="flex justify-center">
                          <TickBox status={st} onClick={() => toggleStudentStatus(student.rollNo)} />
                        </div>,
                      ],
                    };
                  })}
                  empty="No students match your filters."
                />
              </div>
            )
          )}
          {/* ═══════════════════════════════════════════════════════
              RULES & ALERTS TAB
              ═══════════════════════════════════════════════════════ */}
          {view === "rules" && (
            <div className="space-y-8">
              {/* ── Rules ─────────────────────────────────────────── */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-7">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-5 border-b border-slate-50">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 tracking-tight">Attendance Rules</h3>
                    <p className="text-xs text-slate-600 font-medium mt-1">
                      These drive the late mark, the low-attendance list and the absence alerts.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {rulesMsg && <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-xl">{rulesMsg}</span>}
                    {rulesError && <span className="text-xs font-bold text-rose-600 bg-rose-50 px-3 py-1.5 rounded-xl">{rulesError}</span>}
                    {canEditRules && (
                      <button
                        onClick={handleSaveRules}
                        disabled={savingRules || !rulesDraft}
                        className="flex items-center gap-2 px-5 py-2.5 bg-[#111318] text-white rounded-2xl font-bold text-sm shadow-lg hover:bg-[#e66a3e] transition-all disabled:opacity-60"
                      >
                        {savingRules ? <SpinnerGap size={16} className="animate-spin" /> : <FloppyDisk size={16} weight="bold" />}
                        {savingRules ? "Saving..." : "Save Rules"}
                      </button>
                    )}
                  </div>
                </div>

                {!canEditRules && (
                  <p className="mb-5 text-[11px] font-bold text-slate-500 bg-slate-50 px-4 py-2.5 rounded-xl">
                    Only an admin can change these.
                  </p>
                )}

                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {RULE_FIELDS.map((field) => (
                    <div key={field.key} className="space-y-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {field.label}
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          min={field.min}
                          max={field.max}
                          disabled={!canEditRules}
                          value={rulesDraft?.[field.key] ?? ""}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            setRulesDraft((prev) => ({ ...(prev ?? {}), [field.key]: next }));
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 pr-24 text-sm font-bold focus:outline-none focus:ring-4 focus:ring-[#111318]/10 disabled:cursor-not-allowed disabled:text-slate-600"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {field.suffix}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 font-medium leading-snug">{field.hint}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* ── Needs attention ───────────────────────────────── */}
              <div>
                <h3 className="text-lg font-bold text-slate-900 tracking-tight mb-1">Needs attention</h3>
                <p className="text-xs text-slate-600 font-medium mb-5">
                  Computed live from today&apos;s marks and the rules above.
                </p>

                <div className="grid gap-5 lg:grid-cols-2">
                  {/* Late arrivals */}
                  <AttentionCard
                    title="Late arrivals today"
                    icon={<Clock size={18} weight="bold" />}
                    tone="amber"
                    count={data.lateArrivals?.length ?? 0}
                    empty="Nobody arrived late today."
                  >
                    {data.lateArrivals?.map((l) => (
                      <AttentionRow key={`${l.rollNo}-${l.date}`} primary={l.name} secondary={`#${l.rollNo}`} trailing={l.status} />
                    ))}
                  </AttentionCard>

                  {/* Pending leaves */}
                  <AttentionCard
                    title="Pending leave requests"
                    icon={<CalendarBlank size={18} weight="bold" />}
                    tone="blue"
                    count={data.leaveRequests?.length ?? 0}
                    empty="No leave requests waiting."
                  >
                    {data.leaveRequests?.map((leave) => (
                      <AttentionRow
                        key={leave.id}
                        primary={leave.studentName}
                        secondary={`Class ${leave.class}-${leave.section} · ${formatDate(leave.startDate)}${leave.endDate && leave.endDate !== leave.startDate ? ` → ${formatDate(leave.endDate)}` : ""}`}
                        trailing={answeredLeaves[leave.id] ?? leave.status}
                        actions={canAnswerLeave && !answeredLeaves[leave.id] ? (
                          <span className="flex shrink-0 gap-1.5">
                            <button type="button" onClick={() => void answerLeave(leave.id, "approved")} className="h-7 rounded-lg bg-[var(--fg-ink)] px-3 text-[11.5px] font-semibold text-white hover:bg-slate-800">Approve</button>
                            <button type="button" onClick={() => void answerLeave(leave.id, "rejected")} className="h-7 rounded-lg border border-slate-200 bg-white px-3 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50">Reject</button>
                          </span>
                        ) : undefined}
                      />
                    ))}
                  </AttentionCard>

                  {/* Low attendance */}
                  <AttentionCard
                    title={`Below ${data.rules?.minAttendancePercent ?? 75}% attendance`}
                    icon={<TrendDown size={18} weight="bold" />}
                    tone="rose"
                    count={data.lowAttendance?.length ?? 0}
                    empty="Every pupil is above the threshold."
                  >
                    {data.lowAttendance?.map((s) => (
                      <AttentionRow
                        key={s.rollNo}
                        primary={s.name}
                        secondary={`#${s.rollNo} · longest absence run ${s.longestAbsenceStreak} day${s.longestAbsenceStreak === 1 ? "" : "s"}`}
                        trailing={`${s.percent}%`}
                      />
                    ))}
                  </AttentionCard>

                  {/* Absence alerts */}
                  <AttentionCard
                    title={`Absence alerts (${data.rules?.consecutiveAbsenceAlerts ?? 3}+ days)`}
                    icon={<BellRinging size={18} weight="bold" />}
                    tone="purple"
                    count={data.absenceAlerts?.length ?? 0}
                    empty="No pupil has hit the alert streak."
                  >
                    {data.absenceAlerts?.map((s) => (
                      <AttentionRow
                        key={s.rollNo}
                        primary={s.name}
                        secondary={`#${s.rollNo} · ${s.percent}% overall`}
                        trailing={`${s.longestAbsenceStreak} days`}
                      />
                    ))}
                  </AttentionCard>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </PageSection>
  );
}

/** A single line inside an AttentionCard. */
function AttentionRow({ primary, secondary, trailing, actions }: { primary: string; secondary: string; trailing?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-slate-50 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-900 truncate">{primary}</p>
        <p className="text-[11px] text-slate-600 font-medium truncate">{secondary}</p>
      </div>
      {actions ?? (trailing && (
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg">
          {trailing}
        </span>
      ))}
    </div>
  );
}

/** One "needs attention" card with an empty state. */
function AttentionCard({
  title,
  icon,
  tone,
  count,
  empty,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  tone: "amber" | "blue" | "rose" | "purple";
  count: number;
  empty: string;
  children: React.ReactNode;
}) {
  const tones = {
    amber: { chip: "bg-amber-50 text-amber-600", badge: "bg-amber-50 text-amber-600" },
    blue: { chip: "bg-blue-50 text-blue-600", badge: "bg-blue-50 text-blue-600" },
    rose: { chip: "bg-rose-50 text-rose-600", badge: "bg-rose-50 text-rose-600" },
    purple: { chip: "bg-purple-50 text-purple-600", badge: "bg-purple-50 text-purple-600" },
  } as const;

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 flex flex-col">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span className={`h-8 w-8 rounded-xl flex items-center justify-center ${tones[tone].chip}`}>
            {icon}
          </span>
          <h4 className="text-sm font-bold text-slate-900 tracking-tight">{title}</h4>
        </div>
        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${tones[tone].badge}`}>
          {count}
        </span>
      </div>

      <div className="flex-1">
        {count === 0 ? (
          <p className="text-xs text-slate-500 font-medium py-4">{empty}</p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

/* ── Figma attendance primitives ─────────────────────────────── */

function StatStrip({
  cells,
  bar,
}: {
  cells: { label: string; value: string; tag?: string; dot: string; warm?: boolean }[];
  bar: { pct: number; cls: string }[];
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--fg-line)]">
      <div className={`grid grid-cols-2 divide-x divide-[var(--fg-line)] ${cells.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
        {cells.map((c) => (
          <div key={c.label} className="px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">
                <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
                {c.label}
              </p>
              {c.tag ? (<span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  c.warm
                    ? "bg-[var(--fg-soft)] text-[var(--fg-ink)]"
                    : "border border-dashed border-slate-300 text-slate-600"
                }`}
              >
                {c.tag}
              </span>) : null}
            </div>
            <p className="mt-1 text-[26px] font-bold leading-none text-[var(--fg-ink)]">{c.value}</p>
          </div>
        ))}
      </div>
      <div className="flex h-[3px] w-full bg-slate-200">
        {bar.map((b, i) => (
          <div key={i} className={b.cls} style={{ width: `${b.pct}%` }} />
        ))}
      </div>
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-8 items-center gap-2 rounded-lg border border-[var(--fg-line)] bg-white px-2.5">
      <MagnifyingGlass size={13} className="text-slate-500" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-52 bg-transparent text-xs outline-none placeholder:text-slate-500"
      />
    </label>
  );
}

function ChipGroup({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={`h-7 rounded-full px-3 text-xs font-medium transition-colors ${
            value === o
              ? "bg-[var(--fg-ink)] text-white"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function Initials({ name }: { name: string }) {
  const initials = name
    .replace(/^(mrs|mr|ms|dr)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-[10.5px] font-bold text-slate-600">
      {initials || "?"}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const label = status === "P" ? "Present" : status === "A" ? "Absent" : status === "L" ? "Leave" : status;
  const cls =
    label === "Present"
      ? "bg-[var(--fg-soft)] text-[var(--fg-ink)]"
      : label === "Absent"
      ? "bg-[var(--fg-ink)] text-white"
      : "border border-dashed border-slate-300 text-slate-600";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

function TickBox({ status, onClick }: { status: string; onClick: () => void }) {
  const isPresent = status === "Present" || status === "P";
  const isAbsent = status === "Absent" || status === "A";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
        isPresent
          ? "border border-slate-200 bg-[var(--fg-soft)] text-[var(--fg-ink)]"
          : isAbsent
          ? "bg-[var(--fg-ink)] text-white"
          : "border border-dashed border-slate-300 text-transparent hover:border-slate-400"
      }`}
      title={isPresent ? "Present" : isAbsent ? "Absent" : "Not marked"}
    >
      {isAbsent ? <X size={12} weight="bold" /> : <Check size={12} weight="bold" />}
    </button>
  );
}

function AttTable({
  columns,
  rows,
  empty,
}: {
  columns: { label: string; cls?: string }[];
  rows: { key: string; cells: React.ReactNode[] }[];
  empty: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-[var(--fg-line)]">
            {columns.map((c) => (
              <th key={c.label} className={`px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600 ${c.cls ?? ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-[var(--fg-line)] last:border-0 hover:bg-slate-50/60 transition-colors">
              {r.cells.map((cell, i) => (
                <td key={i} className="px-3 py-2.5 align-middle">{cell}</td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="py-10 text-center text-sm text-slate-500">{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
