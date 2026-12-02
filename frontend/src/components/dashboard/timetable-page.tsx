"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { 
  Calendar, 
  PencilSimple, 
  Plus, 
  CheckCircle,
  X,
  CaretLeft,
  GraduationCap
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";
import { formatDate } from "../../lib/screen-names";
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

interface TimeSlot {
  id: string;
  period: number;
  time: string;
  startTime: string;
  endTime: string;
  subject: string;
  grade: string;
  room: string;
  teacher?: string;
  teacherId?: string;
  unassigned?: boolean;
  /** Set when a substitution changes who takes this period this week. */
  cover?: { kind: "covering" | "covered"; by?: string; date?: string };
}

interface DaySchedule {
  id: number;
  day: string;
  slots: TimeSlot[];
}

const initialSchedule: DaySchedule[] = [];

/** The school runs eight periods a day. */
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

const toMinutes = (clock?: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(clock ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const initialNewEntry = {
  day: "Monday",
  period: 1,
  startTime: "",
  endTime: "",
  subject: "",
  teacherId: "",
  grade: "",
  room: ""
};

/** Mirror of the backend's label parsing: "10-A" -> { class: "10", section: "A" }. */
function parseClassLabel(label: string) {
  const idx = label.lastIndexOf("-");
  if (idx <= 0) return { class: label.trim(), section: "" };
  return {
    class: label.slice(0, idx).trim(),
    section: label.slice(idx + 1).trim()
  };
}

export function TimetablePage() {
  const { session } = useAuth();
  const role = session?.user.role;
  // Changing the timetable is the office's job. Everyone else reads it.
  const canEditTimetable = role === "admin" || role === "leader" || role === "principal";
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  // One person's week across every class she takes (view only).
  const [selectedTeacher, setSelectedTeacher] = useState<{ id: string; name: string } | null>(null);
  const viewing = selectedClass ?? selectedTeacher?.name ?? null;
  const [isEditing, setIsEditing] = useState(false);
  const [schedule, setSchedule] = useState<DaySchedule[]>(initialSchedule);
  const [classes, setClasses] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEntry, setNewEntry] = useState({ ...initialNewEntry });
  const [formError, setFormError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimeSlot | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ day: string; slot: TimeSlot } | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const loadTimetable = async (classLabel: string | null, opts?: { silent?: boolean }, teacherId?: string | null) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      const path = teacherId
        ? `/timetable?teacher=${encodeURIComponent(teacherId)}`
        : classLabel
          ? `/timetable?class=${encodeURIComponent(classLabel)}`
          : "/timetable";
      const res = await apiRequest<any>(path);
      setData(res);
      setSchedule(
        (res?.schedule || []).map((dayData: any, index: number) => ({
          id: index + 1,
          day: dayData.day,
          slots: (dayData.periods || []).map((p: any) => ({
            id: String(p.id),
            period: Number(p.period),
            time: p.time,
            startTime: p.startTime ?? "",
            endTime: p.endTime ?? "",
            subject: p.subject,
            grade: p.grade,
            room: p.room,
            teacher: p.teacher,
            teacherId: p.teacherId,
            unassigned: Boolean(p.unassigned),
            cover: p.cover
          }))
        }))
      );
      if (res?.metadata?.classes) setClasses(res.metadata.classes);
      if (res?.metadata?.subjects) setSubjects(res.metadata.subjects);
      if (res?.metadata?.teachers) setTeachers(res.metadata.teachers);
      setError(null);
    } catch (err: any) {
      setError(err.message || "Failed to load the timetable.");
    } finally {
      if (!opts?.silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    setIsEditing(false);
    loadTimetable(selectedClass, undefined, selectedTeacher?.id ?? null);
    // Re-load whenever the class or teacher changes; mutations re-load silently.
  }, [selectedClass, selectedTeacher]);

  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

  const openAddModal = () => {
    setFormError(null);
    setEditingSlot(null);
    setNewEntry({ ...initialNewEntry });
    setIsModalOpen(true);
  };

  const openEditModal = (day: string, slot: TimeSlot) => {
    setFormError(null);
    setEditingSlot(slot);
    setNewEntry({
      day,
      period: slot.period,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subject: slot.subject,
      // The "not allotted yet" placeholder is not a real choice.
      teacherId: slot.unassigned ? "" : slot.teacherId ?? "",
      grade: slot.grade,
      room: slot.room ?? "",
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isMutating) return;
    setIsModalOpen(false);
  };

  const handleAddEntry = async () => {
    const label = selectedClass || newEntry.grade.trim().toUpperCase();
    if (!label) {
      setFormError("Choose a class before adding a slot.");
      return;
    }
    if (!newEntry.startTime || !newEntry.endTime) {
      setFormError("Set the start and end time.");
      return;
    }
    if (!newEntry.subject) {
      setFormError("Choose a subject.");
      return;
    }
    if (!newEntry.teacherId) {
      setFormError("Choose a teacher.");
      return;
    }

    const { class: className, section } = parseClassLabel(label);
    setIsMutating(true);
    setFormError(null);
    try {
      await apiRequest(editingSlot ? `/timetable/${editingSlot.id}` : "/timetable", {
        method: editingSlot ? "PATCH" : "POST",
        body: JSON.stringify({
          day: newEntry.day,
          period: Number(newEntry.period),
          startTime: newEntry.startTime,
          endTime: newEntry.endTime,
          class: className,
          section,
          subject: newEntry.subject,
          teacherId: newEntry.teacherId,
          room: newEntry.room
        })
      });
      await loadTimetable(selectedClass, { silent: true });
      setIsModalOpen(false);
      setEditingSlot(null);
      setFormError(null);
      setNewEntry({ ...initialNewEntry });
    } catch (err: any) {
      // Surface the backend's 400/409 message (e.g. day/period conflicts) inline.
      setFormError(err.message || (editingSlot ? "Failed to update the slot." : "Failed to add the slot."));
    } finally {
      setIsMutating(false);
    }
  };

  const handleRemoveEntry = (day: string, slot: TimeSlot) => {
    if (isMutating) return;
    setRemoveError(null);
    setRemoveTarget({ day, slot });
  };

  const confirmRemoveEntry = async () => {
    if (!removeTarget) return;
    setIsMutating(true);
    setRemoveError(null);
    try {
      await apiRequest(`/timetable/${removeTarget.slot.id}`, { method: "DELETE" });
      setRemoveTarget(null);
      await loadTimetable(selectedClass, { silent: true });
    } catch (err: any) {
      setRemoveError(err.message || "Failed to remove the slot.");
    } finally {
      setIsMutating(false);
    }
  };

  const renderSlotCell = (day: string, period: number, slot: TimeSlot | undefined, cellClass: string) => (
    <td key={`${day}-p${period}`} className={`px-2 py-3 text-center align-top ${cellClass}`}>
      <div className="group relative flex min-h-[44px] flex-col items-center justify-center">
        <span className="text-[12.5px] font-semibold leading-tight">{slot ? slot.subject : "-"}</span>
        {slot ? (
          slot.unassigned ? (
            <span className="mt-0.5 text-[10.5px] font-medium text-rose-500">No teacher yet</span>
          ) : selectedTeacher && !slot.cover ? (
            <span className="mt-0.5 text-[10.5px] font-normal text-slate-600">{slot.grade}</span>
          ) : slot.teacher ? (
            <span className="mt-0.5 text-[10.5px] font-normal text-slate-600">{slot.teacher}</span>
          ) : null
        ) : null}
        {slot?.cover ? (
          <span className="mt-1 rounded-full border border-dashed border-slate-400 px-1.5 py-px text-[9.5px] font-semibold text-slate-700">
            {slot.cover.kind === "covering"
              ? `Cover ${slot.grade}${slot.cover.date ? " · " + formatDate(slot.cover.date) : ""}`
              : `Covered by ${slot.cover.by ?? "a colleague"}`}
          </span>
        ) : null}
        {isEditing && slot ? (
          <div className="absolute -right-1.5 -top-1 flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              onClick={() => openEditModal(day, slot)}
              aria-label={`Edit ${slot.subject}`}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <PencilSimple size={10} weight="bold" />
            </button>
            <button
              type="button"
              onClick={() => handleRemoveEntry(day, slot)}
              aria-label={`Remove ${slot.subject}`}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-500"
            >
              <X size={10} weight="bold" />
            </button>
          </div>
        ) : null}
      </div>
    </td>
  );

  /** Period header info (times) taken from whatever slot defines that period. */
  const periodMeta = PERIODS.map((p) => {
    for (const d of schedule) {
      const s = d.slots.find((x) => x.period === p && x.time);
      if (s) return { period: p, time: s.time.replace(/ AM| PM/g, ""), start: toMinutes(s.startTime), end: toMinutes(s.endTime) };
    }
    return { period: p, time: "", start: null as number | null, end: null as number | null };
  });

  /** Lunch sits after the period followed by the longest gap (>= 25 min). */
  const lunchAfter = (() => {
    let best: { after: number; gap: number } | null = null;
    for (let i = 0; i < periodMeta.length - 1; i++) {
      const end = periodMeta[i].end;
      const nextStart = periodMeta[i + 1].start;
      if (end == null || nextStart == null) continue;
      const gap = nextStart - end;
      if (gap >= 25 && (!best || gap > best.gap)) best = { after: periodMeta[i].period, gap };
    }
    return best?.after ?? 5;
  })();

  const headerActions = selectedClass && canEditTimetable ? (
    <div className="flex gap-2">
      <button 
        onClick={() => setIsEditing(!isEditing)}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
      >
         {isEditing ? <CheckCircle size={14} /> : <PencilSimple size={14} />}
         {isEditing ? "Save Schedule" : "Edit Timetable"}
      </button>
      {isEditing && (
        <button 
          onClick={openAddModal}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
        >
           <Plus size={14} />
        </button>
      )}
    </div>
  ) : undefined;

  return (
    <PageSection card
      eyebrow="Academic Schedule"
      title={viewing ? `Timetable · ${viewing}` : "Timetable"}
      description={selectedTeacher
        ? `Viewing the week of ${selectedTeacher.name} across every class she takes. Substitutions for this week are marked.`
        : selectedClass
        ? `Viewing the 8-period schedule for Class ${selectedClass}.`
        : "Select a class, or a teacher, to see the weekly schedule."}
      actions={headerActions}
    >
      <div className="flex flex-col gap-4">
        
        {/* Header Info */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--fg-line)] pb-2.5">
           <div className="flex items-center gap-3">
              {viewing ? (
                <button 
                  onClick={() => { setSelectedClass(null); setSelectedTeacher(null); }}
                  className="h-8 w-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  <CaretLeft size={14} weight="bold" />
                </button>
              ) : (
                <div className="h-8 w-8 rounded-lg bg-[var(--fg-soft)] flex items-center justify-center text-[var(--fg-ink)]">
                   <Calendar size={16} weight="duotone" />
                </div>
              )}
              <div>
                 <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">{selectedTeacher ? selectedTeacher.name : selectedClass ? `Class ${selectedClass}` : "Weekly View"}</h4>
                 <p className="text-[11.5px] text-slate-600">{data?.weekLabel || "May 2024 • Term 1 Schedule"}</p>
              </div>
           </div>
           {!viewing ? (
             <span className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600">
               Classes come from Academic Structure
             </span>
           ) : null}
        </div>

        {isLoading ? <ResourceLoading label="timetable" /> : null}
        {error ? <ResourceError label="timetable" message={error} /> : null}

        {!isLoading && !error ? (
          !viewing ? (
            /* Class Selection Grid */
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              <div className="col-span-full flex flex-wrap items-center gap-2 rounded-xl border border-[var(--fg-line)] bg-white px-3 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--fg-ink)]">A teacher's week</span>
                {session?.user.id && role !== "admin" && role !== "leader" && role !== "principal" ? (
                  <button
                    type="button"
                    onClick={() => setSelectedTeacher({ id: session.user.id, name: "My timetable" })}
                    className="h-8 rounded-lg bg-[var(--fg-ink)] px-3 text-[12.5px] font-semibold text-white hover:bg-slate-800"
                  >
                    My timetable
                  </button>
                ) : null}
                <select
                  aria-label="Show a teacher's timetable"
                  value=""
                  onChange={(e) => {
                    const person = teachers.find((x) => x.id === e.target.value);
                    if (person) setSelectedTeacher(person);
                  }}
                  className="h-8 min-w-[200px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-2.5 text-[12.5px] text-[var(--fg-ink)] outline-none focus:border-[var(--fg-ink)]"
                >
                  <option value="">Choose a teacher</option>
                  {teachers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </div>
              {classes.map((cls) => (
                <motion.button
                  key={cls}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSelectedClass(cls)}
                  className="group flex flex-col items-center justify-center p-4 bg-white border border-[var(--fg-line)] rounded-xl hover:border-slate-200 hover:bg-[var(--fg-soft)]/40 transition-colors gap-2.5"
                >
                  <div className="h-10 w-10 rounded-lg bg-[#F6F7F9] flex items-center justify-center text-slate-500 group-hover:bg-slate-800 group-hover:text-white transition-colors">
                    <GraduationCap size={22} weight="duotone" />
                  </div>
                  <div className="text-center">
                    <span className="text-[15px] font-bold text-[var(--fg-ink)]">{cls}</span>
                    <p className="text-[11px] text-slate-600 mt-0.5">{/^\d+$/.test(cls.split('-')[0]) ? `Grade ${cls.split('-')[0]}` : cls.split('-')[0]}</p>
                  </div>
                </motion.button>
              ))}
              {/* New classes come from admissions, not from here */}
              <motion.div
                className="flex flex-col items-center justify-center p-4 bg-[#F9FAFB] border border-dashed border-slate-300 rounded-xl gap-2.5"
              >
                <div className="h-10 w-10 rounded-lg bg-white flex items-center justify-center text-slate-500 border border-[var(--fg-line)]">
                  <Plus size={18} weight="bold" />
                </div>
                <div className="text-center">
                  <span className="text-[13px] font-semibold text-slate-600">New classes</span>
                  <p className="text-[11px] text-slate-600 mt-0.5">Add them in Academic Structure</p>
                </div>
              </motion.div>
            </div>
          ) : (
            /* Tabular Timetable Grid */
            <div className="bg-white rounded-xl border border-[var(--fg-line)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[980px]">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-[0.08em] text-slate-600 font-semibold border-b border-[var(--fg-line)]">
                      <th className="px-3 py-3 border-r border-[var(--fg-line)] w-28 text-center">DAY / PERIOD</th>
                      {periodMeta.flatMap((m) => {
                        const cells = [
                          <th key={`h-${m.period}`} className="px-2 py-2.5 text-center">
                            <div>{ROMAN[m.period - 1]}</div>
                            {m.time ? (
                              <div className="mt-0.5 text-[10px] font-normal normal-case tracking-normal text-slate-500">{m.time}</div>
                            ) : null}
                          </th>,
                        ];
                        if (m.period === lunchAfter) {
                          cells.push(
                            <th key="h-lunch" className="px-2 py-3 text-center text-slate-500 bg-[#F9FAFB]">LUNCH</th>,
                          );
                        }
                        return cells;
                      })}
                    </tr>
                  </thead>
                  <tbody className="text-[13px] font-medium text-[var(--fg-ink)]">
                    {days.map((day) => {
                      const daySchedule = schedule.find(s => s.day === day);
                      // Look each period up by its real period number so period 1
                      // always lands in column I, whatever order the API returns.
                      const slotByPeriod = new Map<number, TimeSlot>();
                      (daySchedule?.slots || []).forEach(s => slotByPeriod.set(s.period, s));

                      return (
                        <tr key={day} className="border-b border-[var(--fg-line)] last:border-b-0 hover:bg-slate-50/60 transition-colors">
                          <td className="px-3 py-3 border-r border-[var(--fg-line)] text-[11px] uppercase tracking-[0.08em] font-semibold text-[var(--fg-ink)] text-center">
                            {day}
                          </td>
                          {PERIODS.flatMap((p) => {
                            const cells = [renderSlotCell(day, p, slotByPeriod.get(p), "text-slate-700")];
                            if (p === lunchAfter) {
                              cells.push(
                                <td key={`${day}-lunch`} className="px-2 py-3 text-center text-slate-500 bg-[#F9FAFB] text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                                  LUNCH
                                </td>,
                              );
                            }
                            return cells;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              
              {isEditing && (
                <div className="px-4 py-3 border-t border-[var(--fg-line)] flex justify-end">
                   <button 
                     onClick={openAddModal}
                     className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
                   >
                      <Plus size={14} weight="bold" /> Add Slot Override
                   </button>
                </div>
              )}
            </div>
          )
        ) : null}

      </div>

      {/* Add Slot panel */}
      <SidePanel
        open={isModalOpen}
        onClose={closeModal}
        busy={isMutating}
        size="md"
        title={editingSlot ? "Edit Time Slot" : "Add Time Slot"}
        subtitle={selectedClass ? `Class ${selectedClass}` : "Add a period to the weekly timetable"}
        error={formError}
        footer={
          <>
            <PanelButton onClick={closeModal} disabled={isMutating}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={handleAddEntry} loading={isMutating} loadingLabel={editingSlot ? "Saving..." : "Adding..."}>
              {editingSlot ? "Save changes" : "Add to Schedule"}
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAddEntry();
          }}
        >
          <PanelSection title="Class" required>
            <PanelField label="Grade" required>
              {classes.length > 0 ? (
                <select
                  value={selectedClass || newEntry.grade}
                  disabled={!!selectedClass}
                  onChange={e => setNewEntry({...newEntry, grade: e.target.value})}
                  className={panelInputCls}
                >
                  <option value="">Select class and section</option>
                  {classes.map(c => <option key={c} value={c}>Class {c}</option>)}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="10-A"
                  value={selectedClass || newEntry.grade}
                  disabled={!!selectedClass}
                  onChange={e => setNewEntry({...newEntry, grade: e.target.value})}
                  className={panelInputCls}
                />
              )}
            </PanelField>
          </PanelSection>

          <PanelSection title="Schedule" required>
            <PanelGrid>
              <PanelField label="Day" required>
                <select
                  value={newEntry.day}
                  onChange={e => setNewEntry({...newEntry, day: e.target.value})}
                  className={panelInputCls}
                >
                  {days.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </PanelField>
              <PanelField label="Period" required>
                <select
                  value={newEntry.period}
                  onChange={e => setNewEntry({...newEntry, period: Number(e.target.value)})}
                  className={panelInputCls}
                >
                  {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </PanelField>
              <PanelField label="Start Time" required>
                <input
                  type="time"
                  value={newEntry.startTime}
                  onChange={e => setNewEntry({...newEntry, startTime: e.target.value})}
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="End Time" required>
                <input
                  type="time"
                  value={newEntry.endTime}
                  onChange={e => setNewEntry({...newEntry, endTime: e.target.value})}
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="Room" className="sm:col-span-2">
                <input
                  type="text"
                  placeholder="Room 101"
                  value={newEntry.room}
                  onChange={e => setNewEntry({...newEntry, room: e.target.value})}
                  className={panelInputCls}
                />
              </PanelField>
            </PanelGrid>
          </PanelSection>

          <PanelSection title="Subject &amp; teacher" required>
            <PanelGrid>
              <PanelField label="Subject" required>
                <select
                  value={newEntry.subject}
                  onChange={e => setNewEntry({...newEntry, subject: e.target.value})}
                  className={panelInputCls}
                >
                  <option value="">Select subject</option>
                  {(subjects.includes(newEntry.subject) || !newEntry.subject ? subjects : [newEntry.subject, ...subjects]).map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </PanelField>
              <PanelField label="Teacher" required>
                <select
                  value={newEntry.teacherId}
                  onChange={e => setNewEntry({...newEntry, teacherId: e.target.value})}
                  className={panelInputCls}
                >
                  <option value="">Select teacher</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </PanelField>
            </PanelGrid>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Remove this slot?"
        confirmLabel="Remove"
        loadingLabel="Removing..."
        loading={isMutating}
        destructive
        error={removeError}
        onConfirm={confirmRemoveEntry}
        onClose={() => setRemoveTarget(null)}
      >
        {removeTarget
          ? `${removeTarget.slot.subject} on ${removeTarget.day}, period ${removeTarget.slot.period}, will be removed from the timetable.`
          : null}
      </ConfirmDialog>
    </PageSection>
  );
}
