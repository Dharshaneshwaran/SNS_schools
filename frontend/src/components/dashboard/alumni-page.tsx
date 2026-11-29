"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Student,
  MagnifyingGlass,
  EnvelopeSimple,
  GraduationCap,
  IdentificationCard,
  Phone,
  X,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { getUsersDirectory } from "../../services/users-service";

type StudentRecord = {
  dbId: string;
  name: string;
  email: string;
  status: string;
  studentId: string;
  admissionNo: string;
  className: string;
  section: string;
  contact: string;
  fatherName: string;
  motherName: string;
};

export function AlumniPage() {
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"passed-out" | "inactivated">("passed-out");
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadStudents() {
      try {
        setIsLoading(true);
        const users = (await getUsersDirectory()) as any[];

        if (!isMounted) return;

        const mappedStudents = users
          .filter((user) => user.role === "parent" && user.studentProfile)
          .map((user) => {
            const profile = user.studentProfile ?? {};

            return {
              dbId: user.id,
              name: user.name,
              email: user.email,
              status: user.status,
              studentId: profile.studentId ?? user.id.slice(0, 8),
              admissionNo: profile.admissionNo ?? "",
              className: profile.class ?? "",
              section: profile.section ?? "",
              contact: profile.phone ?? profile.fatherContact ?? profile.motherContact ?? "",
              fatherName: profile.fatherName ?? "",
              motherName: profile.motherName ?? "",
            };
          });

        setStudents(mappedStudents);
        setError("");
      } catch (err) {
        console.error("Failed to fetch alumni records", err);
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Failed to load student records.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadStudents();

    return () => {
      isMounted = false;
    };
  }, []);

  const inactiveStudents = useMemo(
    () => students.filter((student) => student.status === "inactive"),
    [students],
  );

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return inactiveStudents;

    return inactiveStudents.filter((student) =>
      [
        student.name,
        student.studentId,
        student.admissionNo,
        student.className,
        student.section,
        student.email,
        student.contact,
        student.fatherName,
        student.motherName,
      ].some((value) => value.toLowerCase().includes(query)),
    );
  }, [inactiveStudents, search]);

  const emptyMessage = view === "passed-out" ? "No alumni records found" : "No inactive students found";

  return (
    <PageSection card
      eyebrow="Student Records"
      title="Alumni"
      description="Track graduated students and those who have left the institution."
      tabs={
        <>
          <button
            onClick={() => {
              setView("passed-out");
              setSearch("");
            }}
            className={`flex h-8 items-center gap-1.5 px-4 rounded-full text-[12.5px] transition-all ${
              view === "passed-out"
                ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 font-semibold"
                : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <GraduationCap size={15} weight="duotone" />
            Passed Out Students
          </button>
          <button
            onClick={() => {
              setView("inactivated");
              setSearch("");
            }}
            className={`flex h-8 items-center gap-1.5 px-4 rounded-full text-[12.5px] transition-all ${
              view === "inactivated"
                ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 font-semibold"
                : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Student size={15} weight="duotone" />
            Inactivated Students
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 h-[34px] bg-[#F6F7F9] px-3 rounded-lg border border-[var(--fg-line)] focus-within:border-[var(--fg-orange)] transition-colors">
          <MagnifyingGlass size={15} className="text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search by name, ID, class, contact..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-[13px] outline-none text-[var(--fg-ink)] placeholder:text-slate-400"
          />
          {search && (
            <button onClick={() => setSearch("")} className="text-slate-400 hover:text-slate-600 transition-colors">
              <X size={14} weight="bold" />
            </button>
          )}
        </div>

        <div className="rounded-xl border border-[var(--fg-line)] bg-white overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <div>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
                {view === "passed-out" ? "Total Alumni" : "Inactive Records"}
              </div>
              <div className="text-[26px] leading-8 font-bold text-[var(--fg-ink)]">{filteredRecords.length}</div>
              <p className="text-xs text-slate-500 mt-0.5">
                {search ? `Showing results for "${search}"` : "Student records marked inactive in the system"}
              </p>
            </div>
            <span className="rounded-full bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
              {view === "passed-out" ? "Alumni" : "Inactive"}
            </span>
          </div>
          <div className="h-[3px] bg-[var(--fg-orange)]" />
        </div>

        {error && (
          <div className="rounded-xl border border-orange-200 bg-[var(--fg-orange-soft)] px-4 py-3 text-[13px] font-semibold text-[var(--fg-orange-deep)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {isLoading ? (
            <div className="col-span-full py-14 text-center">
              <div className="mx-auto mb-3 h-7 w-7 rounded-full border-[3px] border-[var(--fg-orange)] border-t-transparent animate-spin" />
              <p className="text-[13px] text-slate-500">Loading student records...</p>
            </div>
          ) : filteredRecords.length > 0 ? (
            filteredRecords.map((student) => (
              <motion.div
                key={student.dbId}
                className="bg-white rounded-2xl border border-[var(--fg-line)] hover:border-[var(--fg-orange)] transition-colors p-4 group flex flex-col"
              >
                <div className="h-10 w-10 rounded-lg bg-[var(--fg-orange-soft)] flex items-center justify-center text-[var(--fg-orange-deep)] mb-3">
                  <Student size={22} weight="duotone" />
                </div>
                <div className="mb-3 flex-1">
                  <h4 className="text-[15px] font-bold text-[var(--fg-ink)] mb-1.5">{student.name}</h4>
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <span className="text-xs font-semibold border border-dashed border-slate-300 text-slate-600 px-2.5 py-0.5 rounded-full">
                      {student.className ? `Class ${student.className}${student.section ? `-${student.section}` : ""}` : "No class"}
                    </span>
                    <span className="text-xs font-semibold bg-[var(--fg-ink)] text-white px-2.5 py-0.5 rounded-full capitalize">{student.status}</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-[13px] text-slate-600">
                      <IdentificationCard size={15} className="text-slate-400 shrink-0" />
                      <span className="truncate">{student.admissionNo || student.studentId}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[13px] text-slate-600">
                      <Phone size={15} className="text-slate-400 shrink-0" />
                      <span className="truncate">{student.contact || "No contact added"}</span>
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 pt-3 border-t border-[var(--fg-line)] mt-auto">
                  <a
                    href={`mailto:${student.email}`}
                    className="flex-1 flex h-8 items-center justify-center gap-1.5 border border-slate-200 bg-white text-slate-700 rounded-lg text-[13px] font-semibold hover:bg-slate-50 transition-all"
                  >
                    <EnvelopeSimple size={15} /> Email
                  </a>
                  <a
                    href={student.contact ? `tel:${student.contact}` : undefined}
                    aria-disabled={!student.contact}
                    className="h-8 w-8 flex items-center justify-center border border-slate-200 bg-white text-slate-500 rounded-lg hover:bg-slate-50 hover:text-[var(--fg-ink)] transition-all aria-disabled:pointer-events-none aria-disabled:opacity-40"
                  >
                    <Phone size={15} />
                  </a>
                </div>
              </motion.div>
            ))
          ) : (
            <div className="col-span-full py-14 text-center text-[13px] text-slate-500">
              {search ? (
                <>
                  {emptyMessage} matching <span className="font-semibold text-[var(--fg-ink)]">"{search}"</span>
                </>
              ) : (
                emptyMessage
              )}
            </div>
          )}
        </div>
      </div>
    </PageSection>
  );
}