"use client";

import { useCallback } from "react";
import { useAuthResource } from "../../hooks/use-auth-resource";
import { getTeachers } from "../../services/mock-data-service";
import { PageSection } from "./page-section";
import { ResourceError, ResourceLoading } from "./resource-states";

export function TeachersPage() {
  const loadTeachers = useCallback(
    (accessToken: string) => getTeachers(accessToken),
    [],
  );
  const { data, error, isLoading } = useAuthResource(loadTeachers);

  return (
    <PageSection card
      eyebrow="Teachers"
      title="Teacher management"
      description="This mock view gives your team a working teacher list, department distribution, and workload picture until full CRUD and Prisma models land."
    >
      {isLoading ? <ResourceLoading label="teachers" /> : null}
      {error ? <ResourceError label="teachers" message={error} /> : null}
      {data ? (
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-xl border border-[var(--fg-line)]">
            <div className="grid grid-cols-1 divide-y divide-[var(--fg-line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {[
                { label: "Total teachers", value: data.summary.total, dot: "bg-[var(--fg-ink)]" },
                { label: "Active today", value: data.summary.active, dot: "bg-[var(--fg-orange)]" },
                { label: "Workload alerts", value: data.summary.overloaded, dot: "bg-slate-400" },
              ].map((s) => (
                <div key={s.label} className="px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                    {s.label}
                  </p>
                  <p className="mt-1 text-[26px] font-bold leading-none text-[var(--fg-ink)]">{String(s.value)}</p>
                </div>
              ))}
            </div>
            <div className="flex h-[3px] w-full bg-slate-200">
              <div
                className="bg-[var(--fg-orange)]"
                style={{ width: `${data.summary.total ? Math.round((data.summary.active / data.summary.total) * 100) : 0}%` }}
              />
              <div
                className="bg-[var(--fg-ink)]"
                style={{ width: `${data.summary.total ? Math.round((data.summary.overloaded / data.summary.total) * 100) : 0}%` }}
              />
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <section className="rounded-2xl border border-[var(--fg-line)] bg-white p-4">
              <h2 className="text-[15px] font-bold text-[var(--fg-ink)]">Department distribution</h2>
              <div className="mt-3 space-y-2">
                {data.departments.map((department) => (
                  <div
                    key={department.name}
                    className="flex items-center justify-between rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2"
                  >
                    <span className="text-[13px] font-medium text-slate-600">{department.name}</span>
                    <span className="text-[13px] font-bold text-[var(--fg-ink)]">{department.teachers}</span>
                  </div>
                ))}
              </div>
            </section>
            <div className="overflow-x-auto rounded-2xl border border-[var(--fg-line)] bg-white">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--fg-line)]">
                    {["ID", "Name", "Department", "Subjects", "Workload", "Status"].map((c) => (
                      <th key={c} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.teachers.map((teacher) => (
                    <tr key={teacher.id} className="border-b border-[var(--fg-line)] last:border-b-0">
                      <td className="px-3 py-2.5 text-slate-500">{teacher.id}</td>
                      <td className="px-3 py-2.5 font-semibold text-[var(--fg-ink)]">{teacher.name}</td>
                      <td className="px-3 py-2.5 text-slate-600">{teacher.department}</td>
                      <td className="px-3 py-2.5 text-slate-600">{teacher.subjects.join(", ")}</td>
                      <td className="px-3 py-2.5 text-slate-600">{teacher.workload}</td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {teacher.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </PageSection>
  );
}
