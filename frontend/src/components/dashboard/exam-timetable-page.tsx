"use client";

import { useEffect, useMemo, useState } from "react";
import { PageSection } from "./page-section";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { useAuth } from "../../hooks/use-auth";
import { apiRequest } from "../../services/api-client";
import { formatDate } from "../../lib/screen-names";
import { ResourceError, ResourceLoading } from "./resource-states";

/** The exams come from Academic Structure (the school's own list), so this page and the marks sheet use the same names. */
interface ExamKind { name: string; appliesTo: string }

/** "All grades", "Midwing - Grade 6 - 8" and "Grade 9 and 11" all say which classes sit an exam. */
function sits(kind: ExamKind, classCode: string): boolean {
  const text = kind.appliesTo || "";
  if (!text || /all/i.test(text)) return true;
  const range = text.match(/(\d+)\s*-\s*(\d+)/);
  const n = Number(classCode);
  if (range) return n >= Number(range[1]) && n <= Number(range[2]);
  const list = text.match(/\d+/g);
  return list ? list.includes(String(n)) : true;
}
const DURATIONS = [30, 45, 60, 90, 120, 150, 180, 210];

interface Paper {
  key: string;
  subject: string;
  examDate: string;
  startTime: string;
  duration: string;
  hall: string;
  invigilatorId: string;
}
interface ClassInfo { code: string; name: string; sections: { name: string }[]; subjects?: { subject: { name: string; type: string } }[] }
interface Staff { id: string; name: string }
interface Mine { id: string; term: string; class: string; section: string; subject: string; examDate: string; startTime: string; duration: string; hall: string; invigilator: string; invigilating: boolean }

const newKey = () => Math.random().toString(36).slice(2, 9);
const blank = (subject = ""): Paper => ({ key: newKey(), subject, examDate: "", startTime: "09:00", duration: "180", hall: "", invigilatorId: "" });
const toMin = (t: string) => (/^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN);
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekday = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short" }) : "");
const inputCls = "h-9 w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-2.5 text-[13px] text-[var(--fg-ink)] outline-none focus:border-[var(--fg-ink)]";

export function ExamTimetablePage() {
  const { session } = useAuth();
  const role = session?.user.role;
  const canEdit = role === "admin" || role === "leader" || role === "principal";
  return canEdit ? <Builder /> : <Reader />;
}

/* ───────────────────────── the office: build, save, publish ───────────────────────── */

function Builder() {
  const [examKinds, setExamKinds] = useState<ExamKind[]>([]);
  const [pickedTerm, setTerm] = useState("");
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [cls, setCls] = useState("");
  const [sections, setSections] = useState<string[]>([]);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [status, setStatus] = useState<string>("none");
  const [overview, setOverview] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"save" | "publish" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState<"publish" | "remove" | null>(null);

  // classes and staff, once
  useEffect(() => {
    apiRequest<{ classes: ClassInfo[]; examTypes: ExamKind[] }>("/academics/overview")
      .then((o) => { setExamKinds(o.examTypes ?? []); setClasses(o.classes); setCls((c) => c || o.classes[0]?.code || ""); })
      .catch((e) => setError(e.message));
    apiRequest<{ id: string; name: string; role: string; status: string }[]>("/users/directory")
      .then((u) => setStaff(u.filter((x) => ["teacher", "coordinator", "leader", "principal"].includes(x.role) && x.status === "active").map((x) => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setStaff([]));
  }, []);

  const klass = classes.find((c) => c.code === cls);
  // only the exams this class sits; when the class changes and the chosen exam does not apply, the first one that does is used
  const termOptions = useMemo(() => examKinds.filter((k) => sits(k, cls)).map((k) => k.name), [examKinds, cls]);
  const term = termOptions.includes(pickedTerm) ? pickedTerm : termOptions[0] ?? "";
  const allSections = useMemo(() => klass?.sections.map((s) => s.name) ?? [], [klass]);

  // the sheet of this class and exam, and which classes have one. Only the newest request may fill the page.
  const key = `${cls}|${term}`;
  const [loadedKey, setLoadedKey] = useState("");
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);
  const loading = !cls || !term || loadedKey !== key;
  useEffect(() => {
    if (!cls || !term) return;
    let live = true;
    Promise.all([
      apiRequest<{ status: string; sections: string[]; entries: Omit<Paper, "key">[] }>(`/exams/schedule/sheet?class=${encodeURIComponent(cls)}&term=${encodeURIComponent(term)}`),
      apiRequest<{ class: string; status: string }[]>(`/exams/schedule/office?term=${encodeURIComponent(term)}`),
    ]).then(([sheet, all]) => {
      if (!live) return;
      setStatus(sheet.status);
      setPapers(sheet.entries.map((e) => ({ ...e, key: newKey(), duration: String(e.duration || "180") })));
      setSections(sheet.sections.length ? sheet.sections : allSections);
      const by: Record<string, string> = {};
      for (const r of all) by[r.class] = r.status === "published" && by[r.class] !== "draft" ? "published" : "draft";
      setOverview(by);
      setDirty(false);
      setError(null);
      setLoadedKey(key);
    }).catch((e) => {
      if (!live) return;
      setError(e instanceof Error ? e.message : "Could not load the date sheet.");
      setLoadedKey(key);
    });
    return () => { live = false; };
  }, [cls, term, tick, key, allSections]);

  const set = (key: string, patch: Partial<Paper>) => { setPapers((p) => p.map((x) => (x.key === key ? { ...x, ...patch } : x))); setDirty(true); setNote(null); };
  const addFromClass = () => {
    const have = new Set(papers.map((p) => p.subject.trim().toLowerCase()));
    const subs = (klass?.subjects ?? []).map((s) => s.subject).filter((s) => s.type === "scholastic" && !have.has(s.name.toLowerCase())).map((s) => blank(s.name));
    if (!subs.length) { setNote("Every subject of this class is already on the sheet."); return; }
    setPapers((p) => [...p, ...subs]); setDirty(true);
  };

  // problems the office can fix before saving
  const problems = useMemo(() => {
    const out = new Map<string, string>();
    const byDay = new Map<string, Paper[]>();
    const seen = new Map<string, string>();
    for (const p of papers) {
      if (!p.subject.trim()) out.set(p.key, "Add the subject.");
      else if (seen.has(p.subject.trim().toLowerCase())) out.set(p.key, "This subject is on the sheet twice.");
      else seen.set(p.subject.trim().toLowerCase(), p.key);
      if (!p.examDate) out.set(p.key, out.get(p.key) ?? "Choose a date.");
      else (byDay.get(p.examDate) ?? byDay.set(p.examDate, []).get(p.examDate)!).push(p);
    }
    for (const list of byDay.values()) {
      const sorted = [...list].sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
      for (let i = 1; i < sorted.length; i++) {
        if (toMin(sorted[i].startTime) < toMin(sorted[i - 1].startTime) + Number(sorted[i - 1].duration)) out.set(sorted[i].key, `Overlaps ${sorted[i - 1].subject || "the paper before it"}.`);
      }
    }
    return out;
  }, [papers]);

  const body = () => ({
    term, class: cls, sections,
    entries: papers.map((p) => ({ subject: p.subject.trim(), examDate: p.examDate, startTime: p.startTime, duration: Number(p.duration), hall: p.hall.trim(), invigilatorId: p.invigilatorId || null })),
  });
  const save = async (): Promise<boolean> => {
    if (problems.size) { setError("Fix the marked papers first."); return false; }
    setBusy("save"); setError(null); setNote(null);
    try {
      await apiRequest("/exams/schedule/sheet", { method: "PUT", body: JSON.stringify(body()) });
      reload(); setNote("Saved. Parents and teachers see it only after you publish."); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); return false; } finally { setBusy(null); }
  };
  const publish = async () => {
    setConfirm(null);
    if (dirty && !(await save())) return;
    setBusy("publish"); setError(null);
    try {
      const r = await apiRequest<{ published: number; notified: number }>("/exams/schedule/publish", { method: "POST", body: JSON.stringify({ term, class: cls, sections }) });
      reload(); setNote(`Published. ${r.notified} parents and teachers were notified.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not publish."); } finally { setBusy(null); }
  };
  const remove = async () => {
    setConfirm(null); setBusy("remove"); setError(null);
    try { await apiRequest(`/exams/schedule/sheet?class=${encodeURIComponent(cls)}&term=${encodeURIComponent(term)}`, { method: "DELETE" }); reload(); setNote("The date sheet was removed."); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not remove."); } finally { setBusy(null); }
  };

  const sorted = [...papers].filter((p) => p.examDate && p.subject).sort((a, b) => (a.examDate + a.startTime).localeCompare(b.examDate + b.startTime));
  const statusChip = status === "published" ? "Published" : status === "none" ? "Not started" : status === "partly published" ? "Partly published" : "Draft";

  return (
    <PageSection card eyebrow="Exams" title="Exam Timetable" description="Build the date sheet for a class, save it as a draft, and publish it when it is final. Publishing tells the parents and teachers.">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3 border-b border-[var(--fg-line)] pb-4">
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-600">
            Exam
            <select aria-label="Exam" value={term} onChange={(e) => { setTerm(e.target.value); setNote(null); setError(null); }} className={`${inputCls} w-44`}>
              {termOptions.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-600">
            Class
            <select aria-label="Class" value={cls} onChange={(e) => { setCls(e.target.value); setNote(null); setError(null); }} className={`${inputCls} w-44`}>
              {classes.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <div className="flex flex-col gap-1 text-[12px] font-semibold text-slate-600">
            Applies to sections
            <div className="flex gap-1.5">
              {allSections.map((s) => {
                const on = sections.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => { setSections((x) => (on ? x.filter((y) => y !== s) : [...x, s])); setDirty(true); }}
                    className={`h-9 min-w-9 rounded-lg border px-2.5 text-[13px] font-semibold ${on ? "border-[var(--fg-ink)] bg-[var(--fg-ink)] text-white" : "border-[var(--fg-line)] bg-white text-slate-600"}`}>{s}</button>
                );
              })}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${status === "published" ? "bg-[var(--fg-ink)] text-white" : "border border-dashed border-slate-300 text-slate-600"}`}>{statusChip}</span>
            <button type="button" disabled={busy !== null || !dirty} onClick={() => void save()} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{busy === "save" ? "Saving…" : "Save draft"}</button>
            <button type="button" disabled={busy !== null || papers.length === 0 || (status === "published" && !dirty)} onClick={() => setConfirm("publish")} className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50">{busy === "publish" ? "Publishing…" : status === "published" && dirty ? "Save and tell them" : "Publish"}</button>
          </div>
        </div>

        {/* which classes already have a sheet for this exam */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] font-semibold text-slate-600">Date sheets for {term}:</span>
          {classes.map((c) => (
            <button key={c.code} type="button" onClick={() => { setCls(c.code); setNote(null); setError(null); }} aria-label={`${c.name}: ${overview[c.code] ?? "no date sheet yet"}`}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium ${c.code === cls ? "border-[var(--fg-ink)] text-[var(--fg-ink)]" : "border-[var(--fg-line)] text-slate-600"}`}>
              <span className={`h-2 w-2 rounded-full ${overview[c.code] === "published" ? "bg-[var(--fg-ink)]" : overview[c.code] === "draft" ? "border border-[var(--fg-ink)] bg-white" : "bg-slate-200"}`} />
              {c.name.replace(/^Grade /, "")}
            </button>
          ))}
          <span className="ml-2 text-[11.5px] text-slate-500">● published &nbsp;○ draft &nbsp;· none</span>
        </div>

        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] font-medium text-red-700">{error}</p> : null}
        {note ? <p className="rounded-lg bg-[var(--fg-soft)] px-3 py-2 text-[13px] font-medium text-[var(--fg-ink)]">{note}</p> : null}
        {loading ? <ResourceLoading label="date sheet" /> : (
          <>
            <div className="overflow-x-auto rounded-xl border border-[var(--fg-line)]">
              <table className="w-full min-w-[920px] text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--fg-line)] bg-[#F6F7F9] text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600">
                    <th className="px-3 py-2.5">Subject</th><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5">Starts</th>
                    <th className="px-3 py-2.5">Length</th><th className="px-3 py-2.5">Ends</th><th className="px-3 py-2.5">Room</th><th className="px-3 py-2.5">Invigilator</th><th className="w-10 px-2 py-2.5"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {papers.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-600">No papers yet. Use <strong>Add the class subjects</strong> to start from this class&apos;s subject list, or add them one by one.</td></tr>
                  ) : papers.map((p) => (
                    <tr key={p.key} className="border-b border-[var(--fg-line)] last:border-b-0 align-top">
                      <td className="px-3 py-2">
                        <input aria-label="Subject" value={p.subject} onChange={(e) => set(p.key, { subject: e.target.value })} className={inputCls} />
                        {problems.get(p.key) ? <p className="mt-1 text-[11.5px] font-medium text-red-600">{problems.get(p.key)}</p> : null}
                      </td>
                      <td className="px-3 py-2"><input aria-label="Date" type="date" value={p.examDate} onChange={(e) => set(p.key, { examDate: e.target.value })} className={inputCls} /><span className="text-[11px] text-slate-500">{weekday(p.examDate)}</span></td>
                      <td className="px-3 py-2"><input aria-label="Start time" type="time" value={p.startTime} onChange={(e) => set(p.key, { startTime: e.target.value })} className={inputCls} /></td>
                      <td className="px-3 py-2">
                        <select aria-label="Length in minutes" value={p.duration} onChange={(e) => set(p.key, { duration: e.target.value })} className={inputCls}>
                          {[...new Set([...DURATIONS.map(String), p.duration])].sort((a, b) => Number(a) - Number(b)).map((d) => <option key={d} value={d}>{d} min</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-2 pt-4 text-slate-600">{Number.isFinite(toMin(p.startTime)) ? clock(toMin(p.startTime) + Number(p.duration)) : ""}</td>
                      <td className="px-3 py-2"><input aria-label="Room" value={p.hall} onChange={(e) => set(p.key, { hall: e.target.value })} placeholder="Room or hall" className={inputCls} /></td>
                      <td className="px-3 py-2">
                        <select aria-label="Invigilator" value={p.invigilatorId} onChange={(e) => set(p.key, { invigilatorId: e.target.value })} className={inputCls}>
                          <option value="">None yet</option>
                          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-2 pt-3"><button type="button" aria-label={`Remove ${p.subject || "this paper"}`} onClick={() => { setPapers((x) => x.filter((y) => y.key !== p.key)); setDirty(true); }} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600">×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={addFromClass} className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">Add the class subjects</button>
              <button type="button" onClick={() => { setPapers((p) => [...p, blank()]); setDirty(true); }} className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">Add a paper</button>
              {papers.length > 0 ? <button type="button" onClick={() => setConfirm("remove")} className="ml-auto h-9 rounded-lg px-3 text-[13px] font-semibold text-red-600 hover:bg-red-50">Remove this date sheet</button> : null}
            </div>

            {sorted.length > 0 ? (
              <div className="rounded-xl border border-[var(--fg-line)] bg-[#F9FAFB] p-4">
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-600">What parents will see</p>
                <ul className="divide-y divide-[var(--fg-line)]">
                  {sorted.map((p) => (
                    <li key={p.key} className="flex items-center gap-4 py-2 text-[13px]">
                      <span className="w-28 shrink-0 font-semibold text-[var(--fg-ink)]">{weekday(p.examDate)}, {formatDate(p.examDate)}</span>
                      <span className="flex-1 font-semibold text-[var(--fg-ink)]">{p.subject}</span>
                      <span className="text-slate-600">{p.startTime}{Number.isFinite(toMin(p.startTime)) ? ` – ${clock(toMin(p.startTime) + Number(p.duration))}` : ""}</span>
                      <span className="w-24 text-right text-slate-600">{p.hall}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>

      <ConfirmDialog open={confirm === "publish"} title={`Publish the ${term} timetable for ${klass?.name ?? "this class"}?`} confirmLabel="Publish and notify" onConfirm={publish} onClose={() => setConfirm(null)}>
        Parents and pupils of {klass?.name ?? "the class"}, its teachers, the wing coordinator and the invigilators get a notification straight away.
      </ConfirmDialog>
      <ConfirmDialog open={confirm === "remove"} title="Remove this date sheet?" confirmLabel="Remove" destructive onConfirm={remove} onClose={() => setConfirm(null)}>
        All papers of {klass?.name ?? "this class"} for {term} are deleted, including the ones already published.
      </ConfirmDialog>
    </PageSection>
  );
}

/* ───────────────────────── teachers and everyone else: read ───────────────────────── */

function Reader() {
  const [rows, setRows] = useState<Mine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { apiRequest<Mine[]>("/exams/schedule/mine").then(setRows).catch((e) => setError(e.message)); }, []);
  const today = new Date().toISOString().slice(0, 10);
  const groups = useMemo(() => {
    const m = new Map<string, Mine[]>();
    for (const r of rows ?? []) (m.get(`${r.term}|${r.class}`) ?? m.set(`${r.term}|${r.class}`, []).get(`${r.term}|${r.class}`)!).push(r);
    return [...m.entries()];
  }, [rows]);
  return (
    <PageSection card eyebrow="Exams" title="Exam Timetable" description="The date sheets of the classes you take, and the papers you are invigilating.">
      {error ? <ResourceError label="exam timetable" message={error} /> : rows === null ? <ResourceLoading label="exam timetable" /> : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-12 text-center text-[13px] text-slate-600">No exam timetable has been published for your classes yet.</p>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map(([key, list]) => {
            const [term, cls] = key.split("|");
            const bySubject = new Map<string, Mine[]>();
            for (const r of list) (bySubject.get(r.subject) ?? bySubject.set(r.subject, []).get(r.subject)!).push(r);
            return (
              <div key={key} className="rounded-xl border border-[var(--fg-line)]">
                <p className="border-b border-[var(--fg-line)] bg-[#F6F7F9] px-4 py-2.5 text-[13px] font-bold text-[var(--fg-ink)]">{term} · Grade {cls}</p>
                <ul className="divide-y divide-[var(--fg-line)]">
                  {[...bySubject.values()].sort((a, b) => (a[0].examDate + a[0].startTime).localeCompare(b[0].examDate + b[0].startTime)).map((g) => {
                    const r = g[0];
                    const past = r.examDate < today;
                    return (
                      <li key={r.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[13px] ${past ? "opacity-60" : ""}`}>
                        <span className="w-32 shrink-0 font-semibold text-[var(--fg-ink)]">{weekday(r.examDate)}, {formatDate(r.examDate)}</span>
                        <span className="min-w-32 flex-1 font-semibold text-[var(--fg-ink)]">{r.subject} <span className="font-normal text-slate-600">· {g.map((x) => x.section).join(", ")}</span></span>
                        <span className="text-slate-600">{r.startTime}{r.duration ? ` – ${clock(toMin(r.startTime) + Number(r.duration))}` : ""}</span>
                        {r.hall ? <span className="text-slate-600">{r.hall}</span> : null}
                        {g.some((x) => x.invigilating) ? <span className="rounded-full bg-[var(--fg-ink)] px-2.5 py-0.5 text-[11.5px] font-semibold text-white">You are invigilating</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </PageSection>
  );
}
