"use client";

import { useCallback } from "react";
import { useAuthResource } from "../../hooks/use-auth-resource";
import { getDashboardOverview } from "../../services/mock-data-service";
import { InfoListCard } from "./info-list-card";
import { PageSection } from "./page-section";
import { ResourceError, ResourceLoading } from "./resource-states";
import { StatCard } from "./stat-card";

export function DashboardOverview() {
  const loadOverview = useCallback(
    (accessToken: string) => getDashboardOverview(accessToken),
    [],
  );
  const { data, error, isLoading } = useAuthResource(loadOverview);

  return (
    <PageSection card
      eyebrow="Overview"
      title="Operational dashboard"
      description="Attendance coverage, substitution queue, staff availability, and quick actions are all fed from the protected mock API."
    >
      {isLoading ? <ResourceLoading label="dashboard overview" /> : null}
      {error ? <ResourceError label="dashboard overview" message={error} /> : null}
      {data ? (
        <>
          <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white px-5 py-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="max-w-3xl">
                <p className="flex items-center gap-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
                  Teacher Roster & Deployment
                </p>
                <h2 className="font-display mt-1 text-[22px] leading-7 font-bold tracking-tight text-[var(--fg-ink)]">
                  Staffing Overview
                </h2>
                <p className="mt-1 text-[12.5px] text-slate-500">
                  A denser control room for staffing, subject readiness, and
                  teacher workload coordination across the week.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full border border-orange-200 bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
                    20 Teachers
                  </span>
                  <span className="rounded-full border border-orange-200 bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
                    11 Subjects
                  </span>
                  <span className="rounded-full border border-orange-200 bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
                    18 Ready for Scheduling
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 xl:max-w-md xl:justify-end">
                <button className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800">
                  Review approvals
                </button>
                <button className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                  Special classes
                </button>
                <button className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                  Manage absences
                </button>
              </div>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {data.stats.map((stat) => (
              <StatCard key={stat.label} {...stat} />
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
            <InfoListCard
              title="Operational Snapshot"
              items={data.panels.map((panel) => ({
                title: panel.title,
                description: panel.body,
              }))}
            />
            <InfoListCard title="Quick Actions" items={data.quickActions} />
          </div>
          </div>
        </>
      ) : null}
    </PageSection>
  );
}
