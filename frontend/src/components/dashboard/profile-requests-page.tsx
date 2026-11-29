"use client";

import { useEffect, useState } from "react";
import { formatDate } from "../../lib/screen-names";
import { motion } from "framer-motion";
import { CheckCircle, XCircle, Clock, SpinnerGap, IdentificationCard } from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";

interface ProfileRequest {
  id: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
  changes: Record<string, string>;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

const statusPillCls = (s: string) =>
  s === "approved"
    ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
    : s === "rejected"
      ? "bg-[var(--fg-ink)] text-white"
      : "border border-dashed border-slate-300 text-slate-600";

export function ProfileRequestsPage() {
  const { session } = useAuth();
  const [requests, setRequests] = useState<ProfileRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchRequests = async () => {
    if (!session?.accessToken) return;
    setLoading(true);
    try {
      const data = await apiRequest<ProfileRequest[]>("/auth/profile-requests", {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setRequests(data);
    } catch {
      showToast("Failed to load profile requests.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchRequests(); }, [session?.accessToken]);

  const handleResolve = async (id: string, action: "approved" | "rejected") => {
    if (!session?.accessToken) return;
    setActionId(id);
    try {
      await apiRequest(`/auth/profile-requests/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({ action, adminNote: noteInputs[id] || "" }),
      });
      showToast(`Request ${action} successfully.`, "success");
      await fetchRequests();
    } catch {
      showToast("Action failed. Please try again.", "error");
    } finally {
      setActionId(null);
    }
  };

  const pending = requests.filter((r) => r.status === "pending");
  const resolved = requests.filter((r) => r.status !== "pending");

  return (
    <PageSection card
      eyebrow="User Management"
      title="Profile Requests"
      description="Review and approve or reject parent profile change requests."
    >
      {/* Toast */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}
          className={`fixed top-5 right-5 z-[9999] flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] font-semibold shadow-lg ${
            toast.type === "success"
              ? "bg-[var(--fg-ink)] text-white"
              : "border border-[var(--fg-line)] bg-white text-[var(--fg-ink)]"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle size={18} weight="fill" className="text-[var(--fg-orange)]" />
          ) : (
            <XCircle size={18} weight="fill" className="text-rose-500" />
          )}
          {toast.message}
        </motion.div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <SpinnerGap size={32} className="animate-spin text-[var(--fg-orange)]" />
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-12 text-center text-slate-400">
          <IdentificationCard size={44} weight="duotone" className="mx-auto mb-2 opacity-40" />
          <p className="text-sm font-semibold text-slate-600">No profile update requests yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {pending.length > 0 && (
            <section>
              <h3 className="mb-3 flex items-center gap-2 border-b border-[var(--fg-line)] pb-2.5 text-[15px] font-bold text-[var(--fg-ink)]">
                <Clock size={15} weight="bold" className="text-[var(--fg-orange)]" /> Pending
                <span className="rounded-full bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--fg-orange-deep)]">
                  {pending.length}
                </span>
              </h3>
              <div className="space-y-3">
                {pending.map((req, i) => (
                  <motion.div
                    key={req.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06 }}
                    className="rounded-2xl border border-[var(--fg-line)] bg-white p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[15px] font-bold text-[var(--fg-ink)]">{req.user.name}</p>
                        <p className="text-[12.5px] text-slate-500">{req.user.email} · <span className="capitalize">{req.user.role}</span></p>
                        <p className="mt-0.5 text-[11.5px] text-slate-400">{new Date(req.createdAt).toLocaleString()}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusPillCls(req.status)}`}>
                        {req.status}
                      </span>
                    </div>

                    <div className="mb-4 grid grid-cols-1 gap-2 md:grid-cols-2">
                      {Object.entries(req.changes).map(([field, value]) => (
                        <div key={field} className="rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2">
                          <p className="mb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">{field}</p>
                          <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mb-3">
                      <label className="mb-1 block text-xs font-medium text-slate-600">Admin Note (optional)</label>
                      <input
                        type="text"
                        placeholder="Add a note for the parent..."
                        value={noteInputs[req.id] || ""}
                        onChange={(e) => setNoteInputs({ ...noteInputs, [req.id]: e.target.value })}
                        className="h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors placeholder:text-slate-400 focus:border-[var(--fg-orange)] focus:bg-white"
                      />
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleResolve(req.id, "approved")}
                        disabled={actionId === req.id}
                        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                      >
                        {actionId === req.id ? <SpinnerGap size={14} className="animate-spin" /> : <CheckCircle size={14} weight="bold" />}
                        Approve
                      </button>
                      <button
                        onClick={() => handleResolve(req.id, "rejected")}
                        disabled={actionId === req.id}
                        className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                      >
                        {actionId === req.id ? <SpinnerGap size={14} className="animate-spin" /> : <XCircle size={14} weight="bold" />}
                        Reject
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </section>
          )}

          {resolved.length > 0 && (
            <section>
              <h3 className="mb-3 flex items-center gap-2 border-b border-[var(--fg-line)] pb-2.5 text-[15px] font-bold text-[var(--fg-ink)]">
                Resolved
                <span className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-500">
                  {resolved.length}
                </span>
              </h3>
              <div className="space-y-2">
                {resolved.map((req) => (
                  <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--fg-line)] bg-white px-4 py-3">
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{req.user.name}</p>
                      <p className="text-[11.5px] text-slate-500">{formatDate(req.createdAt)}</p>
                      {req.adminNote && <p className="mt-1 text-[11.5px] italic text-slate-500">Note: {req.adminNote}</p>}
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusPillCls(req.status)}`}>
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </PageSection>
  );
}
