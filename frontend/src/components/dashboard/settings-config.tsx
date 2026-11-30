"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api-client";

type Section = "security" | "facultyAccess" | "notifications";
type Field =
  | { key: string; label: string; hint: string; kind: "toggle" }
  | { key: string; label: string; hint: string; kind: "number"; min: number; max: number; unit: string }
  | { key: string; label: string; hint: string; kind: "time" };

const SECTIONS: Record<Section, { title: string; intro: string; fields: Field[] }> = {
  security: {
    title: "Security & Access",
    intro: "Sign-in rules. They apply to every account, on the web and in the app.",
    fields: [
      { key: "minPasswordLength", label: "Minimum password length", hint: "Applies when a password is set or changed.", kind: "number", min: 6, max: 32, unit: "characters" },
      { key: "requireComplexPassword", label: "Require upper case, lower case and a digit", hint: "Stricter passwords for staff and parents.", kind: "toggle" },
      { key: "maxFailedLogins", label: "Failed sign-ins before lock-out", hint: "The account is locked after this many wrong passwords in a row.", kind: "number", min: 3, max: 20, unit: "tries" },
      { key: "lockoutMinutes", label: "Lock-out time", hint: "How long a locked account waits before trying again.", kind: "number", min: 1, max: 1440, unit: "minutes" },
      { key: "idleTimeoutMinutes", label: "Sign out after inactivity", hint: "A phone or browser is signed out after this long without use.", kind: "number", min: 5, max: 10080, unit: "minutes" },
      { key: "maxActiveDevices", label: "Devices per account", hint: "The oldest device is signed out when a new one signs in beyond this.", kind: "number", min: 1, max: 20, unit: "devices" },
    ],
  },
  facultyAccess: {
    title: "Faculty Access",
    intro: "What teachers may do. Admin and the leadership are never limited by these.",
    fields: [
      { key: "markAttendance", label: "Mark attendance", hint: "Teachers can mark pupil attendance for their classes.", kind: "toggle" },
      { key: "postHomework", label: "Post homework", hint: "Teachers can post homework.", kind: "toggle" },
      { key: "enterMarks", label: "Enter exam marks", hint: "Teachers can enter and submit marks. The office still reviews and publishes them.", kind: "toggle" },
      { key: "manageTimetable", label: "Edit the timetable", hint: "Teachers can change timetable periods.", kind: "toggle" },
      { key: "requestSubstitutions", label: "Request substitutions", hint: "Teachers can ask for a cover teacher.", kind: "toggle" },
    ],
  },
  notifications: {
    title: "Notifications",
    intro: "Which alerts the app sends, and when it stays quiet.",
    fields: [
      { key: "pushEnabled", label: "Push notifications", hint: "Master switch for phone alerts.", kind: "toggle" },
      { key: "notifyLeave", label: "Leave requests", hint: "Alert the office about new leave applications and tell parents the answer.", kind: "toggle" },
      { key: "notifyChat", label: "Chat messages", hint: "Alert members when someone posts in a conversation.", kind: "toggle" },
      { key: "notifyAnnouncements", label: "Announcements", hint: "Alert parents and staff about new announcements.", kind: "toggle" },
      { key: "quietHoursEnabled", label: "Quiet hours", hint: "No phone alerts between the two times below.", kind: "toggle" },
      { key: "quietStart", label: "Quiet from", hint: "", kind: "time" },
      { key: "quietEnd", label: "Quiet until", hint: "", kind: "time" },
    ],
  },
};

/** One Settings tab backed by PATCH /settings/config/:section. Reads what is stored, saves only what the server accepts. */
export function ConfigPanel({ section, canEdit }: { section: Section; canEdit: boolean }) {
  const def = SECTIONS[section];
  const [values, setValues] = useState<Record<string, unknown> | null>(null);
  const [saved, setSaved] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedFor, setLoadedFor] = useState<Section | null>(null);

  useEffect(() => {
    setValues(null); setError(null); setNote(null);
    apiRequest<{ config: Record<string, Record<string, unknown>> }>("/settings")
      .then((d: { config: Record<string, Record<string, unknown>> }) => { setValues({ ...d.config[section] }); setSaved({ ...d.config[section] }); setLoadedFor(section); })
      .catch(() => setError("Could not load these settings from the server."));
  }, [section]);

  const dirty = values !== null && saved !== null && JSON.stringify(values) !== JSON.stringify(saved);
  const set = (key: string, v: unknown) => { setValues((p) => ({ ...(p ?? {}), [key]: v })); setNote(null); };

  const save = async () => {
    if (!values) return;
    if (!canEdit) { setError("Only administrators can change these settings."); return; }
    setBusy(true); setError(null); setNote(null);
    try {
      const r = await apiRequest<{ config: Record<string, unknown>; changed?: string[] }>(`/settings/config/${section}`, { method: "PATCH", body: JSON.stringify(values) });
      const next = { ...(r.config ?? values) } as Record<string, unknown>;
      setValues(next); setSaved(next);
      setNote("Saved. The change applies from the next request.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">{def.title}</h2>
        <p className="text-[12.5px] text-slate-500">{def.intro}</p>
      </div>

      {!values && !error ? <p className="text-[13px] text-slate-500">Loading.</p> : null}

      {values ? (
        <div className="space-y-2.5">
          {def.fields.map((f) => (
            <div key={f.key} className="flex items-center justify-between gap-4 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] px-4 py-3">
              <div className="min-w-0">
                <h4 className="text-[13px] font-semibold text-[var(--fg-ink)]">{f.label}</h4>
                {f.hint ? <p className="mt-0.5 text-[12.5px] text-slate-500">{f.hint}</p> : null}
              </div>
              {f.kind === "toggle" ? (
                <button
                  type="button" role="switch" aria-checked={Boolean(values[f.key])} aria-label={f.label} disabled={!canEdit}
                  onClick={() => set(f.key, !values[f.key])}
                  className={`flex h-6 w-10 shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-60 ${values[f.key] ? "bg-[var(--fg-ink)]" : "bg-slate-300"}`}
                >
                  <span className={`h-4 w-4 rounded-full bg-white transition-transform ${values[f.key] ? "translate-x-4" : ""}`} />
                </button>
              ) : f.kind === "number" ? (
                <label className="flex shrink-0 items-center gap-2 text-[12px] text-slate-500">
                  <input
                    type="number" min={f.min} max={f.max} disabled={!canEdit} aria-label={f.label}
                    value={String(values[f.key] ?? "")}
                    onChange={(e) => set(f.key, e.target.value === "" ? "" : Number(e.target.value))}
                    className="h-[34px] w-24 rounded-lg border border-[var(--fg-line)] bg-white px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                  />
                  {f.unit}
                </label>
              ) : (
                <input
                  type="time" disabled={!canEdit} aria-label={f.label} value={String(values[f.key] ?? "")}
                  onChange={(e) => set(f.key, e.target.value)}
                  className="h-[34px] shrink-0 rounded-lg border border-[var(--fg-line)] bg-white px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                />
              )}
            </div>
          ))}
        </div>
      ) : null}

      {error ? <p role="alert" className="text-[12.5px] font-medium text-red-600">{error}</p> : null}
      {note ? <p className="text-[12.5px] font-medium text-slate-600">{note}</p> : null}

      {values ? (
        <div className="flex justify-end border-t border-[var(--fg-line)] pt-4">
          <button
            type="button" onClick={save} disabled={busy || !dirty || !canEdit}
            className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Saving." : `Save ${def.title.toLowerCase()}`}
          </button>
        </div>
      ) : null}
    </div>
  );
}
