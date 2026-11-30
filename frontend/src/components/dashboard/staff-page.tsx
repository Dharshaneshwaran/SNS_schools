"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  ChalkboardTeacher, 
  IdentificationCard, 
  ShieldCheck, 
  CheckCircle,
  CaretRight,
  CaretLeft,
  UserGear,
  Plus,
  MagicWand,
  UserList,
  FileText,
  Users,
  UserPlus,
  Calendar,
  Bell,
  GraduationCap,
  Bus,
  Clock,
  CalendarCheck,
  ChatCircleDots,
  Gear,
  ChartBar
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { createTeacher } from "../../services/users-service";

type Step = 1 | 2 | 3;

export function StaffPage() {
  const [step, setStep] = useState<Step>(1);
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    department: "",
    employeeId: "",
    password: "",
    dateOfBirth: "",
    weddingDate: "",
    role: "teacher",
    designation: "Faculty",
    permissions: ["view_attendance", "view_reports"]
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const nextStep = () => setStep((prev) => (prev + 1) as Step);
  const prevStep = () => {
    setSaveError(null);
    setStep((prev) => (prev - 1) as Step);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      await createTeacher({
        name: formData.fullName,
        email: formData.email,
        department: formData.department,
        employeeId: formData.employeeId || `STAFF-${Math.floor(Math.random() * 10000)}`,
        designation: formData.designation || "Faculty",
        specialization: formData.department,
        password: formData.password,
        dateOfBirth: formData.dateOfBirth,
        weddingDate: formData.weddingDate,
        phone: formData.phone || undefined,
        role: formData.role,
        permissions: formData.permissions,
      });
      setStep(3);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to create staff member");
    } finally {
      setIsSaving(false);
    }
  };

  const togglePermission = (p: string) => {
    if (formData.permissions.includes(p)) {
      setFormData({...formData, permissions: formData.permissions.filter(x => x !== p)});
    } else {
      setFormData({...formData, permissions: [...formData.permissions, p]});
    }
  };

  return (
    <PageSection card
      eyebrow="Faculty & Admin"
      title="Staff"
      description="Onboard new faculty members and configure their system access levels and responsibilities."
    >
      <div className="mx-auto max-w-4xl">
        <div className="overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white">

          <div className="flex items-center justify-between border-b border-[var(--fg-line)] px-5 py-3.5">
            <div>
              <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Faculty Registration</h3>
              <p className="text-[11.5px] text-slate-600">Configure roles and permissions</p>
            </div>
            <div className="flex gap-1.5">
              {[1, 2, 3].map((s) => (
                <div key={s} className={`h-[3px] w-10 rounded-full transition-all duration-500 ${step >= s ? "bg-[var(--fg-ink)]" : "bg-slate-200"}`} />
              ))}
            </div>
          </div>

          <div className="p-5">
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-4"
                >
                  <div className="flex items-center gap-2 text-[var(--fg-ink)]">
                    <IdentificationCard size={18} weight="duotone" className="text-[var(--fg-ink)]" />
                    <h4 className="text-[15px] font-bold">Employee Details</h4>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <InputField
                      label="Full Name"
                      placeholder="e.g. Dr. Sarah Connor"
                      value={formData.fullName}
                      onChange={(val) => setFormData({...formData, fullName: val})}
                    />
                    <InputField
                      label="Professional Email"
                      placeholder="sarah.c@sns-academy.edu"
                      value={formData.email}
                      onChange={(val) => setFormData({...formData, email: val})}
                    />
                    <div className="relative group">
                      <InputField
                        label="Employee ID"
                        placeholder="e.g. SNS-T-2024"
                        value={formData.employeeId}
                        onChange={(val) => setFormData({...formData, employeeId: val})}
                      />
                      <button
                        onClick={() => setFormData({...formData, employeeId: `TCH-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`})}
                        className="absolute right-1.5 top-[22px] p-1.5 text-slate-500 transition-colors hover:text-[var(--fg-ink)]"
                        title="Auto-generate ID"
                      >
                        <MagicWand size={16} weight="duotone" />
                      </button>
                    </div>
                    <div className="relative group">
                      <InputField
                        label="Account Password"
                        placeholder="••••••••"
                        type="text"
                        value={formData.password}
                        onChange={(val) => setFormData({...formData, password: val})}
                      />
                      <button
                        onClick={() => {
                          const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%";
                          let pass = "";
                          for(let i=0; i<10; i++) pass += chars[Math.floor(Math.random() * chars.length)];
                          setFormData({...formData, password: pass});
                        }}
                        className="absolute right-1.5 top-[22px] p-1.5 text-slate-500 transition-colors hover:text-[var(--fg-ink)]"
                        title="Generate Secure Password"
                      >
                        <MagicWand size={16} weight="duotone" />
                      </button>
                    </div>
                    <InputField
                      label="Phone Number"
                      placeholder="+91 XXXXX XXXXX"
                      value={formData.phone}
                      onChange={(val) => setFormData({...formData, phone: val})}
                    />
                    <InputField
                      label="Date of Birth"
                      type="date"
                      placeholder="YYYY-MM-DD"
                      value={formData.dateOfBirth}
                      onChange={(val) => setFormData({...formData, dateOfBirth: val})}
                    />
                    <InputField
                      label="Wedding Date (Anniversary)"
                      type="date"
                      placeholder="YYYY-MM-DD"
                      value={formData.weddingDate}
                      onChange={(val) => setFormData({...formData, weddingDate: val})}
                    />
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Department</label>
                      <select aria-label="Department"
                        className={fieldCls}
                        value={formData.department}
                        onChange={(e) => setFormData({...formData, department: e.target.value})}
                      >
                        <option value="">Select Department</option>
                        <option value="math">Mathematics</option>
                        <option value="science">Science</option>
                        <option value="humanities">Humanities</option>
                        <option value="admin">Administration</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Designation</label>
                    <select aria-label="Designation"
                      className={fieldCls}
                      value={formData.designation}
                      onChange={(e) => setFormData({...formData, designation: e.target.value})}
                    >
                      <option value="Faculty">Faculty</option>
                      <option value="Principal">Principal</option>
                      <option value="Coordinator">Coordinator</option>
                      <option value="Head of Department">Head of Department</option>
                      <option value="Office Assistant">Office Assistant</option>
                      <option value="Support Staff">Support Staff</option>
                    </select>
                  </div>

                  <div className="flex justify-end border-t border-[var(--fg-line)] pt-4">
                    <button
                      onClick={nextStep}
                      disabled={!formData.fullName || !formData.email || !formData.employeeId || !formData.password}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                    >
                      Set Permissions <CaretRight size={14} />
                    </button>
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-4"
                >
                  <div className="flex items-center gap-2 text-[var(--fg-ink)]">
                    <ShieldCheck size={18} weight="duotone" className="text-[var(--fg-ink)]" />
                    <h4 className="text-[15px] font-bold">Role & Access Control</h4>
                  </div>

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div className="space-y-4">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Role Group Template</label>
                        <div className="relative group">
                          <select
                            className={`${fieldCls} cursor-pointer`}
                            onChange={(e) => {
                              const selected = e.target.value;
                              if (selected === "custom") return;
                              const templates: Record<string, string[]> = {
                                "senior": ["view_attendance", "view_reports", "timetable_edit"],
                                "admin": ["manage_students", "admission_access", "finance_access", "staff_management"],
                                "head": ["view_attendance", "view_reports", "staff_management", "exam_control", "broadcast_access"],
                                "junior": ["view_attendance", "view_reports"]
                              };
                              setFormData({...formData, permissions: templates[selected] || []});
                            }}
                          >
                            <option value="custom">-- Select Assignment Group --</option>
                            <option value="senior">Senior Faculty Template</option>
                            <option value="admin">Office Administration Group</option>
                            <option value="head">Department Head Group</option>
                            <option value="junior">Junior Teacher Template</option>
                          </select>
                          <div className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-slate-500">
                            <Plus size={12} weight="bold" />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-[var(--fg-line)] pt-4">
                        <label className="block text-xs font-medium text-slate-600">Primary Identity Role</label>
                        <div className="flex flex-col gap-2">
                          {[
                            { id: "teacher", label: "Teacher", desc: "Access to classes & grading" },
                            { id: "dept_head", label: "Department Head", desc: "Approve leaves & syllabus" },
                            { id: "admin", label: "Office Admin", desc: "Manage fees & admissions" },
                          ].map((r) => (
                            <button
                              key={r.id}
                              onClick={() => setFormData({...formData, role: r.id})}
                              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${formData.role === r.id ? "border-[var(--fg-ink)] bg-[var(--fg-soft)]" : "border-dashed border-slate-300 hover:bg-slate-50"}`}
                            >
                              <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${formData.role === r.id ? "bg-[var(--fg-ink)] text-white" : "bg-slate-100 text-slate-500"}`}>
                                <UserGear size={18} />
                              </div>
                              <div>
                                <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{r.label}</div>
                                <p className="text-[11.5px] text-slate-600">{r.desc}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-600">Advanced Feature Access</label>
                          <p className="mt-0.5 text-[11.5px] text-slate-600">Assign module-level permissions for this faculty member.</p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button onClick={() => setFormData({...formData, permissions: [
                            "view_attendance", "view_reports", "manage_students", "admission_access",
                            "staff_management", "timetable_edit", "finance_access", "broadcast_access",
                            "exam_control", "transport_view"
                          ]})} className="text-[11.5px] font-semibold text-[var(--fg-ink)] hover:underline">Select All</button>
                          <span className="text-slate-300">|</span>
                          <button onClick={() => setFormData({...formData, permissions: []})} className="text-[11.5px] font-semibold text-slate-600 hover:underline">Clear All</button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {[
                          { id: "view_attendance", label: "Attendance", icon: <UserList size={20} weight="duotone" />, desc: "Track Presence" },
                          { id: "view_reports", label: "Reports", icon: <FileText size={20} weight="duotone" />, desc: "Generate Data" },
                          { id: "manage_students", label: "Students", icon: <GraduationCap size={20} weight="duotone" />, desc: "Class Directory" },
                          { id: "timetable_edit", label: "Timetable", icon: <Clock size={20} weight="duotone" />, desc: "Set Schedules" },
                          { id: "calendar_access", label: "Calendar", icon: <CalendarCheck size={20} weight="duotone" />, desc: "School Events" },
                          { id: "broadcast_access", label: "Notifications", icon: <Bell size={20} weight="duotone" />, desc: "Broadcast Hub" },
                          { id: "exam_control", label: "Results", icon: <ChartBar size={20} weight="duotone" />, desc: "Publish Marks" },
                          { id: "transport_view", label: "Transport", icon: <Bus size={20} weight="duotone" />, desc: "Track Routes" },
                          { id: "chat_access", label: "Chat", icon: <ChatCircleDots size={20} weight="duotone" />, desc: "Communication" },
                          { id: "settings_access", label: "Settings", icon: <Gear size={20} weight="duotone" />, desc: "User Preferences" },
                        ].map((p) => {
                          const isActive = formData.permissions.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              onClick={() => togglePermission(p.id)}
                              className={`group relative flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-colors ${
                                isActive
                                  ? "border-slate-200 bg-[var(--fg-soft)]"
                                  : "border-dashed border-slate-300 bg-white hover:bg-slate-50"
                              }`}
                            >
                              <div className={`transition-colors ${isActive ? "text-[var(--fg-ink)]" : "text-slate-500 group-hover:text-slate-600"}`}>
                                {p.icon}
                              </div>
                              <div>
                                <div className={`text-xs font-semibold transition-colors ${isActive ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>{p.label}</div>
                                <div className="mt-0.5 text-[10.5px] text-slate-600">{p.desc}</div>
                              </div>

                              {/* Minimal Toggle Switch at bottom */}
                              <div className={`relative mt-1 h-4 w-8 rounded-full transition-colors ${isActive ? "bg-[var(--fg-ink)]" : "bg-slate-200"}`}>
                                <div className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${isActive ? "left-4.5" : "left-0.5"}`} />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {saveError ? (
                    <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                      {saveError}
                    </p>
                  ) : null}

                  <div className="flex items-center justify-between border-t border-[var(--fg-line)] pt-4">
                    <button onClick={prevStep} className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                      <CaretLeft size={14} /> Back
                    </button>
                    <button
                      onClick={handleSave}
                      disabled={isSaving}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                    >
                      {isSaving ? "Creating Account..." : "Finalize Staff Record"}
                      <CheckCircle size={14} weight="fill" />
                    </button>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="py-8 text-center"
                >
                  <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fg-soft)] text-[var(--fg-ink)]">
                    <CheckCircle size={36} weight="fill" />
                  </div>
                  <h3 className="mb-2 text-[18px] font-bold text-[var(--fg-ink)]">Onboarding Complete</h3>
                  <p className="mx-auto mb-6 max-w-sm text-[13px] leading-relaxed text-slate-600">
                    Account for <span className="font-semibold text-[var(--fg-ink)]">{formData.fullName}</span> has been created. Credentials have been sent to their email.
                  </p>

                  <div className="flex flex-col justify-center gap-2 sm:flex-row">
                    <button
                      onClick={() => { setStep(1); setFormData({fullName: "", email: "", phone: "", department: "", employeeId: "", password: "", dateOfBirth: "", weddingDate: "", role: "teacher", designation: "Faculty", permissions: ["view_attendance", "view_reports"]}); }}
                      className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
                    >
                      Add Another Member
                    </button>
                    <button className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                      View Staff Directory
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </PageSection>
  );
}

const fieldCls =
  "h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] placeholder:text-slate-500 outline-none transition-colors focus:border-[var(--fg-ink)] focus:bg-white";

function InputField({ label, placeholder, value, onChange, type = "text" }: { label: string, placeholder: string, value: string, onChange: (v: string) => void, type?: string }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      <input aria-label={label}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={fieldCls}
      />
    </div>
  );
}
