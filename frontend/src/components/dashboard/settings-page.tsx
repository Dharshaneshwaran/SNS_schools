"use client";

import { ConfigPanel } from "./settings-config";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2,
  ShieldCheck,
  BellRing,
  Database,
  Palette,
  Save,
  CheckCircle2,
  AlertCircle,
  GraduationCap as GraduationCapLucide,
  RotateCcw,
  ArrowRight,
  CheckCheck,
  AlertTriangle
} from "lucide-react";
import { PageSection } from "./page-section";
import {
  UserGear,
  Users,
  ChalkboardTeacher,
  UserPlus,
  ShieldCheck as ShieldCheckIcon,
  Calendar,
  Bell,
  FileText,
  GraduationCap,
} from "@phosphor-icons/react";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";

const TABS = [
  { id: "general", label: "General", icon: Building2, desc: "Institution & academic info" },
  { id: "security", label: "Security", icon: ShieldCheck, desc: "Authentication & access" },
  { id: "faculty", label: "Faculty Access", icon: UserGear, desc: "Teacher portal permissions" },
  { id: "notifications", label: "Notifications", icon: BellRing, desc: "Alerts & messaging" },
    { id: "data", label: "Data Management", icon: Database, desc: "Backups & exports" },
  { id: "academic", label: "Academic Session", icon: GraduationCapLucide, desc: "Promotion & year-end" }
];

export function SettingsPage() {
  const { session } = useAuth();
  // Institution settings are written by admin only (backend PATCH /settings).
  const canManageSettings =
    session?.user.role === "admin" ||
    session?.user.role === "leader" ||
    session?.user.role === "principal" ||
    session?.user.role === "coordinator";
  const [activeTab, setActiveTab] = useState("general");
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [generalState, setGeneralState] = useState({
    institutionName: "SNS Academy",
    academicYear: "2026-2027",
    timezone: "Asia/Kolkata",
    contactEmail: "",
    contactPhone: "",
    address: "",
    affiliationNo: "",
    schoolCode: "",
    website: "",
    established: "",
  });

  // Load settings from backend on mount
  useEffect(() => {
    apiRequest<{ institution: Record<string, string> }>("/settings")
      .then((data) => {
        const inst = data.institution;
        setGeneralState({
          institutionName: inst.name ?? "SNS Academy",
          academicYear: inst.academicYear ?? "2026-2027",
          timezone: inst.timezone ?? "Asia/Kolkata",
          contactEmail: inst.contactEmail ?? "",
          contactPhone: inst.contactPhone ?? "",
          address: inst.address ?? "",
          affiliationNo: inst.affiliationNo ?? "",
          schoolCode: inst.schoolCode ?? "",
          website: inst.website ?? "",
          established: inst.established ?? "",
        });
      })
      .catch(() => setLoadError("Could not load settings from server."));
  }, []);

  // ─── Promotion state ─────────────────────────────────────────
  const [promoPreview, setPromoPreview] = useState<any>(null);
  const [promoHistory, setPromoHistory] = useState<any[]>([]);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoStatuses, setPromoStatuses] = useState<Record<string, string>>({});
  const [promoConfirm, setPromoConfirm] = useState(false);
  const [promoResult, setPromoResult] = useState<any>(null);
  const [newAcademicYear, setNewAcademicYear] = useState("");

  const loadPromoPreview = async () => {
    setPromoLoading(true);
    try {
      const [preview, history] = await Promise.all([
        apiRequest<any>("/settings/promotion-preview"),
        apiRequest<any[]>("/settings/promotion-history"),
      ]);
      setPromoPreview(preview);
      setPromoHistory(history);
      // Default all students to 'promoted'
      const defaults: Record<string, string> = {};
      preview.classGroups?.forEach((g: any) => {
        g.students?.forEach((s: any) => { defaults[s.profileId] = 'promoted'; });
      });
      setPromoStatuses(defaults);
      // Auto-calculate next academic year
      const yr = preview.currentAcademicYear || '2026-2027';
      const [start] = yr.split('-').map(Number);
      setNewAcademicYear(`${start + 1}-${start + 2}`);
    } catch { /* silently fail */ }
    finally { setPromoLoading(false); }
  };

  useEffect(() => { if (activeTab === 'academic') loadPromoPreview(); }, [activeTab]);

  const executePromotion = async () => {
    if (!promoPreview) return;
    setPromoLoading(true);
    try {
      const allStudents = promoPreview.classGroups.flatMap((g: any) =>
        g.students.map((s: any) => ({
          profileId: s.profileId,
          studentId: s.studentId,
          studentName: s.name,
          fromClass: s.currentClass,
          fromSection: s.currentSection,
          toClass: g.toClass,
          toSection: g.toSection,
          status: promoStatuses[s.profileId] || 'promoted',
        }))
      );
      const res = await apiRequest<any>("/settings/promote", {
        method: "POST",
        body: JSON.stringify({
          fromAcademicYear: promoPreview.currentAcademicYear,
          toAcademicYear: newAcademicYear,
          students: allStudents,
        }),
      });
      setPromoResult(res);
      setPromoConfirm(false);
      loadPromoPreview();
    } catch { setPromoResult({ message: 'Promotion failed. Please try again.' }); }
    finally { setPromoLoading(false); }
  };

  const rollbackBatch = async (batchId: string) => {
    setPromoLoading(true);
    try {
      await apiRequest("/settings/promote-rollback", {
        method: "POST",
        body: JSON.stringify({ batchId }),
      });
      loadPromoPreview();
    } catch { /* fail silently */ }
    finally { setPromoLoading(false); }
  };

  const handleSave = async () => {
    if (activeTab !== "general") {
      // These tabs are not wired to the server yet. Say so instead of pretending to save.
      setLoadError("This tab is not connected yet, so nothing was saved. Only General settings can be saved right now.");
      return;
    }
    if (!canManageSettings) {
      setLoadError("Only administrators can change institution settings.");
      return;
    }
    setIsSaving(true);
    try {
      await apiRequest("/settings", {
        method: "PATCH",
        body: JSON.stringify({
          name: generalState.institutionName,
          academicYear: generalState.academicYear,
          timezone: generalState.timezone,
          contactEmail: generalState.contactEmail,
          contactPhone: generalState.contactPhone,
          address: generalState.address,
        affiliationNo: generalState.affiliationNo,
        schoolCode: generalState.schoolCode,
        website: generalState.website,
        established: generalState.established,
        }),
      });
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } catch {
      setLoadError("Failed to save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageSection card
      eyebrow="System Administration"
      title="Settings"
      description="Manage institution configurations, security protocols, and system-wide preferences."
    >
      <div className="flex flex-col xl:flex-row gap-4">
        
        {/* Settings Navigation Sidebar */}
        <div className="w-full xl:w-72 shrink-0 space-y-1.5">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-start gap-3 px-3.5 py-3 rounded-xl transition-colors text-left group ${
                activeTab === tab.id 
                  ? "bg-[var(--fg-soft)] border border-slate-200" 
                  : "border border-dashed border-slate-300 hover:bg-slate-50"
              }`}
            >
              <div className={`p-2 rounded-lg transition-colors ${
                activeTab === tab.id ? "bg-[var(--fg-ink)] text-white" : "bg-[#F6F7F9] text-slate-600"
              }`}>
                <tab.icon size={16} strokeWidth={2} />
              </div>
              <div>
                <h3 className={`text-[13px] font-semibold ${activeTab === tab.id ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>
                  {tab.label}
                </h3>
                <p className="text-[11.5px] text-slate-600 mt-0.5">{tab.desc}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Settings Content Area */}
        <div className="flex-1">
          <div className="bg-white rounded-2xl border border-[var(--fg-line)] p-5 relative overflow-hidden">
            
            <AnimatePresence mode="wait">
              {activeTab === "general" && (
                <motion.div
                  key="general"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4">
                    <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Institution Profile</h2>
                    <p className="text-[12.5px] text-slate-600">Update the core details of your educational institution.</p>
                  </div>

                  {loadError && (
                    <div className="mb-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-100 text-[13px] font-medium text-red-600 flex items-center gap-2">
                      <AlertCircle size={16} /> {loadError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Institution Name</label>
                      <input aria-label="Institution Name"
                        type="text"
                        value={generalState.institutionName}
                        onChange={e => setGeneralState({...generalState, institutionName: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Academic Year</label>
                      <select
                        value={generalState.academicYear} aria-label="Academic year"
                        onChange={e => setGeneralState({...generalState, academicYear: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)] appearance-none cursor-pointer"
                      >
                        <option>2024-2025</option>
                        <option>2025-2026</option>
                        <option>2026-2027</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Timezone</label>
                      <input aria-label="Timezone"
                        type="text"
                        value={generalState.timezone}
                        onChange={e => setGeneralState({...generalState, timezone: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Contact Email</label>
                      <input aria-label="Contact Email"
                        type="email"
                        value={generalState.contactEmail}
                        onChange={e => setGeneralState({...generalState, contactEmail: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Contact Phone</label>
                      <input aria-label="Contact Phone"
                        type="tel"
                        value={generalState.contactPhone}
                        onChange={e => setGeneralState({...generalState, contactPhone: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                      />
                    </div>
                    {([
                      ["affiliationNo", "CBSE Affiliation No."],
                      ["schoolCode", "School Code"],
                      ["website", "Website"],
                      ["established", "Established (year)"],
                    ] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <label className="text-xs font-medium text-slate-600">{label}</label>
                        <input aria-label={label}
                          type="text"
                          value={generalState[key]}
                          onChange={e => setGeneralState({...generalState, [key]: e.target.value})}
                          className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                        />
                      </div>
                    ))}
                    <div className="space-y-1 md:col-span-2">
                      <label className="text-xs font-medium text-slate-600">Address</label>
                      <input aria-label="Address"
                        type="text"
                        value={generalState.address}
                        onChange={e => setGeneralState({...generalState, address: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-ink)]"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "security" && <ConfigPanel key="security" section="security" canEdit={canManageSettings} />}
              {activeTab === "faculty" && <ConfigPanel key="facultyAccess" section="facultyAccess" canEdit={canManageSettings} />}
              {activeTab === "notifications" && <ConfigPanel key="notifications" section="notifications" canEdit={canManageSettings} />}

              {activeTab === "data" && (
                <motion.div
                  key="placeholder-data"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="py-16 flex flex-col items-center justify-center text-center"
                >
                  <div className="w-16 h-16 rounded-full bg-[#F6F7F9] border border-dashed border-slate-300 flex items-center justify-center text-slate-500 mb-4">
                    <Database size={26} />
                  </div>
                  <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Database Management</h2>
                  <p className="text-[12.5px] text-slate-600 max-w-sm">
                    This module is currently being provisioned for your tenant. Advanced data settings will be available shortly.
                  </p>
                </motion.div>
              )}

              {activeTab === "academic" && (
                <motion.div
                  key="academic"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4">
                    <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Academic Session & Promotion</h2>
                    <p className="text-[12.5px] text-slate-600">Promote students to the next class at the end of the academic year. Student IDs remain permanent.</p>
                  </div>

                  {promoResult && (
                    <div className={`px-4 py-3 rounded-xl border flex items-center gap-3 mb-4 ${
                      promoResult.summary ? 'bg-[var(--fg-soft)] border-slate-200 text-[var(--fg-ink)]' : 'bg-red-50 border-red-100 text-red-700'
                    }`}>
                      {promoResult.summary ? <CheckCheck size={20} /> : <AlertCircle size={20} />}
                      <div>
                        <p className="font-semibold text-[13px]">{promoResult.message}</p>
                        {promoResult.summary && (
                          <p className="text-xs mt-1 opacity-80">
                            Promoted: {promoResult.summary.promoted} · Failed: {promoResult.summary.failed} · Transferred: {promoResult.summary.transferred} · Graduated: {promoResult.summary.graduated}
                          </p>
                        )}
                      </div>
                      <button onClick={() => setPromoResult(null)} className="ml-auto text-xs font-bold opacity-50 hover:opacity-100">✕</button>
                    </div>
                  )}

                  {/* Current Session Card */}
                  <div className="flex flex-col md:flex-row gap-3">
                    <div className="flex-1 p-4 rounded-xl bg-[var(--fg-soft)] border border-slate-200">
                      <p className="text-[10.5px] font-semibold text-[var(--fg-ink)] uppercase tracking-[0.08em] mb-1.5">Current Academic Year</p>
                      <p className="text-[26px] leading-8 font-bold text-[var(--fg-ink)]">{promoPreview?.currentAcademicYear || generalState.academicYear}</p>
                      <p className="text-xs text-slate-600 mt-1">{promoPreview?.totalStudents || 0} active students</p>
                    </div>
                    <div className="flex items-center justify-center">
                      <ArrowRight size={22} className="text-slate-300" />
                    </div>
                    <div className="flex-1 p-4 rounded-xl bg-[#F6F7F9] border border-[var(--fg-line)]">
                      <p className="text-[10.5px] font-semibold text-slate-600 uppercase tracking-[0.08em] mb-1.5">New Academic Year</p>
                      <input
                        type="text"
                        value={newAcademicYear} aria-label="New academic year"
                        onChange={e => setNewAcademicYear(e.target.value)}
                        className="text-[26px] leading-8 font-bold text-[var(--fg-ink)] bg-transparent outline-none w-full"
                        placeholder="2027-2028"
                      />
                    </div>
                  </div>

                  {/* Promotion Preview Table */}
                  {promoLoading ? (
                    <div className="py-16 text-center">
                      <div className="w-8 h-8 border-[3px] border-[var(--fg-ink)] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                      <p className="text-[13px] text-slate-600">Loading student data...</p>
                    </div>
                  ) : promoPreview?.classGroups?.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Promotion Preview</h3>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              const all: Record<string, string> = {};
                              promoPreview.classGroups.forEach((g: any) => g.students.forEach((s: any) => { all[s.profileId] = 'promoted'; }));
                              setPromoStatuses(all);
                            }}
                            className="h-8 px-3.5 bg-[var(--fg-ink)] text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center gap-2"
                          >
                            <CheckCheck size={14} /> Select All Promote
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-[var(--fg-line)]">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-[#F6F7F9] text-left border-b border-[var(--fg-line)]">
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-[0.08em]">Student ID</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-[0.08em]">Name</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-[0.08em]">From</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-[0.08em]">To</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-[0.08em]">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {promoPreview.classGroups.map((g: any) =>
                              g.students.map((s: any) => (
                                <tr key={s.profileId} className="border-b border-[var(--fg-line)] last:border-b-0 hover:bg-slate-50/50">
                                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">#{s.studentId.slice(0, 8)}</td>
                                  <td className="px-4 py-2.5 text-[13px] font-semibold text-[var(--fg-ink)]">{s.name}</td>
                                  <td className="px-4 py-2.5">
                                    <span className="px-2.5 py-0.5 border border-dashed border-slate-300 rounded-full text-xs font-semibold text-slate-600">{g.fromClass}-{g.fromSection}</span>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                      g.toClass === 'graduated' ? 'bg-[var(--fg-ink)] text-white' : 'bg-[var(--fg-soft)] text-[var(--fg-ink)]'
                                    }`}>{g.toClass === 'graduated' ? 'Graduated' : `${g.toClass}-${g.toSection}`}</span>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <select
                                      value={promoStatuses[s.profileId] || 'promoted'} aria-label={`Promotion status for ${s.name}`}
                                      onChange={e => setPromoStatuses({ ...promoStatuses, [s.profileId]: e.target.value })}
                                      className="h-8 bg-[#F6F7F9] border border-[var(--fg-line)] rounded-lg px-2.5 text-xs outline-none focus:border-[var(--fg-ink)] cursor-pointer"
                                    >
                                      <option value="promoted">✅ Promote</option>
                                      <option value="failed">🔁 Retain (Failed)</option>
                                      <option value="transferred">↗️ Transferred</option>
                                      <option value="discontinued">⛔ Discontinued</option>
                                    </select>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Execute Promotion */}
                      <div className="flex items-center justify-end gap-4 pt-4">
                        {!promoConfirm ? (
                          <button
                            onClick={() => setPromoConfirm(true)}
                            className="flex items-center gap-2 h-9 px-4 bg-[var(--fg-ink)] text-white rounded-lg font-semibold text-[13px] hover:bg-slate-800 transition-colors"
                          >
                            <GraduationCapLucide size={18} /> Execute Promotion
                          </button>
                        ) : (
                          <div className="flex items-center gap-3 px-4 py-3 bg-[var(--fg-soft)] border border-slate-200 rounded-xl">
                            <AlertTriangle size={20} className="text-[var(--fg-ink)] shrink-0" />
                            <div>
                              <p className="text-[13px] font-semibold text-[var(--fg-ink)]">Confirm promotion for {promoPreview.totalStudents} students?</p>
                              <p className="text-xs text-[var(--fg-ink)]">This can be reversed using the rollback feature below.</p>
                            </div>
                            <button onClick={executePromotion} disabled={promoLoading}
                              className="h-8 px-3.5 bg-[var(--fg-ink)] text-white rounded-lg text-xs font-semibold hover:bg-slate-800 shrink-0">
                              Yes, Promote
                            </button>
                            <button onClick={() => setPromoConfirm(false)}
                              className="h-8 px-3.5 border border-slate-200 bg-white text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 shrink-0">
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB]">
                      <GraduationCapLucide size={36} className="mx-auto text-slate-300 mb-3" />
                      <p className="text-[13px] font-semibold text-slate-600">No active students found to promote.</p>
                    </div>
                  )}

                  {/* Promotion History */}
                  {promoHistory.length > 0 && (
                    <div className="space-y-3 pt-4 border-t border-[var(--fg-line)]">
                      <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Promotion History</h3>
                      {promoHistory.map((batch: any) => (
                        <div key={batch.batchId} className={`px-4 py-3 rounded-xl border ${
                          batch.rolledBack ? 'border-[var(--fg-line)] bg-[#F6F7F9] opacity-60' : 'border-[var(--fg-line)] bg-white'
                        }`}>
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-[13px] font-semibold text-[var(--fg-ink)]">
                                {batch.fromAcademicYear} → {batch.toAcademicYear}
                                {batch.rolledBack && <span className="ml-2 text-xs bg-[var(--fg-ink)] text-white px-2.5 py-0.5 rounded-full font-semibold">Rolled Back</span>}
                              </p>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {new Date(batch.promotedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · 
                                {batch.totalStudents} students · 
                                {batch.promoted} promoted · {batch.failed} retained · {batch.graduated} graduated
                              </p>
                            </div>
                            {!batch.rolledBack && (
                              <button
                                onClick={() => rollbackBatch(batch.batchId)}
                                className="flex items-center gap-2 h-8 px-3.5 border border-rose-200 bg-white text-rose-600 rounded-lg text-xs font-semibold hover:bg-rose-50 transition-colors"
                              >
                                <RotateCcw size={14} /> Rollback
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {activeTab === "general" && (
            <div className="mt-6 pt-4 border-t border-[var(--fg-line)] flex items-center justify-between">
               {showSuccess ? (
                 <motion.div 
                   initial={{ opacity: 0, x: -10 }}
                   animate={{ opacity: 1, x: 0 }}
                   className="flex items-center gap-2 text-[var(--fg-ink)] text-[13px] font-semibold"
                 >
                   <CheckCircle2 size={18} />
                   <span>Settings saved successfully!</span>
                 </motion.div>
               ) : (
                 <div className="flex items-center gap-2 text-slate-600 text-[12.5px]">
                   <AlertCircle size={16} />
                   <span>Unsaved changes will be lost.</span>
                 </div>
               )}

               <button
                 onClick={handleSave}
                 disabled={isSaving || showSuccess}
                 className="flex items-center gap-2 h-9 px-4 bg-[var(--fg-ink)] hover:bg-slate-800 text-white text-[13px] font-semibold rounded-lg transition-colors disabled:opacity-50"
               >
                 {isSaving ? (
                   <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                 ) : (
                   <Save size={14} />
                 )}
                 {isSaving ? "Saving..." : "Save Settings"}
               </button>
             </div>
            )}

          </div>
        </div>
      </div>
    </PageSection>
  );
}
