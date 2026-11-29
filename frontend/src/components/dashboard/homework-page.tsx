"use client";

import { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Plus,
  Trash,
  MagnifyingGlass,
  PencilSimple,
  PaperPlaneTilt,
  XCircle,
  UserCircle,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";
import { ResourceLoading, ResourceError } from "./resource-states";
import {
  SidePanel,
  PanelButton,
  PanelField,
  PanelGrid,
  PanelSection,
  panelInputCls,
  panelTextareaCls,
} from "../ui/side-panel";
import { ConfirmDialog } from "../ui/confirm-dialog";

const DAY_MS = 24 * 60 * 60 * 1000;
const DUE_SOON_DAYS = 3;

/** Roles that may push homework to students (matches the backend guard). */
const SENDER_ROLES = ["admin", "leader", "principal", "coordinator"];

type ClassOption = {
  id: string;
  name: string;
  code: string;
  sortOrder: number;
  sections: { id: string; name: string }[];
};

type SendStatus = "pending" | "sent" | "edited";

type HomeworkItem = {
  id: string;
  title: string;
  description: string;
  subject: string;
  dueDate: string;
  class: string;
  section: string;
  teacherId: string;
  teacherName: string;
  sentAt: string | null;
  sendStatus: SendStatus;
  createdAt: string;
};

type SendBody = { ids?: string[]; pending?: boolean };

type SendRequest = {
  title: string;
  body: SendBody;
  summary: React.ReactNode;
};

type SendResult = {
  sent: number;
  classes: { label: string; students: number; items: number }[];
  noStudents: string[];
  pushSkipped: boolean;
  recipients: number;
  devices: number;
  pushed: number;
};

const EMPTY_HOMEWORK = {
  title: "",
  description: "",
  subject: "",
  dueDate: "",
  class: "",
  section: "",
};

type StatusFilter = "all" | "today" | "unsent";

function formatDue(date: string) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return date;
  // Due dates are plain calendar dates, so format in UTC to avoid a one-day shift.
  return d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric", timeZone: "UTC" });
}

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

/** "Today, 4:10 PM" for same-day uploads, otherwise "12 Nov, 4:10 PM". */
function uploadedLabel(iso: string) {
  if (Number.isNaN(new Date(iso).getTime())) return "";
  if (isToday(iso)) return `Today, ${timeOf(iso)}`;
  return `${new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${timeOf(iso)}`;
}

function describeSendResult(r: SendResult): string[] {
  const lines = [
    `Sent ${r.sent} homework ${r.sent === 1 ? "item" : "items"} to ${r.recipients} ${
      r.recipients === 1 ? "student" : "students"
    } in ${r.classes.length} ${r.classes.length === 1 ? "class" : "classes"}.`,
  ];
  if (r.pushSkipped) {
    lines.push("Push is switched off or in quiet hours in Settings, so students will see it in the app only.");
  } else if (r.devices === 0) {
    lines.push("No student devices are registered for push yet, so it is saved as an in-app notification.");
  } else {
    lines.push(`Push delivered to ${r.pushed} of ${r.devices} devices.`);
  }
  if (r.noStudents.length > 0) {
    lines.push(`Not sent, no students found in: ${r.noStudents.map((c) => `Class ${c}`).join(", ")}.`);
  }
  return lines;
}

export function HomeworkPage() {
  const { session } = useAuth();
  const canSend = SENDER_ROLES.includes(session?.user?.role ?? "");

  const [homeworkList, setHomeworkList] = useState<HomeworkItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<HomeworkItem | null>(null);
  const [newHomework, setNewHomework] = useState(EMPTY_HOMEWORK);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HomeworkItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [classesError, setClassesError] = useState<string | null>(null);

  const [sendRequest, setSendRequest] = useState<SendRequest | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string[] | null>(null);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  /** Classes and their sections come from the academic structure, loaded once. */
  const loadClassOptions = async () => {
    if (classOptions.length > 0 || isLoadingClasses) return;
    setIsLoadingClasses(true);
    setClassesError(null);
    try {
      const overview = await apiRequest<{ classes: ClassOption[] }>("/academics/overview");
      setClassOptions([...(overview.classes ?? [])].sort((a, b) => a.sortOrder - b.sortOrder));
    } catch (err) {
      setClassesError(err instanceof Error ? err.message : "Could not load the class list.");
    } finally {
      setIsLoadingClasses(false);
    }
  };

  const fetchHomework = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      const data = await apiRequest<HomeworkItem[]>("/homework");
      setHomeworkList(data || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load homework.");
    } finally {
      if (!opts?.silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchHomework();
    void loadClassOptions();
    // Load once on mount; both helpers are stable enough for that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Class options for the form. A class or section that exists on saved
   * homework but not in the academic structure is added so editing it never
   * blanks the dropdown.
   */
  const panelClassOptions = useMemo(() => {
    const options = classOptions.map((c) => ({ ...c, sections: [...c.sections] }));
    const { class: cls, section } = newHomework;
    if (cls) {
      let match = options.find((c) => c.code === cls);
      if (!match && options.length > 0) {
        match = { id: `legacy-${cls}`, name: `Class ${cls}`, code: cls, sortOrder: 9999, sections: [] };
        options.push(match);
      }
      if (match && section && !match.sections.some((s) => s.name === section)) {
        match.sections.push({ id: `legacy-${cls}-${section}`, name: section });
      }
    }
    return options;
  }, [classOptions, newHomework]);

  const selectedClassOption = panelClassOptions.find((c) => c.code === newHomework.class) ?? null;
  // Free typing is only a fallback for when the class list could not be loaded.
  const useClassDropdowns = panelClassOptions.length > 0;

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setNewHomework(EMPTY_HOMEWORK);
    setIsModalOpen(true);
    void loadClassOptions();
  };

  const openEdit = (hw: HomeworkItem) => {
    setEditing(hw);
    setFormError(null);
    setNewHomework({
      title: hw.title,
      description: hw.description ?? "",
      subject: hw.subject,
      dueDate: hw.dueDate,
      class: hw.class,
      section: hw.section,
    });
    setIsModalOpen(true);
    void loadClassOptions();
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
  };

  const handleSave = async () => {
    const payload = {
      title: newHomework.title.trim(),
      description: newHomework.description.trim(),
      subject: newHomework.subject.trim(),
      dueDate: newHomework.dueDate,
      class: newHomework.class.trim(),
      // Parents look homework up by exact class/section, so store them normalised.
      section: newHomework.section.trim().toUpperCase(),
    };

    if (!payload.title || !payload.subject || !payload.dueDate || !payload.class || !payload.section) {
      setFormError("Please fill in title, class, section, subject and due date.");
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        await apiRequest(`/homework/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiRequest("/homework", { method: "POST", body: JSON.stringify(payload) });
      }
      setIsSubmitting(false);
      setIsModalOpen(false);
      await fetchHomework({ silent: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save homework.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/homework/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await fetchHomework({ silent: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete homework.");
    } finally {
      setIsDeleting(false);
    }
  };

  const askSend = (request: SendRequest) => {
    setSendError(null);
    setSendRequest(request);
  };

  const confirmSend = async () => {
    if (!sendRequest) return;
    setIsSending(true);
    setSendError(null);
    try {
      const result = await apiRequest<SendResult>("/homework/send", {
        method: "POST",
        body: JSON.stringify(sendRequest.body),
      });
      setSendRequest(null);
      setNotice(describeSendResult(result));
      await fetchHomework({ silent: true });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Could not send the homework.");
    } finally {
      setIsSending(false);
    }
  };

  const needsSending = (hw: HomeworkItem) => hw.sendStatus !== "sent";

  const sendItem = (hw: HomeworkItem) =>
    askSend({
      title: hw.sendStatus === "pending" ? "Send to students?" : "Send again?",
      body: { ids: [hw.id] },
      summary: (
        <>
          <span className="font-semibold text-[var(--fg-ink)]">{hw.subject}: {hw.title}</span> will be pushed to every
          student in Class {hw.class}-{hw.section}.
          {hw.sendStatus !== "pending" && " Students already received an earlier notification."}
        </>
      ),
    });

  const sendClass = (label: string, items: HomeworkItem[]) => {
    const ids = items.filter(needsSending).map((h) => h.id);
    if (ids.length === 0) return;
    askSend({
      title: `Send Class ${label} homework?`,
      body: { ids },
      summary: (
        <>
          {ids.length} homework {ids.length === 1 ? "item" : "items"} will be pushed to every student in Class {label} as
          one notification.
        </>
      ),
    });
  };

  const { dueSoon, upcoming, subjects, classes, unsentCount } = useMemo(() => {
    const now = Date.now();
    let soon = 0;
    homeworkList.forEach((hw) => {
      const due = new Date(hw.dueDate).getTime();
      if (!Number.isNaN(due) && due - now <= DUE_SOON_DAYS * DAY_MS) soon++;
    });
    return {
      dueSoon: soon,
      upcoming: homeworkList.length - soon,
      subjects: Array.from(new Set(homeworkList.map((h) => String(h.subject)).filter(Boolean))),
      // The office sees every class-section in the school; a teacher sees the classes in her list.
      classes: Array.from(new Set([
        ...(canSend ? classOptions.flatMap((c) => c.sections.map((s) => `${c.code}-${s.name}`)) : []),
        ...homeworkList.map((h) => `${h.class}-${h.section}`),
      ])),
      unsentCount: homeworkList.filter((h) => h.sendStatus === "pending").length,
    };
  }, [homeworkList, classOptions, canSend]);

  const total = homeworkList.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  const filtered = homeworkList.filter((hw) => {
    const q = search.trim().toLowerCase();
    if (q && !`${hw.title} ${hw.description ?? ""}`.toLowerCase().includes(q)) return false;
    if (classFilter && `${hw.class}-${hw.section}` !== classFilter) return false;
    if (subjectFilter && hw.subject !== subjectFilter) return false;
    if (statusFilter === "today" && !isToday(hw.createdAt)) return false;
    if (statusFilter === "unsent" && !needsSending(hw)) return false;
    return true;
  });

  /** Class -> subject -> homework, with classes in academic order. */
  const grouped = useMemo(() => {
    const order = new Map(classOptions.map((c, i) => [c.code, i]));
    const byClass = new Map<string, Map<string, HomeworkItem[]>>();
    for (const hw of filtered) {
      const key = `${hw.class}-${hw.section}`;
      const subjectsMap = byClass.get(key) ?? new Map<string, HomeworkItem[]>();
      subjectsMap.set(hw.subject, [...(subjectsMap.get(hw.subject) ?? []), hw]);
      byClass.set(key, subjectsMap);
    }
    return Array.from(byClass.entries())
      .map(([label, subjectsMap]) => {
        const items = Array.from(subjectsMap.values()).flat();
        return {
          label,
          items,
          subjects: Array.from(subjectsMap.entries()).sort(([a], [b]) => a.localeCompare(b)),
          rank: order.get(items[0].class) ?? 9999,
        };
      })
      .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, undefined, { numeric: true }));
  }, [filtered, classOptions]);

  const stats = [
    { label: "Assignments", value: total, dot: "bg-[var(--fg-ink)]" },
    { label: "Not Sent", value: unsentCount, tag: unsentCount > 0 ? "Needs sending" : undefined, dot: "bg-[var(--fg-orange)]", tagWarm: unsentCount > 0 },
    { label: "Due Soon", value: dueSoon, dot: "bg-[var(--fg-orange)]" },
    { label: "Subjects", value: subjects.length, dot: "bg-slate-400" },
  ];

  const actions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canSend && (
        <button
          onClick={() =>
            askSend({
              title: "Send all pending homework?",
              body: { pending: true },
              summary: (
                <>
                  {unsentCount} unsent homework {unsentCount === 1 ? "item" : "items"} will be pushed to the students of
                  each class. Every student gets one notification listing the subjects for their class.
                </>
              ),
            })
          }
          disabled={unsentCount === 0}
          title={unsentCount === 0 ? "Everything has been sent" : "Push all unsent homework to students"}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--fg-ink)] bg-white px-4 text-[13px] font-semibold text-[var(--fg-ink)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-white"
        >
          <PaperPlaneTilt size={14} weight="bold" />
          Send all{unsentCount > 0 ? ` (${unsentCount})` : ""}
        </button>
      )}
      <button
        onClick={openCreate}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
      >
        <Plus size={14} weight="bold" /> Create Homework
      </button>
    </div>
  );

  const statusBadge = (hw: HomeworkItem) => {
    if (hw.sendStatus === "sent" && hw.sentAt) {
      return (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
          Sent {isToday(hw.sentAt) ? timeOf(hw.sentAt) : new Date(hw.sentAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </span>
      );
    }
    if (hw.sendStatus === "edited") {
      return (
        <span className="rounded-full bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-orange-deep)]">
          Edited after sending
        </span>
      );
    }
    return (
      <span className="rounded-full bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-orange-deep)]">
        Not sent
      </span>
    );
  };

  return (
    <PageSection
      card
      eyebrow="Academics"
      title="Homework"
      description="Review what each teacher posted for every class, edit it, and push it to students."
      actions={actions}
    >
      <div className="flex flex-col gap-4">
        {notice && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2.5 text-[12.5px] text-slate-700"
          >
            <div className="space-y-0.5">
              {notice.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
              className="shrink-0 text-slate-400 transition-colors hover:text-slate-900"
            >
              <XCircle size={16} />
            </button>
          </div>
        )}

        {/* Stats strip */}
        <div className="overflow-hidden rounded-xl border border-[var(--fg-line)]">
          <div className="grid grid-cols-2 divide-x divide-[var(--fg-line)] lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                    {s.label}
                  </p>
                  {s.tag ? (<span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      s.tagWarm
                        ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
                        : "border border-dashed border-slate-300 text-slate-500"
                    }`}
                  >
                    {s.tag}
                  </span>) : null}
                </div>
                <p className="mt-1 text-[26px] font-bold leading-none text-[var(--fg-ink)]">{s.value}</p>
              </div>
            ))}
          </div>
          <div className="flex h-[3px] w-full bg-slate-200">
            <div className="bg-[var(--fg-orange)]" style={{ width: `${pct(dueSoon)}%` }} />
            <div className="bg-[var(--fg-ink)]" style={{ width: `${pct(upcoming)}%` }} />
          </div>
        </div>

        {/* Section heading */}
        <div className="flex items-end justify-between border-b border-[var(--fg-line)] pb-2.5">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Homework by Class</h3>
            <p className="text-[11.5px] text-slate-500">Each class lists its subjects, who posted them and when</p>
          </div>
          <span className="rounded-full bg-[var(--fg-orange-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--fg-orange-deep)]">
            {total} Posted
          </span>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-8 items-center gap-2 rounded-lg border border-[var(--fg-line)] px-2.5">
              <MagnifyingGlass size={13} className="text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search homework title or topic"
                className="w-52 bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
            </label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-8 rounded-lg border border-[var(--fg-line)] bg-white px-2.5 text-xs text-slate-600 outline-none"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c} value={c}>{`Class ${c}`}</option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              {([
                ["all", "All"],
                ["today", "Posted today"],
                ["unsent", "Not sent"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`h-7 rounded-full px-3 text-xs font-medium transition-colors ${
                    statusFilter === key
                      ? "border border-orange-200 bg-[var(--fg-orange-soft)] font-semibold text-[var(--fg-orange-deep)]"
                      : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {["", ...subjects].map((s) => (
              <button
                key={s || "all"}
                onClick={() => setSubjectFilter(s)}
                className={`h-7 rounded-full px-3 text-xs font-medium transition-colors ${
                  subjectFilter === s
                    ? "bg-[var(--fg-ink)] text-white"
                    : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {s || "All subjects"}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? <ResourceLoading label="homework" /> : null}
        {error ? <ResourceError label="homework" message={error} /> : null}

        {!isLoading && !error && (
          <div className="grid grid-cols-1 gap-4 pb-14 xl:grid-cols-2">
            {grouped.map((group) => {
              const pending = group.items.filter(needsSending);
              return (
                <motion.section
                  key={group.label}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="overflow-hidden rounded-xl border border-[var(--fg-line)] bg-white"
                >
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--fg-line)] bg-[#F6F7F9] px-4 py-3">
                    <div>
                      <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">Class {group.label}</h4>
                      <p className="text-[11.5px] text-slate-500">
                        {group.subjects.length} {group.subjects.length === 1 ? "subject" : "subjects"} ·{" "}
                        {group.items.length} {group.items.length === 1 ? "assignment" : "assignments"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                          pending.length > 0
                            ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
                            : "border border-dashed border-slate-300 text-slate-500"
                        }`}
                      >
                        {pending.length > 0 ? `${pending.length} not sent` : "All sent"}
                      </span>
                      {canSend && (
                        <button
                          onClick={() => sendClass(group.label, group.items)}
                          disabled={pending.length === 0}
                          className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                        >
                          <PaperPlaneTilt size={13} weight="bold" />
                          Send class
                        </button>
                      )}
                    </div>
                  </header>

                  <div className="divide-y divide-[var(--fg-line)]">
                    {group.subjects.map(([subject, items]) => (
                      <div key={subject} className="px-4 py-3">
                        <span className="rounded-full bg-[var(--fg-orange-soft)] px-3 py-1 text-xs font-semibold text-[var(--fg-orange-deep)]">
                          {subject}
                        </span>
                        <ul className="mt-2.5 space-y-2.5">
                          {items.map((hw) => (
                            <li
                              key={hw.id}
                              className="rounded-lg border border-[var(--fg-line)] p-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <h5 className="text-[14px] font-bold leading-snug text-[var(--fg-ink)]">{hw.title}</h5>
                                  {hw.description ? (
                                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-slate-500">
                                      {hw.description}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="flex shrink-0 items-center">
                                  {canSend && (
                                    <button
                                      onClick={() => sendItem(hw)}
                                      title={hw.sendStatus === "pending" ? "Send to students" : "Send again"}
                                      aria-label={`Send ${hw.title} to students`}
                                      className="p-1.5 text-slate-500 transition-colors hover:text-[var(--fg-ink)]"
                                    >
                                      <PaperPlaneTilt size={15} />
                                    </button>
                                  )}
                                  <button
                                    onClick={() => openEdit(hw)}
                                    title="Edit homework"
                                    aria-label={`Edit ${hw.title}`}
                                    className="p-1.5 text-slate-500 transition-colors hover:text-[var(--fg-ink)]"
                                  >
                                    <PencilSimple size={15} />
                                  </button>
                                  <button
                                    onClick={() => { setDeleteError(null); setDeleteTarget(hw); }}
                                    title="Delete homework"
                                    aria-label={`Delete ${hw.title}`}
                                    className="p-1.5 text-slate-500 transition-colors hover:text-rose-500"
                                  >
                                    <Trash size={15} />
                                  </button>
                                </div>
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-slate-500">
                                <span className="flex items-center gap-1">
                                  <UserCircle size={14} weight="duotone" className="text-slate-400" />
                                  {hw.teacherName}
                                </span>
                                <span>Posted {uploadedLabel(hw.createdAt)}</span>
                                <span className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 font-medium text-slate-600">
                                  Due {formatDue(hw.dueDate)}
                                </span>
                                {statusBadge(hw)}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </motion.section>
              );
            })}

            {grouped.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-12 text-center">
                <p className="text-sm font-semibold text-slate-600">
                  {homeworkList.length === 0 ? "No homework assignments found." : "No homework matches your filters."}
                </p>
                {homeworkList.length === 0 && (
                  <p className="mt-1 text-xs text-slate-400">Click &quot;Create Homework&quot; to add one.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / edit panel */}
      <SidePanel
        open={isModalOpen}
        onClose={closeModal}
        busy={isSubmitting}
        size="md"
        title={editing ? "Edit Homework" : "Create Homework"}
        subtitle={
          editing
            ? `Posted by ${editing.teacherName}${editing.sendStatus === "pending" ? "" : ". Students were already notified, use Send again to tell them about changes"}`
            : "Post an assignment for a class and section"
        }
        error={formError}
        footer={
          <>
            <PanelButton onClick={closeModal} disabled={isSubmitting}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={handleSave} loading={isSubmitting} loadingLabel="Saving...">
              {editing ? "Save changes" : "Post Homework"}
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
        >
          <PanelSection title="Assignment" required>
            <PanelField label="Title" required>
              <input
                type="text"
                placeholder="e.g. Algebra Exercise 5"
                value={newHomework.title}
                onChange={(e) => setNewHomework({ ...newHomework, title: e.target.value })}
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Description">
              <textarea
                placeholder="Provide details about the assignment..."
                rows={4}
                value={newHomework.description}
                onChange={(e) => setNewHomework({ ...newHomework, description: e.target.value })}
                className={panelTextareaCls}
              />
            </PanelField>
          </PanelSection>

          <PanelSection title="Class &amp; schedule" required>
            {classesError ? (
              <p className="text-[11.5px] text-slate-500">
                {classesError} You can type the class and section instead.
              </p>
            ) : null}
            <PanelGrid>
              <PanelField label="Class" required>
                {useClassDropdowns ? (
                  <select
                    value={newHomework.class}
                    onChange={(e) => setNewHomework({ ...newHomework, class: e.target.value, section: "" })}
                    className={panelInputCls}
                  >
                    <option value="">Select class</option>
                    {panelClassOptions.map((c) => (
                      <option key={c.id} value={c.code}>{c.name}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder={isLoadingClasses ? "Loading classes..." : "e.g. 10"}
                    value={newHomework.class}
                    onChange={(e) => setNewHomework({ ...newHomework, class: e.target.value })}
                    className={panelInputCls}
                  />
                )}
              </PanelField>
              <PanelField label="Section" required>
                {useClassDropdowns ? (
                  <select
                    value={newHomework.section}
                    onChange={(e) => setNewHomework({ ...newHomework, section: e.target.value })}
                    disabled={!selectedClassOption}
                    className={panelInputCls}
                  >
                    <option value="">{selectedClassOption ? "Select section" : "Choose a class first"}</option>
                    {(selectedClassOption?.sections ?? []).map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="e.g. A"
                    value={newHomework.section}
                    onChange={(e) => setNewHomework({ ...newHomework, section: e.target.value })}
                    className={`${panelInputCls} uppercase placeholder:normal-case`}
                  />
                )}
              </PanelField>
              <PanelField label="Subject" required>
                <input
                  type="text"
                  placeholder="e.g. Mathematics"
                  value={newHomework.subject}
                  onChange={(e) => setNewHomework({ ...newHomework, subject: e.target.value })}
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="Due Date" required>
                <input
                  type="date"
                  value={newHomework.dueDate}
                  onChange={(e) => setNewHomework({ ...newHomework, dueDate: e.target.value })}
                  className={panelInputCls}
                />
              </PanelField>
            </PanelGrid>
          </PanelSection>
          {/* Lets Enter submit the form from any single-line input. */}
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete homework?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isDeleting}
        destructive
        error={deleteError}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.title}</span> will be removed for everyone in Class {deleteTarget?.class}-{deleteTarget?.section}.
      </ConfirmDialog>

      <ConfirmDialog
        open={sendRequest !== null}
        title={sendRequest?.title ?? "Send to students?"}
        confirmLabel="Send now"
        loadingLabel="Sending..."
        loading={isSending}
        error={sendError}
        onConfirm={confirmSend}
        onClose={() => setSendRequest(null)}
      >
        {sendRequest?.summary}
      </ConfirmDialog>
    </PageSection>
  );
}
