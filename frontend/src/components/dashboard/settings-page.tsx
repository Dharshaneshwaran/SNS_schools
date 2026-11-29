"use client";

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
  XCircle,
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
  { id: "appearance", label: "Appearance", icon: Palette, desc: "Theme & branding" },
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

  const [securityState, setSecurityState] = useState({
    mfaEnabled: true,
    passwordExpiry: "90",
    sessionTimeout: "30",
    enforceStrongPass: true
  });

  const [notificationState, setNotificationState] = useState({
    emailAlerts: true,
    smsAlerts: true,
    attendanceNotify: true,
    feeReminders: true,
    examResults: false
  });

  const [facultyState, setFacultyState] = useState({
    canViewUsers: false,
    canManageStaff: false,
    canAccessAdmissions: false,
    canViewFinance: false,
    canEditTimetable: true,
    canBroadcastNotifications: true,
    canViewReports: true,
    canManageExams: false,
    canViewTransport: true,
  });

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
                  ? "bg-[var(--fg-orange-soft)] border border-orange-200" 
                  : "border border-dashed border-slate-300 hover:bg-slate-50"
              }`}
            >
              <div className={`p-2 rounded-lg transition-colors ${
                activeTab === tab.id ? "bg-[var(--fg-ink)] text-white" : "bg-[#F6F7F9] text-slate-500"
              }`}>
                <tab.icon size={16} strokeWidth={2} />
              </div>
              <div>
                <h3 className={`text-[13px] font-semibold ${activeTab === tab.id ? "text-[var(--fg-orange-deep)]" : "text-slate-600"}`}>
                  {tab.label}
                </h3>
                <p className="text-[11.5px] text-slate-500 mt-0.5">{tab.desc}</p>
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
                    <p className="text-[12.5px] text-slate-500">Update the core details of your educational institution.</p>
                  </div>

                  {loadError && (
                    <div className="mb-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-100 text-[13px] font-medium text-red-600 flex items-center gap-2">
                      <AlertCircle size={16} /> {loadError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Institution Name</label>
                      <input
                        type="text"
                        value={generalState.institutionName}
                        onChange={e => setGeneralState({...generalState, institutionName: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Academic Year</label>
                      <select
                        value={generalState.academicYear}
                        onChange={e => setGeneralState({...generalState, academicYear: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)] appearance-none cursor-pointer"
                      >
                        <option>2024-2025</option>
                        <option>2025-2026</option>
                        <option>2026-2027</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Timezone</label>
                      <input
                        type="text"
                        value={generalState.timezone}
                        onChange={e => setGeneralState({...generalState, timezone: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Contact Email</label>
                      <input
                        type="email"
                        value={generalState.contactEmail}
                        onChange={e => setGeneralState({...generalState, contactEmail: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">Contact Phone</label>
                      <input
                        type="tel"
                        value={generalState.contactPhone}
                        onChange={e => setGeneralState({...generalState, contactPhone: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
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
                        <input
                          type="text"
                          value={generalState[key]}
                          onChange={e => setGeneralState({...generalState, [key]: e.target.value})}
                          className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                        />
                      </div>
                    ))}
                    <div className="space-y-1 md:col-span-2">
                      <label className="text-xs font-medium text-slate-600">Address</label>
                      <input
                        type="text"
                        value={generalState.address}
                        onChange={e => setGeneralState({...generalState, address: e.target.value})}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "security" && (
                <motion.div
                  key="security"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4 flex items-start justify-between">
                    <div>
                      <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Security & Access</h2>
                      <p className="text-[12.5px] text-slate-500">Configure multi-factor authentication and password policies.</p>
                    </div>
                    <div className="p-2 bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] rounded-lg">
                      <ShieldCheck size={20} />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {/* Toggle Item */}
                    <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] transition-colors">
                      <div>
                        <h4 className="text-[13px] font-semibold text-[var(--fg-ink)]">Multi-Factor Authentication (MFA)</h4>
                        <p className="text-[12.5px] text-slate-500 mt-0.5">Require MFA for all administrative staff accounts.</p>
                      </div>
                      <button 
                        onClick={() => setSecurityState({...securityState, mfaEnabled: !securityState.mfaEnabled})}
                        className={`w-10 h-6 shrink-0 rounded-full flex items-center p-1 transition-colors ${securityState.mfaEnabled ? "bg-[var(--fg-orange)]" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transform transition-transform ${securityState.mfaEnabled ? "translate-x-4" : ""}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] transition-colors">
                      <div>
                        <h4 className="text-[13px] font-semibold text-[var(--fg-ink)]">Enforce Strong Passwords</h4>
                        <p className="text-[12.5px] text-slate-500 mt-0.5">Require 12+ chars, numbers, and special symbols.</p>
                      </div>
                      <button 
                        onClick={() => setSecurityState({...securityState, enforceStrongPass: !securityState.enforceStrongPass})}
                        className={`w-10 h-6 shrink-0 rounded-full flex items-center p-1 transition-colors ${securityState.enforceStrongPass ? "bg-[var(--fg-orange)]" : "bg-slate-300"}`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transform transition-transform ${securityState.enforceStrongPass ? "translate-x-4" : ""}`} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600">Password Expiry (Days)</label>
                        <input 
                          type="number" 
                          value={securityState.passwordExpiry}
                          onChange={e => setSecurityState({...securityState, passwordExpiry: e.target.value})}
                          className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600">Session Timeout (Mins)</label>
                        <input 
                          type="number" 
                          value={securityState.sessionTimeout}
                          onChange={e => setSecurityState({...securityState, sessionTimeout: e.target.value})}
                          className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-900 outline-none focus:border-[var(--fg-orange)]"
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "faculty" && (
                <motion.div
                  key="faculty"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4 flex items-start justify-between">
                    <div>
                      <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Faculty Access Control</h2>
                      <p className="text-[12.5px] text-slate-500">Define which modules are accessible globally to the Teacher role.</p>
                    </div>
                    <div className="p-2 bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] rounded-lg">
                      <UserGear size={20} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { id: "canViewUsers", title: "Users", icon: <Users size={24} weight="duotone" />, desc: "Directory Search" },
                      { id: "canManageStaff", title: "Staff", icon: <ChalkboardTeacher size={24} weight="duotone" />, desc: "Colleague Info" },
                      { id: "canAccessAdmissions", title: "Admission", icon: <UserPlus size={24} weight="duotone" />, desc: "Process Logs" },
                      { id: "canViewFinance", title: "Finance", icon: <ShieldCheckIcon size={24} weight="duotone" />, desc: "Fee Status" },
                      { id: "canEditTimetable", title: "Timetable", icon: <Calendar size={24} weight="duotone" />, desc: "Master Schedules" },
                      { id: "canBroadcastNotifications", title: "Broadcast", icon: <Bell size={24} weight="duotone" />, desc: "Push Alerts" },
                      { id: "canViewReports", title: "Reports", icon: <FileText size={24} weight="duotone" />, desc: "Academic Data" },
                      { id: "canManageExams", title: "Exams", icon: <GraduationCap size={24} weight="duotone" />, desc: "Marks & Control" },
                    ].map((item) => {
                      const isActive = (facultyState as any)[item.id];
                      return (
                        <button 
                          key={item.id}
                          onClick={() => setFacultyState({...facultyState, [item.id]: !isActive})}
                          className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-colors text-center group ${
                            isActive 
                              ? "border-orange-200 bg-[var(--fg-orange-soft)]" 
                              : "border-dashed border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className={`transition-colors ${isActive ? "text-[var(--fg-orange-deep)]" : "text-slate-500"}`}>
                            {item.icon}
                          </div>
                          <div>
                            <h4 className={`text-[13px] font-semibold transition-colors ${isActive ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>{item.title}</h4>
                            <p className="text-[10.5px] text-slate-500 mt-0.5">{item.desc}</p>
                          </div>
                          <div className={`mt-2 w-8 h-4 rounded-full transition-colors relative ${isActive ? "bg-[var(--fg-ink)]" : "bg-slate-200"}`}>
                            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${isActive ? "left-4.5" : "left-0.5"}`} />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="px-4 py-3 bg-[var(--fg-orange-soft)] rounded-xl border border-orange-200 flex items-center gap-3 mt-4">
                    <AlertCircle className="text-[var(--fg-orange-deep)] shrink-0" size={18} />
                    <p className="text-[12.5px] font-medium text-[var(--fg-orange-deep)] leading-relaxed">
                      Note: These are global overrides. Individual teacher permissions set in the Staff module will still apply.
                    </p>
                  </div>
                </motion.div>
              )}

              {activeTab === "notifications" && (
                <motion.div
                  key="notifications"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4">
                    <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Communication Preferences</h2>
                    <p className="text-[12.5px] text-slate-500">Control automated messaging and notification channels.</p>
                  </div>

                  <div className="space-y-3">
                    {[
                      { id: "emailAlerts", title: "Global Email Alerts", desc: "Allow system to send automated emails." },
                      { id: "smsAlerts", title: "Global SMS Alerts", desc: "Enable SMS gateways for critical updates." },
                      { id: "attendanceNotify", title: "Automated Attendance Alerts", desc: "Notify parents immediately if a student is marked absent." },
                      { id: "feeReminders", title: "Automated Fee Reminders", desc: "Send invoice reminders 7 days before due dates." },
                      { id: "examResults", title: "Publish Exam Results", desc: "Automatically notify students when grades are posted." },
                    ].map((item) => (
                      <div key={item.id} className="flex items-center justify-between px-4 py-3 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9]">
                        <div>
                          <h4 className="text-[13px] font-semibold text-[var(--fg-ink)]">{item.title}</h4>
                          <p className="text-[12.5px] text-slate-500 mt-0.5">{item.desc}</p>
                        </div>
                        <button 
                          onClick={() => setNotificationState({...notificationState, [item.id]: !(notificationState as any)[item.id]})}
                          className={`w-10 h-6 shrink-0 rounded-full flex items-center p-1 transition-colors ${(notificationState as any)[item.id] ? "bg-[var(--fg-orange)]" : "bg-slate-300"}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transform transition-transform ${(notificationState as any)[item.id] ? "translate-x-4" : ""}`} />
                        </button>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {activeTab === "appearance" && (
                <motion.div
                  key="appearance"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-5"
                >
                  <div className="mb-4">
                    <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Interface Customization</h2>
                    <p className="text-[12.5px] text-slate-500">Choose between our signature dashboard layouts.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[
                      { id: "classic", name: "Classic ERP", desc: "The balanced, card-based interface with orange accents.", img: "/images/themes/classic.png" },
                      { id: "modern", name: "Modern Control", desc: "Minimalist, high-contrast layout with advanced analytics.", img: "/images/themes/modern.png" }
                    ].map((theme) => {
                      const isSelected = localStorage.getItem("sns_theme") === theme.id || (!localStorage.getItem("sns_theme") && theme.id === "classic");
                      return (
                        <button
                          key={theme.id}
                          onClick={() => { localStorage.setItem("sns_theme", theme.id); window.location.reload(); }}
                          className={`group relative flex flex-col items-start p-4 rounded-2xl border transition-colors text-left ${
                            isSelected 
                              ? "border-orange-200 bg-[var(--fg-orange-soft)]" 
                              : "border-[var(--fg-line)] bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="w-full aspect-[16/10] bg-slate-100 rounded-xl mb-3 overflow-hidden border border-[var(--fg-line)]">
                             {/* Small mock of the theme */}
                             <div className={`w-full h-full p-4 ${theme.id === 'modern' ? 'bg-[#FAF9F6]' : 'bg-white'}`}>
                                <div className="w-1/3 h-2 bg-slate-200 rounded-full mb-4" />
                                <div className="grid grid-cols-3 gap-2 mb-4">
                                  <div className="h-10 bg-slate-100 rounded-xl" />
                                  <div className="h-10 bg-slate-100 rounded-xl" />
                                  <div className="h-10 bg-slate-100 rounded-xl" />
                                </div>
                                <div className="w-full h-20 bg-slate-50 rounded-2xl border border-dashed border-slate-200" />
                             </div>
                          </div>
                          
                          <div className="flex items-center justify-between w-full">
                            <div>
                              <h4 className={`text-[13px] font-semibold ${isSelected ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>
                                {theme.name}
                              </h4>
                              <p className="text-[12px] text-slate-500 mt-0.5">{theme.desc}</p>
                            </div>
                            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                              isSelected ? "border-[var(--fg-ink)] bg-[var(--fg-ink)]" : "border-slate-300"
                            }`}>
                              {isSelected && <CheckCircle2 size={14} className="text-white" />}
                            </div>
                          </div>

                          {isSelected && (
                             <div className="absolute -top-2.5 right-3 px-2.5 py-0.5 bg-[var(--fg-ink)] text-white text-[10.5px] font-semibold rounded-full">
                               Active Theme
                             </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {activeTab === "data" && (
                <motion.div
                  key="placeholder-data"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="py-16 flex flex-col items-center justify-center text-center"
                >
                  <div className="w-16 h-16 rounded-full bg-[#F6F7F9] border border-dashed border-slate-300 flex items-center justify-center text-slate-400 mb-4">
                    <Database size={26} />
                  </div>
                  <h2 className="text-[15px] font-bold text-[var(--fg-ink)] mb-0.5">Database Management</h2>
                  <p className="text-[12.5px] text-slate-500 max-w-sm">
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
                    <p className="text-[12.5px] text-slate-500">Promote students to the next class at the end of the academic year. Student IDs remain permanent.</p>
                  </div>

                  {promoResult && (
                    <div className={`px-4 py-3 rounded-xl border flex items-center gap-3 mb-4 ${
                      promoResult.summary ? 'bg-[var(--fg-orange-soft)] border-orange-200 text-[var(--fg-orange-deep)]' : 'bg-red-50 border-red-100 text-red-700'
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
                    <div className="flex-1 p-4 rounded-xl bg-[var(--fg-orange-soft)] border border-orange-200">
                      <p className="text-[10.5px] font-semibold text-[var(--fg-orange-deep)] uppercase tracking-[0.08em] mb-1.5">Current Academic Year</p>
                      <p className="text-[26px] leading-8 font-bold text-[var(--fg-ink)]">{promoPreview?.currentAcademicYear || generalState.academicYear}</p>
                      <p className="text-xs text-slate-500 mt-1">{promoPreview?.totalStudents || 0} active students</p>
                    </div>
                    <div className="flex items-center justify-center">
                      <ArrowRight size={22} className="text-slate-300" />
                    </div>
                    <div className="flex-1 p-4 rounded-xl bg-[#F6F7F9] border border-[var(--fg-line)]">
                      <p className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.08em] mb-1.5">New Academic Year</p>
                      <input
                        type="text"
                        value={newAcademicYear}
                        onChange={e => setNewAcademicYear(e.target.value)}
                        className="text-[26px] leading-8 font-bold text-[var(--fg-ink)] bg-transparent outline-none w-full"
                        placeholder="2027-2028"
                      />
                    </div>
                  </div>

                  {/* Promotion Preview Table */}
                  {promoLoading ? (
                    <div className="py-16 text-center">
                      <div className="w-8 h-8 border-[3px] border-[var(--fg-orange)] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                      <p className="text-[13px] text-slate-500">Loading student data...</p>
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
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Student ID</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Name</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">From</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">To</th>
                              <th className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {promoPreview.classGroups.map((g: any) =>
                              g.students.map((s: any) => (
                                <tr key={s.profileId} className="border-b border-[var(--fg-line)] last:border-b-0 hover:bg-slate-50/50">
                                  <td className="px-4 py-2.5 font-mono text-xs text-slate-400">#{s.studentId.slice(0, 8)}</td>
                                  <td className="px-4 py-2.5 text-[13px] font-semibold text-[var(--fg-ink)]">{s.name}</td>
                                  <td className="px-4 py-2.5">
                                    <span className="px-2.5 py-0.5 border border-dashed border-slate-300 rounded-full text-xs font-semibold text-slate-600">{g.fromClass}-{g.fromSection}</span>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                      g.toClass === 'graduated' ? 'bg-[var(--fg-ink)] text-white' : 'bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]'
                                    }`}>{g.toClass === 'graduated' ? 'Graduated' : `${g.toClass}-${g.toSection}`}</span>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <select
                                      value={promoStatuses[s.profileId] || 'promoted'}
                                      onChange={e => setPromoStatuses({ ...promoStatuses, [s.profileId]: e.target.value })}
                                      className="h-8 bg-[#F6F7F9] border border-[var(--fg-line)] rounded-lg px-2.5 text-xs outline-none focus:border-[var(--fg-orange)] cursor-pointer"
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
                          <div className="flex items-center gap-3 px-4 py-3 bg-[var(--fg-orange-soft)] border border-orange-200 rounded-xl">
                            <AlertTriangle size={20} className="text-[var(--fg-orange-deep)] shrink-0" />
                            <div>
                              <p className="text-[13px] font-semibold text-[var(--fg-ink)]">Confirm promotion for {promoPreview.totalStudents} students?</p>
                              <p className="text-xs text-[var(--fg-orange-deep)]">This can be reversed using the rollback feature below.</p>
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
                              <p className="text-xs text-slate-500 mt-0.5">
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

            {/* Sticky Action Footer */}
            <div className="mt-6 pt-4 border-t border-[var(--fg-line)] flex items-center justify-between">
               {showSuccess ? (
                 <motion.div 
                   initial={{ opacity: 0, x: -10 }}
                   animate={{ opacity: 1, x: 0 }}
                   className="flex items-center gap-2 text-[var(--fg-orange-deep)] text-[13px] font-semibold"
                 >
                   <CheckCircle2 size={18} />
                   <span>Settings saved successfully!</span>
                 </motion.div>
               ) : (
                 <div className="flex items-center gap-2 text-slate-500 text-[12.5px]">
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

          </div>
        </div>
      </div>
    </PageSection>
  );
}
