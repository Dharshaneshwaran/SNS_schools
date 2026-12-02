"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Stack,
  Books,
  BookOpen,
  Percent,
  CalendarBlank,
  Translate,
  Plus,
  Trash,
  X,
  Check,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { ResourceLoading, ResourceError } from "./resource-states";
import {
  SidePanel,
  PanelButton,
  PanelField,
  PanelGrid,
  PanelSection,
  panelInputCls,
} from "../ui/side-panel";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { getUsersDirectory } from "../../services/users-service";

type Wing = {
  id: string;
  name: string;
  gradeRange: string;
  coordinatorName: string;
  coordinatorId?: string | null;
  sortOrder: number;
  _count?: { classes: number };
};

type Section = { id: string; name: string; classTeacherId?: string | null; classTeacher?: { id: string; name: string } | null };

type ClassSubject = {
  id: string;
  optional: boolean;
  subject: { id: string; name: string; type: string };
};

type SchoolClass = {
  id: string;
  name: string;
  code: string;
  sortOrder: number;
  wingId: string | null;
  sections: Section[];
  subjects: ClassSubject[];
};

type Subject = { id: string; name: string; type: string };

type GradeBand = {
  id?: string;
  minMark: number;
  maxMark: number;
  grade: string;
  remark?: string;
};

type GradingScale = {
  id: string;
  name: string;
  isDefault: boolean;
  passMark: number;
  bands: GradeBand[];
};

type ExamType = {
  id: string;
  name: string;
  appliesTo: string;
  isTerm: boolean;
  sortOrder: number;
};

type Medium = {
  mediumOfInstruction: string;
  secondLanguage: string;
  board: string;
};

type Overview = {
  wings: Wing[];
  classes: SchoolClass[];
  subjects: Subject[];
  gradingScales: GradingScale[];
  examTypes: ExamType[];
  medium: Medium;
};

type TabKey = "wings" | "classes" | "subjects" | "grading" | "exams" | "medium";

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: "wings", label: "Wings", icon: <Stack size={14} weight="duotone" /> },
  { key: "classes", label: "Classes", icon: <Books size={14} weight="duotone" /> },
  { key: "subjects", label: "Subjects", icon: <BookOpen size={14} weight="duotone" /> },
  { key: "grading", label: "Grading", icon: <Percent size={14} weight="duotone" /> },
  { key: "exams", label: "Exams", icon: <CalendarBlank size={14} weight="duotone" /> },
  { key: "medium", label: "Medium", icon: <Translate size={14} weight="duotone" /> },
];

const SUBJECT_TYPES = ["scholastic", "co-scholastic", "assessment"];

export function AcademicsPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("wings");
  const [isSaving, setIsSaving] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  /**
   * `silent` refreshes the data without swapping the page for the loading
   * state. Mutations use it so open panels and per-tab selections survive.
   */
  const fetchAll = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      const result = await apiRequest<Overview>("/academics/overview");
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load academic structure.");
    } finally {
      if (!opts?.silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  /**
   * Run a mutation and refresh. Resolves to an error message, or null on
   * success. Forms and dialogs show that message themselves.
   */
  const submit: Submit = async (action, failure) => {
    setIsSaving(true);
    try {
      await action();
      await fetchAll({ silent: true });
      return null;
    } catch (err) {
      return `${failure}: ${err instanceof Error ? err.message : "Unknown error"}`;
    } finally {
      setIsSaving(false);
    }
  };

  /** Like submit, but reports a failure in the page banner. Resolves to success. */
  const run: Run = async (action, failure) => {
    setBanner(null);
    const message = await submit(action, failure);
    if (message) setBanner(message);
    return message === null;
  };

  return (
    <PageSection card
      eyebrow="Academics"
      title="Academic Structure"
      description="Wings, classes, subjects, grading scale and exam types."
      tabs={TABS.map((t) => (
        <button
          key={t.key}
          onClick={() => { setTab(t.key); setBanner(null); }}
          className={`flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] transition-colors ${
            tab === t.key
              ? "border border-slate-200 bg-[var(--fg-soft)] font-semibold text-[var(--fg-ink)]"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    >
      <div className="flex flex-col gap-4">
        <p className="text-[12.5px] text-slate-600">
          {data
            ? `${data.wings.length} wings · ${data.classes.length} classes · ${data.subjects.length} subjects`
            : "Loading structure"}
        </p>

        {banner ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-600"
          >
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss"
              className="shrink-0 text-rose-400 transition-colors hover:text-rose-700"
            >
              <X size={14} />
            </button>
          </div>
        ) : null}

        {isLoading ? <ResourceLoading label="academic structure" /> : null}
        {error ? <ResourceError label="academic structure" message={error} /> : null}

        {!isLoading && !error && data && (
          <>
            {tab === "wings" && <WingsTab data={data} run={run} submit={submit} isSaving={isSaving} />}
            {tab === "classes" && <ClassesTab data={data} run={run} submit={submit} isSaving={isSaving} />}
            {tab === "subjects" && <SubjectsTab data={data} run={run} submit={submit} isSaving={isSaving} />}
            {tab === "grading" && <GradingTab data={data} run={run} submit={submit} isSaving={isSaving} />}
            {tab === "exams" && <ExamsTab data={data} run={run} submit={submit} isSaving={isSaving} />}
            {tab === "medium" && <MediumTab data={data} run={run} submit={submit} isSaving={isSaving} />}
          </>
        )}
      </div>
    </PageSection>
  );
}

type Submit = (action: () => Promise<unknown>, failure: string) => Promise<string | null>;
type Run = (action: () => Promise<unknown>, failure: string) => Promise<boolean>;

type TabProps = {
  data: Overview;
  /** Failure goes to the page banner. Resolves to true on success. */
  run: Run;
  /** Failure message is returned for the caller to show. Resolves to null on success. */
  submit: Submit;
  isSaving: boolean;
};

// ---------------------------------------------------------------- Wings ---

function WingsTab({ data, submit, run, isSaving }: TabProps) {
  // A wing's coordinator is one of the staff logins. She then sees every class of the wing.
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    getUsersDirectory()
      .then((users) =>
        setStaff(
          users
            .filter((u) => (u.role === "teacher" || u.role === "coordinator") && u.status === "active")
            .map((u) => ({ id: u.id as string, name: u.name as string }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      )
      .catch(() => setStaff([]));
  }, []);
  const linkCoordinator = (wingId: string, coordinatorId: string) =>
    run(
      () => apiRequest(`/academics/wings/${wingId}`, { method: "PATCH", body: JSON.stringify({ coordinatorId: coordinatorId || null }) }),
      "Failed to set the coordinator",
    );
  const emptyForm = { name: "", gradeRange: "", coordinatorName: "" };
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Wing | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openForm = () => {
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  };

  const create = async () => {
    const payload = {
      name: form.name.trim(),
      gradeRange: form.gradeRange.trim(),
      coordinatorName: form.coordinatorName.trim(),
    };
    if (!payload.name) {
      setFormError("Wing name is required.");
      return;
    }
    setFormError(null);
    const message = await submit(
      () =>
        apiRequest("/academics/wings", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      "Failed to create wing",
    );
    if (message) {
      setFormError(message);
      return;
    }
    setShowForm(false);
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const message = await submit(
      () => apiRequest(`/academics/wings/${deleteTarget.id}`, { method: "DELETE" }),
      "Failed to delete wing",
    );
    if (message) {
      setDeleteError(message);
      return;
    }
    setDeleteTarget(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <button
          onClick={openForm}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          <Plus size={16} weight="bold" />
          Add Wing
        </button>
      </div>

      <SidePanel
        open={showForm}
        onClose={() => setShowForm(false)}
        busy={isSaving}
        size="md"
        title="Add Wing"
        subtitle="A wing groups classes, for example Middle School"
        error={formError}
        footer={
          <>
            <PanelButton onClick={() => setShowForm(false)} disabled={isSaving}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={create} loading={isSaving} loadingLabel="Saving...">
              Save Wing
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <PanelSection title="Wing details" required>
            <PanelField label="Wing name" required>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Middle School"
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Grade range">
              <input
                type="text"
                value={form.gradeRange}
                onChange={(e) => setForm({ ...form, gradeRange: e.target.value })}
                placeholder="e.g. Grade 6 - 8"
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Coordinator">
              <input
                type="text"
                value={form.coordinatorName}
                onChange={(e) => setForm({ ...form, coordinatorName: e.target.value })}
                placeholder="e.g. Mrs. Gangadevi"
                className={panelInputCls}
              />
            </PanelField>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete wing?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={confirmRemove}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.name}</span> will be deleted. Its classes are kept but become unassigned.
      </ConfirmDialog>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.wings.map((wing) => (
          <motion.div
            key={wing.id}
            layout
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-xl p-4 border border-[var(--fg-line)]"
          >
            <div className="flex justify-between items-start mb-3">
              <span className="rounded-full bg-[var(--fg-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-ink)]">
                Wing {wing.sortOrder}
              </span>
              <button
                onClick={() => { setDeleteError(null); setDeleteTarget(wing); }}
                aria-label={`Delete ${wing.name}`}
                className="p-1.5 text-slate-600 hover:text-rose-500 transition-colors"
              >
                <Trash size={16} weight="bold" />
              </button>
            </div>
            <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">{wing.name}</h3>
            <p className="text-[12.5px] text-slate-600 mt-1">{wing.gradeRange || "No grade range set"}</p>
            <div className="mt-3 pt-2.5 border-t border-[var(--fg-line)] flex items-center justify-between text-[12.5px] text-slate-600">
              <label className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 text-slate-600">Coordinator</span>
                    <select
                      aria-label={`Coordinator login for ${wing.name}`}
                      value={wing.coordinatorId ?? ""}
                      disabled={isSaving}
                      onChange={(e) => void linkCoordinator(wing.id, e.target.value)}
                      className="h-7 min-w-0 max-w-[170px] rounded-md border border-[var(--fg-line)] bg-white px-1.5 text-xs text-[var(--fg-ink)] outline-none focus:border-[var(--fg-ink)]"
                    >
                      <option value="">{wing.coordinatorName ? `${wing.coordinatorName} (no login linked)` : "No coordinator"}</option>
                      {wing.coordinatorId && !staff.some((s) => s.id === wing.coordinatorId) ? <option value={wing.coordinatorId}>{wing.coordinatorName || "Current coordinator"}</option> : null}
                      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
              <span>{wing._count?.classes ?? 0} classes</span>
            </div>
          </motion.div>
        ))}
        {data.wings.length === 0 && (
          <p className="col-span-full rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center text-[13px] text-slate-600">
            No wings yet. Use &quot;Add Wing&quot; to create one.
          </p>
        )}
      </div>
    </div>
  );
}


// -------------------------------------------------------------- Classes ---

function ClassesTab({ data, run, submit, isSaving }: TabProps) {
  const emptyForm = { name: "", code: "", wingId: "", sections: "A" };
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [sectionTarget, setSectionTarget] = useState<{ cls: SchoolClass; section: Section } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);

  // A teacher can be class teacher of one section only, so those already placed are shown as taken.
  const takenBy = new Map<string, { sectionId: string; label: string }>();
  for (const c of data.classes) {
    for (const s of c.sections) {
      if (s.classTeacherId) takenBy.set(s.classTeacherId, { sectionId: s.id, label: `${c.name} ${s.name}` });
    }
  }

  // Class teachers are picked from the active teaching staff.
  useEffect(() => {
    getUsersDirectory()
      .then((users) =>
        setTeachers(
          users
            .filter((u) => (u.role === "teacher" || u.role === "coordinator") && u.status === "active")
            .map((u) => ({ id: u.id as string, name: u.name as string }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      )
      .catch(() => setTeachers([]));
  }, []);

  const setClassTeacher = (cls: SchoolClass, section: Section, teacherId: string) =>
    run(
      () =>
        apiRequest(`/academics/classes/${cls.id}/sections/${section.id}`, {
          method: "PATCH",
          body: JSON.stringify({ classTeacherId: teacherId || null }),
        }),
      "Failed to set the class teacher",
    );

  const openForm = () => {
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  };

  const create = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      setFormError("Class name and short code are required.");
      return;
    }
    const sections = form.sections.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    setFormError(null);
    const message = await submit(
      () =>
        apiRequest("/academics/classes", {
          method: "POST",
          body: JSON.stringify({
            name: form.name.trim(),
            code: form.code.trim(),
            wingId: form.wingId || null,
            sections: sections.length ? sections : ["A"],
          }),
        }),
      "Failed to create class",
    );
    if (message) {
      setFormError(message);
      return;
    }
    setShowForm(false);
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const message = await submit(
      () => apiRequest(`/academics/classes/${deleteTarget.id}`, { method: "DELETE" }),
      "Failed to delete class",
    );
    if (message) {
      setDeleteError(message);
      return;
    }
    setDeleteTarget(null);
  };

  const addSection = async (cls: SchoolClass) => {
    const name = (sectionDrafts[cls.id] ?? "").trim().toUpperCase();
    if (!name) return;
    const ok = await run(
      () =>
        apiRequest(`/academics/classes/${cls.id}/sections`, {
          method: "POST",
          body: JSON.stringify({ name }),
        }),
      "Failed to add section",
    );
    if (ok) setSectionDrafts((d) => ({ ...d, [cls.id]: "" }));
  };

  const confirmRemoveSection = async () => {
    if (!sectionTarget) return;
    const { cls, section } = sectionTarget;
    setDeleteError(null);
    const message = await submit(
      () => apiRequest(`/academics/classes/${cls.id}/sections/${section.id}`, { method: "DELETE" }),
      "Failed to remove section",
    );
    if (message) {
      setDeleteError(message);
      return;
    }
    setSectionTarget(null);
  };

  const wingName = (id: string | null) =>
    data.wings.find((w) => w.id === id)?.name ?? "Unassigned";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <button
          onClick={openForm}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          <Plus size={16} weight="bold" />
          Add Class
        </button>
      </div>

      <SidePanel
        open={showForm}
        onClose={() => setShowForm(false)}
        busy={isSaving}
        size="md"
        title="Add Class"
        subtitle="Create a class and its sections"
        error={formError}
        footer={
          <>
            <PanelButton onClick={() => setShowForm(false)} disabled={isSaving}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={create} loading={isSaving} loadingLabel="Saving...">
              Save Class
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <PanelSection title="Class details" required>
            <PanelGrid>
              <PanelField label="Class name" required>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Grade VI"
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="Short code" required>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="e.g. 6"
                  className={panelInputCls}
                />
              </PanelField>
            </PanelGrid>
            <PanelField label="Wing">
              <select
                value={form.wingId}
                onChange={(e) => setForm({ ...form, wingId: e.target.value })}
                className={panelInputCls}
              >
                <option value="">Unassigned</option>
                {data.wings.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </PanelField>
          </PanelSection>

          <PanelSection title="Sections">
            <PanelField label="Sections" hint="(comma separated)">
              <input
                type="text"
                value={form.sections}
                onChange={(e) => setForm({ ...form, sections: e.target.value })}
                placeholder="A, B, C"
                className={panelInputCls}
              />
            </PanelField>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete class?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={confirmRemove}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.name}</span> and its {deleteTarget?.sections.length ?? 0} section(s) will be deleted.
      </ConfirmDialog>

      <ConfirmDialog
        open={sectionTarget !== null}
        title="Remove section?"
        confirmLabel="Remove"
        loadingLabel="Removing..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={confirmRemoveSection}
        onClose={() => setSectionTarget(null)}
      >
        Section <span className="font-semibold text-[var(--fg-ink)]">{sectionTarget?.section.name}</span> will be removed from {sectionTarget?.cls.name}.
      </ConfirmDialog>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.classes.map((cls) => (
          <motion.div
            key={cls.id}
            layout
            className="bg-white rounded-xl p-4 border border-[var(--fg-line)]"
          >
            <div className="flex justify-between items-start mb-3">
              <span className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {cls.code}
              </span>
              <button
                onClick={() => { setDeleteError(null); setDeleteTarget(cls); }}
                aria-label={`Delete ${cls.name}`}
                className="p-1.5 text-slate-600 hover:text-rose-500 transition-colors"
              >
                <Trash size={16} weight="bold" />
              </button>
            </div>

            <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">{cls.name}</h3>
            <p className="text-[11.5px] text-slate-600 mt-0.5">{wingName(cls.wingId)}</p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {cls.sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => { setDeleteError(null); setSectionTarget({ cls, section: s }); }}
                  title={`Remove section ${s.name}`}
                  className="group flex h-7 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-medium text-slate-600 hover:border-rose-300 hover:text-rose-600 transition-colors"
                >
                  {s.name}
                  <X size={11} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              ))}
            </div>

            {cls.sections.length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-lg bg-[#F6F7F9] p-2.5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">Class teacher</p>
                {cls.sections.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="w-6 shrink-0 font-semibold text-[var(--fg-ink)]">{s.name}</span>
                    <select
                      value={s.classTeacherId ?? ""}
                      disabled={isSaving}
                      onChange={(e) => void setClassTeacher(cls, s, e.target.value)}
                      aria-label={`Class teacher of ${cls.name} ${s.name}`}
                      className="h-7 min-w-0 flex-1 rounded-md border border-[var(--fg-line)] bg-white px-2 text-xs text-[var(--fg-ink)] outline-none focus:border-[var(--fg-ink)] disabled:opacity-60"
                    >
                      <option value="">Not assigned</option>
                      {s.classTeacherId && !teachers.some((t) => t.id === s.classTeacherId) ? (
                        <option value={s.classTeacherId}>{s.classTeacher?.name ?? "Current teacher"}</option>
                      ) : null}
                      {teachers.map((t) => {
                    const taken = takenBy.get(t.id);
                    const elsewhere = Boolean(taken && taken.sectionId !== s.id);
                    return (
                      <option key={t.id} value={t.id} disabled={elsewhere}>
                        {t.name}{elsewhere && taken ? ` (class teacher of ${taken.label})` : ""}
                      </option>
                    );
                  })}
                    </select>
                  </label>
                ))}
              </div>
            )}

            <div className="mt-3 flex gap-2">
              <input
                value={sectionDrafts[cls.id] ?? ""}
                onChange={(e) => setSectionDrafts((d) => ({ ...d, [cls.id]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && addSection(cls)}
                placeholder="Add section"
                maxLength={4}
                className="flex-1 min-w-0 h-8 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-xs uppercase text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
              />
              <button
                onClick={() => addSection(cls)}
                disabled={isSaving}
                aria-label={`Add section to ${cls.name}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--fg-ink)] text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <Plus size={14} weight="bold" />
              </button>
            </div>

            <div className="mt-3 pt-2.5 border-t border-[var(--fg-line)] text-[12.5px] text-slate-600">
              {cls.subjects.length} subjects
            </div>
          </motion.div>
        ))}
        {data.classes.length === 0 && (
          <p className="col-span-full rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center text-[13px] text-slate-600">
            No classes yet. Use &quot;Add Class&quot; to create one.
          </p>
        )}
      </div>
    </div>
  );
}


// ------------------------------------------------------------- Subjects ---

function SubjectsTab({ data, run, submit, isSaving }: TabProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState("scholastic");
  const [selectedClass, setSelectedClass] = useState<string>("");
  const [addError, setAddError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const cls = data.classes.find((c) => c.id === selectedClass) ?? null;
  const assigned = new Set(cls?.subjects.map((s) => s.subject.id) ?? []);

  const create = async () => {
    if (!name.trim()) {
      setAddError("Subject name is required.");
      return;
    }
    setAddError(null);
    const message = await submit(
      () =>
        apiRequest("/academics/subjects", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), type }),
        }),
      "Failed to create subject",
    );
    if (message) {
      setAddError(message);
      return;
    }
    setName("");
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const message = await submit(
      () => apiRequest(`/academics/subjects/${deleteTarget.id}`, { method: "DELETE" }),
      "Failed to delete subject",
    );
    if (message) {
      setDeleteError(message);
      return;
    }
    setDeleteTarget(null);
  };

  const toggle = async (subjectId: string) => {
    if (!cls) return;
    const next = assigned.has(subjectId)
      ? [...assigned].filter((id) => id !== subjectId)
      : [...assigned, subjectId];
    await run(
      () =>
        apiRequest(`/academics/classes/${cls.id}/subjects`, {
          method: "POST",
          body: JSON.stringify({ subjectIds: next }),
        }),
      "Failed to update class subjects",
    );
  };

  const grouped = SUBJECT_TYPES.map((t) => ({
    type: t,
    items: data.subjects.filter((s) => s.type === t),
  })).filter((g) => g.items.length);

  return (
    <div className="flex flex-col gap-4">
      {/* Add subject */}
      <div className="bg-white rounded-xl border border-[var(--fg-line)] p-4 flex flex-col md:flex-row gap-3 md:items-end">
        <div className="flex-1 space-y-2">
          <label className="block text-xs font-medium text-slate-600">New subject</label>
          <input aria-label="New subject"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
            placeholder="e.g. French"
            className="w-full h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">Type</label>
          <select aria-label="Type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
          >
            {SUBJECT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <button
          onClick={create}
          disabled={isSaving}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <Plus size={16} weight="bold" /> Add
        </button>
      </div>
      {addError ? (
        <p role="alert" className="-mt-2 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
          {addError}
        </p>
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete subject?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={confirmRemove}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.name}</span> will be removed from every class that offers it.
      </ConfirmDialog>

      {/* Assign to class */}
      <div className="bg-white rounded-xl border border-[var(--fg-line)] p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">Subjects per class</h4>
            <p className="text-xs text-slate-600">Pick a class, then toggle which subjects it offers.</p>
          </div>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
          >
            <option value="">Select a class...</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {cls ? (
          <div className="flex flex-wrap gap-2">
            {data.subjects.map((subject) => {
              const on = assigned.has(subject.id);
              return (
                <button
                  key={subject.id}
                  onClick={() => toggle(subject.id)}
                  disabled={isSaving}
                  className={`flex h-7 items-center gap-1.5 px-3 rounded-full text-xs font-medium transition-colors disabled:opacity-50 ${
                    on
                      ? "bg-[var(--fg-ink)] text-white"
                      : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {on ? <Check size={13} weight="bold" /> : <Plus size={13} />}
                  {subject.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[12.5px] text-slate-600">Select a class to edit its subjects.</p>
        )}
      </div>

      {/* Catalogue */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {grouped.map((group) => (
          <div key={group.type} className="bg-white rounded-xl border border-[var(--fg-line)] p-4">
            <div className="flex items-center justify-between mb-4">
              <span className="rounded-full bg-[var(--fg-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-ink)]">
                {group.type}
              </span>
              <span className="text-xs font-semibold text-slate-600">{group.items.length}</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {group.items.map((subject) => (
                <div
                  key={subject.id}
                  className="group flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <span className="text-[13px] text-slate-700">{subject.name}</span>
                  <button
                    onClick={() => { setDeleteError(null); setDeleteTarget(subject); }}
                    aria-label={`Delete ${subject.name}`}
                    className="p-1 text-slate-500 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <Trash size={14} weight="bold" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- Grading ---

function GradingTab({ data, run, isSaving }: TabProps) {
  const scale = data.gradingScales[0] ?? null;
  const [marks, setMarks] = useState("");
  const [result, setResult] = useState<{ grade: string; passed: boolean; passMark: number } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [passMarkError, setPassMarkError] = useState<string | null>(null);

  const bands = [...(scale?.bands ?? [])].sort((a, b) => b.minMark - a.minMark);

  const lookUp = () => {
    const value = Number(marks);
    if (marks === "" || Number.isNaN(value) || value < 0 || value > 100) {
      setResult(null);
      setLookupError("Enter a percentage between 0 and 100.");
      return;
    }
    setLookupError(null);
    if (!scale) return;
    const band = bands.find((b) => value >= b.minMark && value <= b.maxMark);
    setResult({
      grade: band?.grade ?? "-",
      passed: value >= scale.passMark,
      passMark: scale.passMark,
    });
  };

  const updatePassMark = async (value: number) => {
    if (!scale) return;
    if (Number.isNaN(value) || value < 0 || value > 100) {
      setPassMarkError("Pass mark must be between 0 and 100.");
      return;
    }
    setPassMarkError(null);
    await run(
      () =>
        apiRequest(`/academics/grading/${scale.id}`, {
          method: "PATCH",
          body: JSON.stringify({ passMark: value }),
        }),
      "Failed to update pass mark",
    );
  };

  if (!scale) return <ResourceError label="grading scale" message="No scale configured." />;

  return (
    <div className="flex flex-col gap-4">
      {/* Lookup */}
      <div className="bg-white rounded-xl border border-[var(--fg-line)] p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex-1 space-y-2">
          <label className="block text-xs font-medium text-slate-600">
            Check a percentage
          </label>
          <div className="flex gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && lookUp()}
              placeholder="e.g. 85"
              className="w-32 h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
            />
            <button
              onClick={lookUp}
              className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              Grade it
            </button>
          </div>
          {lookupError ? (
            <p role="alert" className="text-xs font-medium text-rose-600">{lookupError}</p>
          ) : null}
        </div>
        {result && (
          <div className="flex items-center gap-4 rounded-xl border border-[var(--fg-line)] px-4 py-3">
            <div className="text-center">
              <p className="text-[26px] leading-none font-bold text-[var(--fg-ink)]">{result.grade}</p>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">Grade</p>
            </div>
            <div className="w-px h-9 bg-[var(--fg-line)]" />
            <div className="text-center">
              <p className={`text-lg font-bold ${result.passed ? "text-[var(--fg-ink)]" : "text-[var(--fg-ink)]"}`}>
                {result.passed ? "PASS" : "FAIL"}
              </p>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">
                Pass {result.passMark}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Scale table */}
      <div className="bg-white rounded-xl border border-[var(--fg-line)] p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">{scale.name}</h4>
            <p className="text-xs text-slate-600">{bands.length} bands</p>
          </div>
          <div className="flex flex-col gap-1 md:items-end">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Pass mark</label>
              <input aria-label="Pass mark"
                type="number"
                min={0}
                max={100}
                defaultValue={scale.passMark}
                key={scale.passMark}
                onBlur={(e) => {
                  const next = Number(e.target.value);
                  if (next !== scale.passMark) void updatePassMark(next);
                }}
                className="w-20 h-8 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-center text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
              />
            </div>
            {passMarkError ? (
              <p role="alert" className="text-xs font-medium text-rose-600">{passMarkError}</p>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600 border-b border-[var(--fg-line)]">
                <th className="pb-3 pr-4">Marks</th>
                <th className="pb-3 pr-4">Grade</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {bands.map((band) => {
                const pass = band.minMark >= scale.passMark;
                return (
                  <tr key={band.id ?? band.minMark} className="border-b border-[var(--fg-line)]">
                    <td className="py-2.5 pr-4 text-slate-600">
                      {band.minMark} - {band.maxMark}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-[var(--fg-ink)]">{band.grade}</td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          pass ? "bg-[var(--fg-soft)] text-[var(--fg-ink)]" : "bg-[var(--fg-ink)] text-white"
                        }`}
                      >
                        {pass ? "Pass" : "Fail"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11.5px] text-slate-600 mt-3">
          To edit the bands themselves, change them in the database — the API replaces bands only when the
          whole set is sent, which protects this scale from partial writes.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Exams ---

function ExamsTab({ data, submit, isSaving }: TabProps) {
  const emptyForm = { name: "", appliesTo: "All grades (I - XII)", isTerm: false };
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamType | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openForm = () => {
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  };

  const create = async () => {
    const payload = { ...form, name: form.name.trim(), appliesTo: form.appliesTo.trim() };
    if (!payload.name) {
      setFormError("Exam name is required.");
      return;
    }
    setFormError(null);
    const message = await submit(
      () =>
        apiRequest("/academics/exam-types", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      "Failed to create exam type",
    );
    if (message) {
      setFormError(message);
      return;
    }
    setShowForm(false);
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const message = await submit(
      () => apiRequest(`/academics/exam-types/${deleteTarget.id}`, { method: "DELETE" }),
      "Failed to delete exam type",
    );
    if (message) {
      setDeleteError(message);
      return;
    }
    setDeleteTarget(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <button
          onClick={openForm}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          <Plus size={16} weight="bold" />
          Add Exam Type
        </button>
      </div>

      <SidePanel
        open={showForm}
        onClose={() => setShowForm(false)}
        busy={isSaving}
        size="md"
        title="Add Exam Type"
        subtitle="Define an exam that can be scheduled and graded"
        error={formError}
        footer={
          <>
            <PanelButton onClick={() => setShowForm(false)} disabled={isSaving}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={create} loading={isSaving} loadingLabel="Saving...">
              Save Exam Type
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <PanelSection title="Exam details" required>
            <PanelField label="Exam name" required>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Periodic Test 4"
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Applies to">
              <input
                type="text"
                value={form.appliesTo}
                onChange={(e) => setForm({ ...form, appliesTo: e.target.value })}
                className={panelInputCls}
              />
            </PanelField>
            <label className="flex items-center gap-2 text-[13px] text-slate-600">
              <input
                type="checkbox"
                checked={form.isTerm}
                onChange={(e) => setForm({ ...form, isTerm: e.target.checked })}
                className="h-4 w-4 accent-[var(--fg-ink)]"
              />
              Counts as a term
            </label>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete exam type?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={confirmRemove}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.name}</span> will be deleted.
      </ConfirmDialog>

      <div className="bg-white rounded-xl border border-[var(--fg-line)] overflow-hidden">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600 border-b border-[var(--fg-line)]">
              <th className="px-4 py-2.5">#</th>
              <th className="px-4 py-2.5">Exam</th>
              <th className="px-4 py-2.5">Applies to</th>
              <th className="px-4 py-2.5">Term</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {data.examTypes.map((exam, index) => (
              <tr key={exam.id} className="border-b border-[var(--fg-line)] last:border-b-0 hover:bg-slate-50/60 transition-colors">
                <td className="px-4 py-2.5 text-slate-600">{index + 1}</td>
                <td className="px-4 py-2.5 font-semibold text-[var(--fg-ink)]">{exam.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{exam.appliesTo}</td>
                <td className="px-4 py-2.5">
                  {exam.isTerm ? (
                    <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-[var(--fg-soft)] text-[var(--fg-ink)]">
                      Term
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    onClick={() => { setDeleteError(null); setDeleteTarget(exam); }}
                    aria-label={`Delete ${exam.name}`}
                    className="p-1.5 text-slate-600 hover:text-rose-500 transition-colors"
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                </td>
              </tr>
            ))}
            {data.examTypes.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[13px] text-slate-600">
                  No exam types defined yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}


// --------------------------------------------------------------- Medium ---

function MediumTab({ data, run, isSaving }: TabProps) {
  const [form, setForm] = useState<Medium>(data.medium);

  const save = async () => {
    await run(
      () =>
        apiRequest("/academics/medium", {
          method: "PATCH",
          body: JSON.stringify(form),
        }),
      "Failed to update medium of instruction",
    );
  };

  return (
    <div className="bg-white rounded-xl border border-[var(--fg-line)] p-5 max-w-2xl">
      <h4 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Medium of instruction</h4>
      <p className="text-[12.5px] text-slate-600 mb-4">
        Applies school-wide and appears on report cards and schedules.
      </p>

      <div className="space-y-3">
        <Field label="Primary medium" value={form.mediumOfInstruction} onChange={(v) => setForm({ ...form, mediumOfInstruction: v })} placeholder="English" />
        <Field label="Second language (from Grade 1)" value={form.secondLanguage} onChange={(v) => setForm({ ...form, secondLanguage: v })} placeholder="Tamil / Hindi / French" />
        <Field label="Board & curriculum" value={form.board} onChange={(v) => setForm({ ...form, board: v })} placeholder="CBSE" />
      </div>

      <button
        onClick={save}
        disabled={isSaving}
        className="mt-5 flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
      >
        <Check size={16} weight="bold" /> {isSaving ? "Saving..." : "Save"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Field ---

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-slate-600">{label}</label>
      <input aria-label={label}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)]"
      />
    </div>
  );
}
