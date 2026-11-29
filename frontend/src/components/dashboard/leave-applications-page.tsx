"use client";

import { useEffect, useState } from "react";
import { formatDate } from "../../lib/screen-names";
import { motion } from "framer-motion";
import { CheckCircle, XCircle, Clock, SpinnerGap, PaperPlaneTilt, ArrowSquareOut } from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";

interface LeaveApplication {
  id: string;
  studentName: string;
  class: string;
  section: string;
  startDate: string;
  endDate: string;
  reason: string;
  documentUrl: string | null;
  status: string;
  adminNote: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string };
}

const statusPill = (s: string) =>
  s === "approved"
    ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
    : s === "rejected"
      ? "bg-[var(--fg-ink)] text-white"
      : "border border-dashed border-slate-300 text-slate-600";

export function LeaveApplicationsPage() {
  const { session } = useAuth();
  const [leaves, setLeaves] = useState<LeaveApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  const load = async () => {
    if (!session?.accessToken) return;
    setLoading(true);
    try {
      const data = await apiRequest<LeaveApplication[]>("/leaves", {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setLeaves(data);
    } catch { showToast("Failed to load applications.", false); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [session?.accessToken]);

  const resolve = async (id: string, status: "approved" | "rejected") => {
    if (!session?.accessToken) return;
    setActionId(id);
    try {
      await apiRequest(`/leaves/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({ status, adminNote: noteInputs[id] || "" }),
      });
      showToast(`Leave ${status}.`, true);
      await load();
    } catch { showToast("Action failed.", false); }
    finally { setActionId(null); }
  };

  const filtered = filter === "all" ? leaves : leaves.filter((l) => l.status === filter);
  const counts = {
    all: leaves.length,
    pending: leaves.filter((l) => l.status === "pending").length,
    approved: leaves.filter((l) => l.status === "approved").length,
    rejected: leaves.filter((l) => l.status === "rejected").length,
  };

  return (
    <PageSection card
      eyebrow="Student Management"
      title="Leave Applications"
      description="Review and approve or reject student leave requests submitted by parents."
      tabs={
        <>
          {(["all", "pending", "approved", "rejected"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`h-8 px-4 rounded-full text-[12.5px] capitalize transition-all ${
                filter === f
                  ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 font-semibold"
                  : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {f} <span className="ml-1 opacity-70">({counts[f]})</span>
            </button>
          ))}
        </>
      }
    >
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
          className={`fixed top-5 right-5 z-[9999] flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold shadow-lg border ${
            toast.ok ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border-orange-200" : "bg-[var(--fg-ink)] text-white border-[var(--fg-ink)]"
          }`}
        >
          {toast.ok ? <CheckCircle size={16} weight="fill" /> : <XCircle size={16} weight="fill" />}
          {toast.msg}
        </motion.div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><SpinnerGap size={28} className="animate-spin text-[var(--fg-orange)]" /></div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-slate-400 gap-3">
          <PaperPlaneTilt size={40} weight="duotone" className="opacity-40" />
          <p className="text-[13px] font-semibold">No {filter === "all" ? "" : filter} applications.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((leave, i) => (
            <motion.div
              key={leave.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="bg-white rounded-2xl border border-[var(--fg-line)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] flex items-center justify-center font-bold text-[13px]">
                      {leave.studentName.charAt(0)}
                    </div>
                    <div>
                      <p className="font-bold text-[var(--fg-ink)] text-[15px] leading-none">{leave.studentName}</p>
                      <p className="text-xs text-slate-500 mt-1">Class {leave.class}-{leave.section} · {leave.user.email}</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 mt-2">Submitted {formatDate(leave.createdAt)}</p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${statusPill(leave.status)}`}>
                  {leave.status}
                </span>
              </div>

              {/* Details grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                <div className="bg-[#F6F7F9] rounded-xl px-3 py-2 border border-[var(--fg-line)]">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500 mb-0.5">From</p>
                  <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{formatDate(leave.startDate)}</p>
                </div>
                <div className="bg-[#F6F7F9] rounded-xl px-3 py-2 border border-[var(--fg-line)]">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500 mb-0.5">To</p>
                  <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{formatDate(leave.endDate)}</p>
                </div>
                {leave.documentUrl && (
                  <a href={leave.documentUrl} target="_blank" rel="noreferrer"
                    className="bg-white rounded-xl px-3 py-2 border border-slate-200 flex items-center gap-2 hover:bg-slate-50 transition-colors"
                  >
                    <ArrowSquareOut size={15} className="text-[var(--fg-orange-deep)]" />
                    <p className="font-semibold text-[var(--fg-ink)] text-[13px]">View Document</p>
                  </a>
                )}
              </div>
              <div className="bg-[#F6F7F9] rounded-xl px-3 py-2 border border-[var(--fg-line)] mb-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500 mb-0.5">Reason</p>
                <p className="text-[13px] text-slate-700 leading-relaxed">{leave.reason}</p>
              </div>

              {leave.adminNote && (
                <p className="text-xs text-slate-500 italic mb-3">Admin note: {leave.adminNote}</p>
              )}

              {leave.status === "pending" && (
                <>
                  <div className="mb-3">
                    <input
                      type="text"
                      placeholder="Add an optional note for the parent..."
                      value={noteInputs[leave.id] || ""}
                      onChange={(e) => setNoteInputs({ ...noteInputs, [leave.id]: e.target.value })}
                      className="w-full h-[34px] bg-[#F6F7F9] border border-[var(--fg-line)] rounded-lg px-3 text-[13px] text-slate-800 outline-none focus:border-[var(--fg-orange)] transition-all"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => resolve(leave.id, "approved")}
                      disabled={actionId === leave.id}
                      className="flex h-9 items-center gap-2 px-4 rounded-lg bg-[var(--fg-ink)] hover:bg-slate-800 text-white font-semibold text-[13px] transition-all disabled:opacity-50"
                    >
                      {actionId === leave.id ? <SpinnerGap size={15} className="animate-spin" /> : <CheckCircle size={15} weight="bold" />}
                      Approve
                    </button>
                    <button
                      onClick={() => resolve(leave.id, "rejected")}
                      disabled={actionId === leave.id}
                      className="flex h-9 items-center gap-2 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[13px] transition-all disabled:opacity-50"
                    >
                      {actionId === leave.id ? <SpinnerGap size={15} className="animate-spin" /> : <XCircle size={15} weight="bold" />}
                      Reject
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </PageSection>
  );
}
