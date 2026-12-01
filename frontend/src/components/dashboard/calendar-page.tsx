"use client";

import { useEffect, useState } from "react";
import { 
  CaretLeft, 
  CaretRight, 
  Plus, 
  PencilSimple, 
  Trash, 
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  CheckCircle,
  Tag
} from "@phosphor-icons/react";
import { useAuth } from "../../hooks/use-auth";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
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

interface CalendarEvent {
  id: string;
  title: string;
  date: string; // ISO format YYYY-MM-DD
  endDate?: string | null; // inclusive; multi-day events
  time?: string;
  type: "academic" | "holiday" | "event" | "exam";
  location?: string;
  description?: string;
}

export function CalendarPage() {
  const { session } = useAuth();
  const isAdmin =
    session?.user.role === "admin" ||
    session?.user.role === "leader" ||
    session?.user.role === "principal" ||
    session?.user.role === "coordinator";
  
  const [currentDate, setCurrentDate] = useState(new Date()); 
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // "Add many": one entry per line, for example a whole year of holidays.
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkType, setBulkType] = useState<CalendarEvent["type"]>("holiday");
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  /** Accepts 2027-01-15 or 15/01/2027, optionally "to" a second date, then "|" and the title. */
  const parseBulk = (text: string) => {
    const toIso = (s: string) => {
      const v = s.trim();
      const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
      if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
      return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
    };
    const events: { title: string; date: string; endDate?: string; type: string }[] = [];
    const errors: string[] = [];
    text.split("\n").forEach((line, i) => {
      if (!line.trim()) return;
      const [when, ...rest] = line.split("|");
      const title = rest.join("|").trim();
      const [a, b] = when.split(/\s+to\s+/i);
      const date = toIso(a ?? "");
      const endDate = b ? toIso(b) : null;
      if (!date || (b && !endDate)) errors.push(`Line ${i + 1}: use a date like 2027-01-15 or 15/01/2027.`);
      else if (!title) errors.push(`Line ${i + 1}: add the name after a | sign.`);
      else events.push({ title, date, ...(endDate ? { endDate } : {}), type: bulkType });
    });
    return { events, errors };
  };
  
  // Modal Form State
  const [formData, setFormData] = useState({
    title: "",
    date: "",
    endDate: "",
    time: "",
    type: "academic" as "academic" | "holiday" | "event" | "exam",
    location: "",
    description: ""
  });

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();
  
  const monthName = currentDate.toLocaleString('default', { month: 'long' });
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  /** `YYYY-MM` for the visible month - the shape the API filters on. */
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;

  const loadEvents = async (key: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequest<CalendarEvent[]>(`/calendar?month=${key}`);
      setEvents(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load the calendar.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadEvents(monthKey);
    // Reloads whenever the user navigates to a different month.
  }, [monthKey]);

  const handleBulkSave = async () => {
    setBulkError(null); setBulkNote(null);
    const { events: parsed, errors } = parseBulk(bulkText);
    if (errors.length) { setBulkError(errors.slice(0, 4).join(" ")); return; }
    if (!parsed.length) { setBulkError("Type at least one line first."); return; }
    setBulkBusy(true);
    try {
      const r = await apiRequest<{ added: number; skipped: number }>("/calendar/bulk", { method: "POST", body: JSON.stringify({ events: parsed }) });
      setBulkNote(`${r.added} added${r.skipped ? `, ${r.skipped} already on the calendar` : ""}.`);
      setBulkText("");
      void loadEvents(monthKey);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : "Could not add the entries.");
    } finally { setBulkBusy(false); }
  };

  const handlePrevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const handleNextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const days = [];
  const totalDays = daysInMonth(year, month);
  const startOffset = firstDayOfMonth(year, month);

  // Fill leading empty days
  for (let i = 0; i < startOffset; i++) {
    days.push(null);
  }
  // Fill actual days
  for (let i = 1; i <= totalDays; i++) {
    days.push(i);
  }

  const getEventsForDay = (day: number) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    // An event with an endDate covers every day between the two, inclusive.
    return events.filter(e =>
      e.date === dateStr || (!!e.endDate && e.date <= dateStr && e.endDate >= dateStr),
    );
  };

  /** Events on or after today, for the "Next Events" strip. */
  const todayStr = new Date().toISOString().slice(0, 10);
  const upcoming = events
    .filter(e => e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  const openModal = (event?: CalendarEvent) => {
    setFormError(null);
    if (event) {
      setEditingEvent(event);
      setFormData({ 
        title: event.title,
        date: event.date,
        endDate: event.endDate || "",
        time: event.time || "",
        type: event.type,
        location: event.location || "", 
        description: event.description || "" 
      });
    } else {
      setEditingEvent(null);
      setFormData({ title: "", date: "", endDate: "", time: "", type: "academic", location: "", description: "" });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSaving) return;
    setIsModalOpen(false);
  };

  const handleSave = async () => {
    if (!formData.title.trim()) {
      setFormError("Give the event a title.");
      return;
    }
    if (!formData.date) {
      setFormError("Pick a date.");
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const payload = {
        title: formData.title.trim(),
        date: formData.date,
        endDate: formData.endDate || null,
        time: formData.time.trim() || null,
        type: formData.type,
        location: formData.location.trim() || null,
        description: formData.description.trim() || null,
      };

      if (editingEvent) {
        await apiRequest(`/calendar/${editingEvent.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiRequest("/calendar", { method: "POST", body: JSON.stringify(payload) });
      }

      setIsModalOpen(false);
      await loadEvents(monthKey);
    } catch (err) {
      // Backend validation messages (bad date, endDate before date, ...) are
      // readable - show them rather than closing the modal on a silent failure.
      setFormError(err instanceof Error ? err.message : "Could not save the event.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setIsSaving(true);
    try {
      await apiRequest(`/calendar/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      setIsModalOpen(false);
      await loadEvents(monthKey);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the event.");
    } finally {
      setIsSaving(false);
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case "academic": return "bg-blue-50 text-blue-700 border-blue-100";
      case "holiday": return "bg-rose-50 text-rose-600 border-rose-100";
      case "exam": return "bg-amber-50 text-amber-600 border-amber-100";
      case "event": return "bg-emerald-50 text-emerald-600 border-emerald-100";
      default: return "bg-slate-50 text-slate-600 border-slate-100";
    }
  };

  return (
    <>
    <PageSection
      eyebrow="Schedule & Events"
      title="Calendar"
      description="Manage the official school timeline, schedule events, and broadcast academic dates to the community."
    >
      <div className="flex flex-col gap-4">
        {/* Unified Calendar Card */}
        <div className="w-full rounded-2xl border border-[var(--fg-line)] bg-white overflow-hidden flex flex-col">
          {/* Unified Top Header: Title + Month Controls */}
          <div className="px-5 pt-4 pb-3.5 border-b border-[var(--fg-line)] flex flex-col md:flex-row items-center justify-between gap-4 shrink-0">
            <div className="flex flex-col">
              <p className="flex items-center gap-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-ink)]" />
                Schedule &amp; Events
              </p>
              <div className="mt-1 flex items-center gap-2">
                <CalendarIcon size={22} weight="duotone" className="text-[var(--fg-ink)]" />
                <h1 className="font-display text-[28px] leading-8 font-bold tracking-tight text-[var(--fg-ink)]">School Schedule</h1>
              </div>
              <p className="mt-0.5 text-[12.5px] text-slate-600">Academic events, exams and holidays for the current year.</p>
            </div>

            <div className="flex items-center gap-4">
              <h2 className="text-[15px] font-bold text-[var(--fg-ink)] leading-none">
                {monthName} <span className="text-slate-500 font-medium ml-1">{year}</span>
              </h2>
              <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden">
                <button onClick={handlePrevMonth} aria-label="Previous month" className="h-8 w-8 flex items-center justify-center hover:bg-slate-50 text-slate-600 transition-colors">
                  <CaretLeft size={14} weight="bold" />
                </button>
                <div className="w-px h-5 bg-[var(--fg-line)]"></div>
                <button onClick={handleNextMonth} aria-label="Next month" className="h-8 w-8 flex items-center justify-center hover:bg-slate-50 text-slate-600 transition-colors">
                  <CaretRight size={14} weight="bold" />
                </button>
              </div>
              
              {isAdmin && (
                <button 
                  onClick={() => openModal()}
                  className="hidden md:flex h-9 items-center gap-1.5 bg-[var(--fg-ink)] text-white px-4 rounded-lg text-[13px] font-semibold hover:bg-slate-800 transition-colors"
                >
                  <Plus size={14} weight="bold" />
                  <span>Add Event</span>
                </button>
              )}
              {isAdmin && (
                <button
                  onClick={() => { setBulkError(null); setBulkNote(null); setBulkOpen(true); }}
                  className="hidden md:flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <span>Add many</span>
                </button>
              )}
            </div>
          </div>

            {/* Grid Headers - Compact */}
            <div className="grid grid-cols-7 border-b border-[var(--fg-line)] bg-[#F6F7F9] shrink-0">
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => (
                <div key={d} className="py-2 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600">
                  <span className="hidden md:inline">{d}</span>
                  <span className="md:hidden">{d.substring(0, 3)}</span>
                </div>
              ))}
            </div>

            {/* Calendar Grid - Auto-filling height */}
            {isLoading && (
              <div className="flex-1 grid grid-cols-7 border-l border-[var(--fg-line)]">
                {Array.from({ length: 35 }).map((_, i) => (
                  <div key={i} className="min-h-[100px] p-2 border-r border-b border-[var(--fg-line)] bg-white">
                    <div className="w-5 h-5 rounded-md bg-slate-100 animate-pulse" />
                    <div className="mt-2 h-3 rounded bg-slate-100 animate-pulse" style={{ animationDelay: `${(i % 7) * 60}ms` }} />
                  </div>
                ))}
              </div>
            )}

            {!isLoading && loadError && (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16">
                <p className="text-[13px] text-slate-600">{loadError}</p>
                <button
                  onClick={() => void loadEvents(monthKey)}
                  className="text-[var(--fg-ink)] text-[13px] font-semibold hover:underline"
                >
                  Retry
                </button>
              </div>
            )}

            {!isLoading && !loadError && (
            <div className="grid grid-cols-7 border-l border-[var(--fg-line)] flex-1 overflow-hidden">
              {days.map((day, idx) => {
                const dayEvents = day ? getEventsForDay(day) : [];
                const isToday = day === new Date().getDate() && month === new Date().getMonth() && year === new Date().getFullYear();
                
                return (
                  <div 
                    key={idx} 
                    className={`min-h-[100px] flex-1 p-1 border-r border-b border-[var(--fg-line)] relative transition-colors flex flex-col ${day ? 'bg-white hover:bg-slate-50/50' : 'bg-[#F6F7F9]/60'}`}
                  >
                    {day && (
                      <>
                        <div className="flex justify-between items-start mb-1">
                          <span className={`text-[11px] font-semibold w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-[var(--fg-ink)] text-white' : 'text-slate-600'}`}>
                            {day}
                          </span>
                        </div>
                        
                        <div className="space-y-1 px-0.5">
                          {dayEvents.map(event => (
                            <div 
                              key={event.id}
                              onClick={() => openModal(event)}
                              className={`group cursor-pointer px-1.5 py-0.5 rounded-md border text-[10px] font-semibold truncate transition-colors hover:brightness-95 ${getTypeColor(event.type)}`}
                              title={event.title}
                            >
                              <div className="flex items-center gap-1.5">
                                <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  event.type === 'academic' ? 'bg-blue-400' : 
                                  event.type === 'holiday' ? 'bg-rose-400' : 
                                  event.type === 'exam' ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}></div>
                                {event.title}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {/* Bottom Section - Condensed */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 shrink-0">
            {/* Upcoming Schedule - Slimmed */}
            <div className="bg-[var(--fg-soft)] rounded-2xl border border-slate-200 p-5 relative overflow-hidden">
              <div className="relative z-10 flex flex-col md:flex-row gap-5">
                <div className="shrink-0">
                  <h3 className="text-[15px] font-bold mb-2 text-[var(--fg-ink)]">Next Events</h3>
                </div>
                
                <div className="grid grid-cols-2 gap-x-5 gap-y-3 flex-1">
                  {upcoming.length === 0 && (
                    <p className="col-span-2 text-[12.5px] text-slate-600 self-center">
                      Nothing scheduled ahead.
                    </p>
                  )}
                  {upcoming.map(event => (
                    <div key={event.id} className="flex gap-2.5 group/item cursor-pointer">
                      <div className="w-10 h-10 rounded-lg bg-white text-[var(--fg-ink)] flex flex-col items-center justify-center shrink-0 border border-slate-200 group-hover/item:bg-[var(--fg-ink)] group-hover/item:text-white group-hover/item:border-[var(--fg-ink)] transition-colors">
                        <span className="text-[9px] font-semibold uppercase">{new Date(event.date).toLocaleString('default', { month: 'short' })}</span>
                        <span className="text-sm font-bold leading-none">{new Date(event.date).getDate()}</span>
                      </div>
                      <div className="min-w-0 flex flex-col justify-center">
                        <p className="font-semibold text-[13px] truncate text-[var(--fg-ink)]">{event.title}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">{event.time || "All day"}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Legend - Inline layout */}
            <div className="bg-white rounded-2xl border border-[var(--fg-line)] p-5 flex items-center justify-between">
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 flex-1">
                {[
                  { type: 'Academic', color: 'bg-blue-400' },
                  { type: 'Holiday', color: 'bg-rose-400' },
                  { type: 'Exam', color: 'bg-amber-400' },
                  { type: 'Event', color: 'bg-emerald-400' }
                ].map(item => (
                  <div key={item.type} className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${item.color}`}></span>
                    <span className="text-[10.5px] font-semibold text-[var(--fg-ink)] uppercase tracking-[0.08em]">{item.type}</span>
                  </div>
                ))}
              </div>
              <div className="hidden sm:flex shrink-0 ml-4 items-center gap-2 text-slate-500 font-semibold text-[11px] uppercase tracking-[0.08em]">
                <CalendarIcon size={16} weight="duotone" className="text-[var(--fg-ink)]" />
                SNS Academy
              </div>
            </div>
          </div>
        </div>
      </PageSection>

      {/* Event panel */}
      <SidePanel
        open={isModalOpen}
        onClose={closeModal}
        busy={isSaving}
        size="md"
        title={editingEvent ? "Edit Event" : "Create New Event"}
        subtitle={editingEvent ? "Update this calendar entry" : "Add an entry to the school calendar"}
        error={formError}
        footer={
          <>
            {editingEvent && (
              <PanelButton
                variant="danger"
                className="mr-auto"
                onClick={() => { setDeleteError(null); setDeleteTarget(editingEvent); }}
                disabled={isSaving}
              >
                Delete
              </PanelButton>
            )}
            <PanelButton onClick={closeModal} disabled={isSaving}>
              Cancel
            </PanelButton>
            <PanelButton
              variant="primary"
              onClick={handleSave}
              loading={isSaving}
              loadingLabel="Saving..."
            >
              {editingEvent ? "Update Event" : "Create Event"}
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
          <PanelSection title="Event details" required>
            <PanelField label="Event Title" required>
              <input
                type="text"
                value={formData.title}
                onChange={e => setFormData({...formData, title: e.target.value})}
                className={panelInputCls}
                placeholder="E.g. Sports Day"
              />
            </PanelField>

            <PanelField label="Event Category">
              <div className="flex flex-wrap gap-1.5">
                {(['academic', 'holiday', 'exam', 'event'] as const).map(type => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFormData({...formData, type})}
                    className={`h-7 px-3 rounded-full text-xs font-medium capitalize transition-colors ${formData.type === type ? 'bg-[var(--fg-ink)] text-white' : 'border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </PanelField>

            <PanelField label="Description">
              <textarea
                rows={3}
                value={formData.description}
                onChange={e => setFormData({...formData, description: e.target.value})}
                className={panelTextareaCls}
                placeholder="Optional notes for this event"
              />
            </PanelField>
          </PanelSection>

          <PanelSection title="When &amp; where" required>
            <PanelGrid>
              <PanelField label="Date" required>
                <input
                  type="date"
                  value={formData.date}
                  onChange={e => setFormData({...formData, date: e.target.value})}
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="Time">
                <input
                  type="text"
                  value={formData.time}
                  onChange={e => setFormData({...formData, time: e.target.value})}
                  className={panelInputCls}
                  placeholder="10:00 AM"
                />
              </PanelField>
              <PanelField label="End date" hint="(optional, for multi-day events)" className="sm:col-span-2">
                <input
                  type="date"
                  value={formData.endDate}
                  min={formData.date || undefined}
                  onChange={e => setFormData({...formData, endDate: e.target.value})}
                  className={panelInputCls}
                />
              </PanelField>
              <PanelField label="Location" className="sm:col-span-2">
                <div className="relative">
                  <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={formData.location}
                    onChange={e => setFormData({...formData, location: e.target.value})}
                    className={`${panelInputCls} pl-9`}
                    placeholder="E.g. Auditorium"
                  />
                </div>
              </PanelField>
            </PanelGrid>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <SidePanel
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        busy={bulkBusy}
        size="md"
        title="Add many entries"
        subtitle="One per line. Anything already on the calendar is skipped."
        error={bulkError}
        footer={
          <>
            <PanelButton onClick={() => setBulkOpen(false)} disabled={bulkBusy}>Close</PanelButton>
            <PanelButton variant="primary" onClick={handleBulkSave} loading={bulkBusy} loadingLabel="Adding...">Add to calendar</PanelButton>
          </>
        }
      >
        <PanelSection title="Entries">
          <PanelField label="Type of entry">
            <select aria-label="Type of entry" value={bulkType} onChange={(e) => setBulkType(e.target.value as CalendarEvent["type"])} className={panelInputCls}>
              <option value="holiday">Holiday</option>
              <option value="academic">Academic</option>
              <option value="event">Event</option>
              <option value="exam">Exam</option>
            </select>
          </PanelField>
          <PanelField label="Dates and names">
            <textarea
              aria-label="Dates and names"
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={12}
              placeholder={"2027-01-15 | Pongal\n2027-01-16 | Thiruvalluvar Day\n2027-05-03 to 2027-05-09 | Summer practice week\n14/04/2027 | Tamil New Year"}
              className={panelTextareaCls + " font-mono text-[12.5px]"}
            />
          </PanelField>
          <p className="text-[12.5px] text-slate-600">Use a date or a range (date to date), then a | sign and the name. Dates can be 2027-01-15 or 15/01/2027.</p>
          {bulkNote ? <p className="text-[12.5px] font-semibold text-slate-800">{bulkNote}</p> : null}
        </PanelSection>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this event?"
        confirmLabel="Delete"
        loadingLabel="Deleting..."
        loading={isSaving}
        destructive
        error={deleteError}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.title}</span> will be removed from the school calendar.
      </ConfirmDialog>
    </>
  );
}
