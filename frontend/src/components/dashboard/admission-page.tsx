"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MagicWand,
  ArrowRight,
  ArrowLeft,
  CheckCircle,
  User,
  UserPlus,
  Printer,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { createStudent } from "../../services/users-service";
import { apiRequest } from "../../services/api-client";

type ClassOption = { id: string; name: string; code: string; sortOrder: number; sections: { id: string; name: string }[] };

type Step = 1 | 2 | 3 | 4;

const EMPTY_FORM = {
  admissionNo: "",
  applicationNo: "",
  firstName: "",
  lastName: "",
  gender: "",
  grade: "", // Class to which admission is sought
  section: "", // Chosen from the class's sections
  dob: "",
  birthCertNo: "",
  nationality: "",
  religion: "",
  community: "",
  bloodGroup: "",
  presentSchool: "",
  previousGrade: "",
  boardOfEducation: "",
  motherTongue: "",
  // Father Details
  fatherName: "",
  fatherContact: "",
  fatherEmail: "",
  fatherEducation: "",
  fatherOccupation: "",
  fatherOrganization: "",
  fatherDesignation: "",
  fatherOfficeAddress: "",
  // Mother Details
  motherName: "",
  motherContact: "",
  motherEmail: "",
  motherEducation: "",
  motherOccupation: "",
  motherOrganization: "",
  motherDesignation: "",
  motherOfficeAddress: "",
  password: "",
};

const STEP_PILLS: { n: Step; label: string; sub: string }[] = [
  { n: 1, label: "1. Student Data", sub: "Student Data" },
  { n: 2, label: "2. Education", sub: "Previous Education Details" },
  { n: 3, label: "3. Parent Details", sub: "Parent's Details" },
  { n: 4, label: "4. Submitted", sub: "Application Submitted" },
];

export function AdmissionPage() {
  const [step, setStep] = useState<Step>(1);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** IDs the server assigned, shown on the confirmation screen. */
  const [enrolled, setEnrolled] = useState<{ admissionNo: string; studentId: string } | null>(null);

  const nextStep = () => setStep((prev) => (prev + 1) as Step);
  const prevStep = () => {
    setSaveError(null);
    setStep((prev) => (prev - 1) as Step);
  };

  // Classes and sections come from Academic Structure, so every pupil is stored
  // under the same class code the timetable, homework and results use.
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  useEffect(() => {
    apiRequest<{ classes: ClassOption[] }>("/academics/overview")
      .then((o) => setClassOptions([...(o.classes ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)))
      .catch(() => setClassOptions([]));
  }, []);
  const selectedClass = classOptions.find((c) => c.code === formData.grade) ?? null;

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const created = (await createStudent({
        name: `${formData.firstName} ${formData.lastName}`.trim(),
        email: formData.fatherEmail || formData.motherEmail || `${formData.firstName.toLowerCase()}${Math.floor(Math.random()*1000)}@sns.edu`,
        department: "Academic",
        studentId: formData.admissionNo || `STU-${Math.floor(Math.random() * 10000)}`,
        class: formData.grade,
        section: formData.section,
        // Pass all other fields
        admissionNo: formData.admissionNo,
        applicationNo: formData.applicationNo,
        gender: formData.gender,
        dob: formData.dob,
        birthCertNo: formData.birthCertNo,
        nationality: formData.nationality,
        religion: formData.religion,
        community: formData.community,
        bloodGroup: formData.bloodGroup,
        presentSchool: formData.presentSchool,
        previousGrade: formData.previousGrade,
        boardOfEducation: formData.boardOfEducation,
        motherTongue: formData.motherTongue,
        fatherName: formData.fatherName,
        fatherContact: formData.fatherContact,
        fatherEmail: formData.fatherEmail,
        fatherEducation: formData.fatherEducation,
        fatherOccupation: formData.fatherOccupation,
        fatherOrganization: formData.fatherOrganization,
        fatherDesignation: formData.fatherDesignation,
        fatherOfficeAddress: formData.fatherOfficeAddress,
        motherName: formData.motherName,
        motherContact: formData.motherContact,
        motherEmail: formData.motherEmail,
        motherEducation: formData.motherEducation,
        motherOccupation: formData.motherOccupation,
        motherOrganization: formData.motherOrganization,
        motherDesignation: formData.motherDesignation,
        motherOfficeAddress: formData.motherOfficeAddress,
        password: formData.password,
      })) as { studentProfile?: { admissionNo?: string; studentId?: string } } | undefined;
      setEnrolled({
        admissionNo: created?.studentProfile?.admissionNo ?? "",
        studentId: created?.studentProfile?.studentId ?? "",
      });
      setStep(4);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to enroll student");
    } finally {
      setIsSaving(false);
    }
  };

  const set = (key: keyof typeof EMPTY_FORM) => (val: string) =>
    setFormData((prev) => ({ ...prev, [key]: val }));

  const genAdmissionNo = () =>
    set("admissionNo")(`ADM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
  const genApplicationNo = () =>
    set("applicationNo")(`APP-${Math.floor(100000 + Math.random() * 900000)}`);
  const genPassword = () => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%";
    let pass = "";
    for (let i = 0; i < 8; i++) pass += chars[Math.floor(Math.random() * chars.length)];
    set("password")(pass);
  };

  const current = STEP_PILLS[step - 1];

  const progress = (
    <div className="flex flex-col items-end gap-2">
      <span className="rounded-full bg-[var(--fg-orange-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--fg-orange-deep)]">
        {step} / 4 · Step {step}
      </span>
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={`h-[3px] w-10 rounded-full transition-all duration-500 ${
              step >= s ? "bg-[var(--fg-orange)]" : "border-t border-dashed border-slate-300"
            }`}
          />
        ))}
      </div>
    </div>
  );

  return (
    <PageSection
      card
      eyebrow="Enrollment Management"
      title="Admission Flow"
      description="Register new students into the SNS Academy database using the official application form data."
      actions={progress}
    >
      <div className="flex min-h-[600px] flex-col">
        {/* Step header + pills */}
        <div className="flex items-start justify-between gap-4 border-b border-dashed border-[var(--fg-line)] pb-2.5">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--fg-ink)] leading-tight">Student Enrollment</h3>
            <p className="text-[11.5px] text-slate-600">Step {step} · {current.sub}</p>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            {STEP_PILLS.map((p) => (
              <span
                key={p.n}
                className={`rounded-full px-3 py-1 text-[11.5px] font-medium ${
                  p.n === step
                    ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] font-semibold"
                    : p.n < step
                    ? "bg-slate-100 text-slate-600"
                    : "border border-dashed border-slate-300 text-slate-600"
                }`}
              >
                {p.label}
              </span>
            ))}
          </div>
        </div>

        <div className="flex-1 pt-4">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-4"
              >
                <InputField label="Admission No" placeholder="e.g. ADM-2026-001" value={formData.admissionNo} onChange={set("admissionNo")} onGenerate={genAdmissionNo} />
                <InputField label="Application No" placeholder="e.g. APP-89234" value={formData.applicationNo} onChange={set("applicationNo")} onGenerate={genApplicationNo} />
                <InputField label="First Name" required placeholder="e.g. Arjun" value={formData.firstName} onChange={set("firstName")} />
                <InputField label="Last Name" placeholder="e.g. Sharma" value={formData.lastName} onChange={set("lastName")} />

                <SelectField label="Gender" value={formData.gender} onChange={set("gender")} options={["Male", "Female", "Others"]} />
                {classOptions.length > 0 ? (
                  <>
                    <SelectField
                      label="Class for Admission"
                      required
                      value={formData.grade}
                      onChange={(v) => setFormData((prev) => ({ ...prev, grade: v, section: "" }))}
                      options={classOptions.map((c) => ({ value: c.code, label: c.name }))}
                    />
                    <SelectField
                      label="Section"
                      required
                      value={formData.section}
                      onChange={set("section")}
                      disabled={!selectedClass}
                      options={(selectedClass?.sections ?? []).map((s) => ({ value: s.name, label: s.name }))}
                    />
                  </>
                ) : (
                  <>
                    <InputField label="Class for Admission" placeholder="e.g. 8" value={formData.grade} onChange={set("grade")} />
                    <InputField label="Section" placeholder="e.g. A" value={formData.section} onChange={set("section")} />
                  </>
                )}
                <InputField label="Date of Birth" placeholder="DD/MM/YY" type="date" value={formData.dob} onChange={set("dob")} />
                <InputField label="Birth Certificate No" placeholder="e.g. BC-123456" value={formData.birthCertNo} onChange={set("birthCertNo")} />

                <InputField label="Nationality" placeholder="e.g. Indian" value={formData.nationality} onChange={set("nationality")} />
                <InputField label="Religion" placeholder="e.g. Hindu" value={formData.religion} onChange={set("religion")} />
                <SelectField label="Community" value={formData.community} onChange={set("community")} options={["BC", "MBC", "SC", "ST", "Others"]} />
                <InputField label="Blood Group" placeholder="e.g. O+" value={formData.bloodGroup} onChange={set("bloodGroup")} />

                <InputField label="Mother Tongue" placeholder="e.g. Tamil" value={formData.motherTongue} onChange={set("motherTongue")} />
                <InputField label="Login Password" placeholder="••••••••" value={formData.password} onChange={set("password")} onGenerate={genPassword} generateTitle="Generate Password" />
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-3"
              >
                <InputField label="Name of Present School" placeholder="e.g. ABC Public School" value={formData.presentSchool} onChange={set("presentSchool")} />
                <InputField label="Currently Studying in Grade" placeholder="e.g. Grade 7" value={formData.previousGrade} onChange={set("previousGrade")} />
                <InputField label="Board of Education" placeholder="e.g. CBSE" value={formData.boardOfEducation} onChange={set("boardOfEducation")} />
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="grid grid-cols-1 gap-4 lg:grid-cols-2"
              >
                <ParentCard title="Father/Guardian">
                  <InputField label="Name" placeholder="Name" value={formData.fatherName} onChange={set("fatherName")} />
                  <InputField label="Contact No" placeholder="+91 XXXXX" value={formData.fatherContact} onChange={set("fatherContact")} />
                  <InputField label="Email" placeholder="email@example.com" value={formData.fatherEmail} onChange={set("fatherEmail")} />
                  <InputField label="Educational Qualification" placeholder="e.g. M.Sc" value={formData.fatherEducation} onChange={set("fatherEducation")} />
                  <InputField label="Occupation" placeholder="e.g. Engineer" value={formData.fatherOccupation} onChange={set("fatherOccupation")} />
                  <InputField label="Organization" placeholder="Company Name" value={formData.fatherOrganization} onChange={set("fatherOrganization")} />
                  <InputField label="Designation" placeholder="Job Title" value={formData.fatherDesignation} onChange={set("fatherDesignation")} />
                  <InputField label="Office Address" placeholder="Address" value={formData.fatherOfficeAddress} onChange={set("fatherOfficeAddress")} />
                </ParentCard>
                <ParentCard title="Mother/Guardian">
                  <InputField label="Name" placeholder="Name" value={formData.motherName} onChange={set("motherName")} />
                  <InputField label="Contact No" placeholder="+91 XXXXX" value={formData.motherContact} onChange={set("motherContact")} />
                  <InputField label="Email" placeholder="email@example.com" value={formData.motherEmail} onChange={set("motherEmail")} />
                  <InputField label="Educational Qualification" placeholder="e.g. B.Tech" value={formData.motherEducation} onChange={set("motherEducation")} />
                  <InputField label="Occupation" placeholder="e.g. Doctor" value={formData.motherOccupation} onChange={set("motherOccupation")} />
                  <InputField label="Organization" placeholder="Hospital Name" value={formData.motherOrganization} onChange={set("motherOrganization")} />
                  <InputField label="Designation" placeholder="Job Title" value={formData.motherDesignation} onChange={set("motherDesignation")} />
                  <InputField label="Office Address" placeholder="Address" value={formData.motherOfficeAddress} onChange={set("motherOfficeAddress")} />
                </ParentCard>
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center justify-center py-16 text-center"
              >
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-orange-100 bg-[var(--fg-orange-soft)]/60 text-[var(--fg-orange-deep)]">
                  <CheckCircle size={24} />
                </div>
                <h3 className="text-2xl font-bold text-[var(--fg-ink)]">Application Submitted</h3>
                <p className="mt-2 text-[13px] text-slate-600">
                  {`${formData.firstName} ${formData.lastName}`.trim()} has been officially enrolled in {selectedClass?.name ?? formData.grade}.
                </p>

                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <SummaryTile label="Admission / Student ID" value={enrolled?.admissionNo || enrolled?.studentId || formData.admissionNo || "—"} />
                  <SummaryTile label="Class & Section" value={`${selectedClass?.name ?? (formData.grade || "—")} · Section ${formData.section}`} />
                  <SummaryTile label="Parent Email" value={formData.fatherEmail || formData.motherEmail || "—"} />
                </div>

                <div className="mt-6 flex gap-2.5">
                  <button
                    onClick={() => {
                      setStep(1);
                      setSaveError(null);
                      setEnrolled(null);
                      setFormData(EMPTY_FORM);
                    }}
                    className="flex h-9 items-center gap-2 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
                  >
                    <UserPlus size={15} /> New Application
                  </button>
                  <button className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    <Printer size={15} /> Print Form
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer actions */}
        {step < 4 && saveError ? (
          <p role="alert" className="mt-4 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
            {saveError}
          </p>
        ) : null}
        {step < 4 && (
          <div className="mt-4 flex items-center justify-between border-t border-[var(--fg-line)] pt-4">
            {step === 1 ? (
              <p className="text-[11.5px] text-slate-600">* First Name is required to proceed to Education Details.</p>
            ) : (
              <button
                onClick={prevStep}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ArrowLeft size={13} /> Back
              </button>
            )}

            {step === 3 ? (
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex h-9 items-center gap-2 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <CheckCircle size={15} />
                {isSaving ? "Saving..." : "Submit Application"}
              </button>
            ) : (
              <button
                onClick={nextStep}
                disabled={step === 1 && (!formData.firstName || !formData.grade || !formData.section)}
                className="flex h-9 items-center gap-2 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                {step === 1 ? "Next: Education Details" : "Next: Parent Details"} <ArrowRight size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    </PageSection>
  );
}

const inputCls =
  "h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] placeholder:text-slate-500 outline-none transition-colors focus:border-[var(--fg-orange)] focus:bg-white";

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1 block text-[12px] font-medium text-slate-600">
      {children}
      {required && <span className="ml-0.5 text-[var(--fg-orange)]">*</span>}
    </label>
  );
}

function InputField({
  label,
  placeholder,
  value,
  onChange,
  type = "text",
  required,
  onGenerate,
  generateTitle = "Auto-generate ID",
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  onGenerate?: () => void;
  generateTitle?: string;
}) {
  return (
    <div>
      <FieldLabel required={required}>{label}</FieldLabel>
      <div className="relative">
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${inputCls} ${onGenerate ? "pr-10" : ""}`}
        />
        {onGenerate && (
          <button
            type="button"
            onClick={onGenerate}
            title={generateTitle}
            className="absolute right-0 top-0 flex h-[34px] w-9 items-center justify-center rounded-r-lg border-l border-[var(--fg-line)] text-slate-600 hover:text-[var(--fg-orange)] transition-colors"
          >
            <MagicWand size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <div>
      <FieldLabel required={required}>{label}</FieldLabel>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} appearance-none disabled:opacity-60`}
      >
        <option value="">Select</option>
        {options.map((o) => {
          const opt = typeof o === "string" ? { value: o, label: o } : o;
          return <option key={opt.value} value={opt.value}>{opt.label}</option>;
        })}
      </select>
    </div>
  );
}

function ParentCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--fg-line)] bg-[#F9FAFB] p-3">
      <h5 className="mb-3 flex items-center gap-2 border-b border-[var(--fg-line)] pb-2 text-[12.5px] font-bold text-[var(--fg-ink)]">
        <User size={13} /> {title}
      </h5>
      <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-[170px] rounded-lg border border-dashed border-slate-300 bg-[#F9FAFB] px-4 py-2.5 text-left">
      <p className="text-[11px] text-slate-600">{label}</p>
      <p className="mt-0.5 text-[13.5px] font-bold text-[var(--fg-ink)]">{value}</p>
    </div>
  );
}
