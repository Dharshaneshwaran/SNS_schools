"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, ClipboardText, DownloadSimple, SpinnerGap, Student, Table } from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import {
  downloadStudentTemplate,
  downloadWorkbook,
  exportStudentsExcel,
  exportTimetableExcel,
} from "../../services/excel-service";

type Report = {
  id: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
  /** Runs the real download. Omit for reports that need a class and term first. */
  run?: () => Promise<unknown> | void;
  /** Where to go instead when the report needs choices first. */
  href?: string;
  action: string;
};

const today = () => new Date().toISOString().slice(0, 10);

const REPORTS: Report[] = [
  {
    id: "students",
    title: "Student register",
    desc: "Every enrolled student with class, section and parent contacts.",
    icon: <Student size={20} />,
    run: () => exportStudentsExcel(),
    action: "Download Excel",
  },
  {
    id: "daily",
    title: "Daily attendance summary",
    desc: "Today's sheet in the school's Daily Summary format.",
    icon: <CalendarCheck size={20} />,
    run: () => downloadWorkbook(`/excel/daily-summary?date=${today()}`, `daily-summary-${today()}.xlsx`),
    action: "Download Excel",
  },
  {
    id: "timetable",
    title: "Timetables",
    desc: "Every class timetable in one workbook.",
    icon: <Table size={20} />,
    run: () => exportTimetableExcel(),
    action: "Download Excel",
  },
  {
    id: "marks",
    title: "Mark sheets and report cards",
    desc: "Pick a class and term in Results, then download the mark sheet or print the report cards.",
    icon: <ClipboardText size={20} />,
    href: "/dashboard/results",
    action: "Open Results",
  },
  {
    id: "template",
    title: "Student import template",
    desc: "A blank sheet for enrolling many students at once.",
    icon: <DownloadSimple size={20} />,
    run: () => downloadStudentTemplate(),
    action: "Download template",
  },
];

export function ReportsPage() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (report: Report) => {
    if (!report.run) return;
    setBusy(report.id);
    setError(null);
    try {
      await report.run();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The download failed. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <PageSection
      card
      eyebrow="Data & Insights"
      title="Reports"
      description="Download the school's registers and sheets as Excel files."
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-600">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => (
          <div key={report.id} className="flex flex-col rounded-2xl border border-[var(--fg-line)] bg-white p-4">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]">
              {report.icon}
            </div>
            <h4 className="mb-1 text-[15px] font-bold text-[var(--fg-ink)]">{report.title}</h4>
            <p className="mb-4 flex-1 text-[13px] leading-relaxed text-slate-500">{report.desc}</p>
            {report.href ? (
              <Link
                href={report.href}
                className="flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                {report.action}
              </Link>
            ) : (
              <button
                onClick={() => run(report)}
                disabled={busy !== null}
                className="flex h-9 items-center justify-center gap-2 rounded-lg bg-[var(--fg-ink)] text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {busy === report.id ? <SpinnerGap size={15} className="animate-spin" /> : <DownloadSimple size={15} weight="bold" />}
                {busy === report.id ? "Preparing…" : report.action}
              </button>
            )}
          </div>
        ))}
      </div>
    </PageSection>
  );
}
