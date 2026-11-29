"use client";

import { useCallback, useEffect, useState } from "react";
import { DownloadSimple, SpinnerGap } from "@phosphor-icons/react";
import { apiRequest } from "../../services/api-client";
import { downloadWorkbook } from "../../services/excel-service";

interface SummaryRow {
  label: string;
  present: number;
  absent: number;
  absentees: string[];
  leave: number;
  holiday: number;
  total: number;
  percent: number;
  marked: boolean;
}

interface Summary {
  date: string;
  rows: SummaryRow[];
  totals: { present: number; absent: number; leave: number; holiday: number; total: number; percent: number };
}

const todayIso = () => {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
};

/**
 * The school's "Daily Summary Report": every class-section for one day with
 * present / absent / absentee admission numbers / leave / holiday / total / %.
 * The Excel download matches the sheet the office prints today.
 */
export function DailySummaryPanel() {
  const [date, setDate] = useState(todayIso());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const load = useCallback(async (forDate: string) => {
    setIsLoading(true);
    setError(null);
    try {
      setSummary(await apiRequest<Summary>(`/attendance/daily-summary?date=${forDate}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the daily summary.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(date);
  }, [date, load]);

  const download = async () => {
    setIsDownloading(true);
    setError(null);
    try {
      await downloadWorkbook(`/excel/daily-summary?date=${date}`, `daily-summary-${date}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setIsDownloading(false);
    }
  };

  const th = "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Daily Summary Report</h3>
          <p className="mt-0.5 text-[11.5px] text-slate-500">
            Class-by-class attendance for the day, in the school&apos;s report format.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            max={todayIso()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-[var(--fg-ink)] outline-none focus:border-[var(--fg-ink)]"
            aria-label="Report date"
          />
          <button
            onClick={download}
            disabled={isDownloading}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            {isDownloading ? <SpinnerGap size={14} className="animate-spin" /> : <DownloadSimple size={14} weight="bold" />}
            Excel
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-[var(--fg-line)] bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--fg-line)] bg-[#F6F7F9]">
              <th className={th}>Class</th>
              <th className={`${th} text-center`}>Present</th>
              <th className={`${th} text-center`}>Absent</th>
              <th className={th}>Adm No. of the Absentee</th>
              <th className={`${th} text-center`}>Leave</th>
              <th className={`${th} text-center`}>Holiday</th>
              <th className={`${th} text-center`}>Total</th>
              <th className={`${th} text-center`}>%</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">Loading...</td>
              </tr>
            ) : (
              summary?.rows.map((r) => (
                <tr key={r.label} className="border-b border-[var(--fg-line)] last:border-b-0">
                  <td className="px-3 py-2 font-semibold text-[var(--fg-ink)]">{r.label}</td>
                  <td className="px-3 py-2 text-center">{r.present}</td>
                  <td className="px-3 py-2 text-center">{r.absent}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {r.marked ? r.absentees.join(", ") : <span className="text-slate-400">Attendance Not Marked</span>}
                  </td>
                  <td className="px-3 py-2 text-center">{r.leave}</td>
                  <td className="px-3 py-2 text-center">{r.holiday}</td>
                  <td className="px-3 py-2 text-center">{r.total}</td>
                  <td className="px-3 py-2 text-center font-semibold">{r.percent}%</td>
                </tr>
              ))
            )}
          </tbody>
          {summary && !isLoading ? (
            <tfoot>
              <tr className="bg-[#F6F7F9] font-bold text-[var(--fg-ink)]">
                <td className="px-3 py-2.5">Total</td>
                <td className="px-3 py-2.5 text-center">{summary.totals.present}</td>
                <td className="px-3 py-2.5 text-center">{summary.totals.absent}</td>
                <td />
                <td className="px-3 py-2.5 text-center">{summary.totals.leave}</td>
                <td className="px-3 py-2.5 text-center">{summary.totals.holiday}</td>
                <td className="px-3 py-2.5 text-center">{summary.totals.total}</td>
                <td className="px-3 py-2.5 text-center">{summary.totals.percent}%</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
