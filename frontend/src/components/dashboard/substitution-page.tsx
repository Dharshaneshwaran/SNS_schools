"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowsLeftRight,
  UserCircle,
  CheckCircle,
  Clock,
  Warning,
  Plus,
  Calendar,
  ChatCircleDots,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";
import {
  createSubstitution,
  getAvailableSubstitutes,
  getSubstitutions,
} from "../../services/substitutions-service";
import { toast } from "sonner";

type MyPeriod = {
  id: string;
  period: number;
  time: string;
  subject: string;
  grade: string;
};

type TimetablePeriod = {
  id: string | number;
  period: number | string;
  time?: string;
  subject?: string;
  grade?: string;
  teacherId: string;
};

type Substitute = {
  id: string;
  name: string;
  dept: string;
  specialization?: string;
  score: number;
};

type HistoryItem = {
  id: string;
  date: string;
  period: number;
  absentTeacherId: string;
  absentTeacher: string;
  suggestedTeacher: string;
  status: string;
  mode: string;
};

const STATUS_STYLES: Record<string, string> = {
  pending: "border border-dashed border-slate-300 text-slate-600",
  approved: "bg-[var(--fg-ink)] text-white",
  completed: "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]",
};

export function SubstitutionPage() {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const today = new Date().toISOString().split("T")[0];
  const weekday = new Date().toLocaleDateString("en-US", { weekday: "long" });

  const [isLoading, setIsLoading] = useState(true);
  const [myPeriods, setMyPeriods] = useState<MyPeriod[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [selectedPeriod, setSelectedPeriod] = useState<MyPeriod | null>(null);
  const [available, setAvailable] = useState<Substitute[]>([]);
  const [isFinding, setIsFinding] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isSent, setIsSent] = useState(false);

  // Periods of mine that already have a request filed today.
  const requestedPeriods = new Set(
    history.filter((h) => h.date === today && h.absentTeacherId === userId).map((h) => h.period),
  );

  useEffect(() => {
    if (!userId) return;
    const load = async () => {
      try {
        const [timetable, subs] = await Promise.all([
          apiRequest<{ schedule?: { day: string; periods: TimetablePeriod[] }[] }>("/timetable"),
          getSubstitutions() as Promise<{ requests?: HistoryItem[] }>,
        ]);

        // My classes today (the API groups the week by weekday name).
        const todaySchedule = (timetable?.schedule ?? []).find((d) => d.day === weekday);
        const mine = (todaySchedule?.periods ?? [])
          .filter((p) => p.teacherId === userId)
          .map((p) => ({
            id: String(p.id),
            period: Number(p.period),
            time: p.time || "",
            subject: p.subject || "—",
            grade: p.grade || "",
          }))
          .sort((a, b) => a.period - b.period);
        setMyPeriods(mine);

        setHistory((subs?.requests ?? []).filter((r) => r.absentTeacherId === userId));
      } catch (err) {
        console.error("Failed to load substitution data", err);
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [userId, weekday]);

  // Look up who can cover when a period is picked (a sequence guard drops
  // stale responses if the teacher clicks another period meanwhile).
  const findSeq = useRef(0);
  const findSubstitutes = async (period: MyPeriod) => {
    if (!userId) return;
    const seq = ++findSeq.current;
    setSelectedPeriod(period);
    setIsFinding(true);
    setAvailable([]);
    try {
      const list = await getAvailableSubstitutes(today, period.period, userId);
      if (seq !== findSeq.current) return;
      setAvailable(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Failed to fetch available substitutes", err);
      if (seq === findSeq.current) setAvailable([]);
    } finally {
      if (seq === findSeq.current) setIsFinding(false);
    }
  };

  const refreshHistory = async () => {
    try {
      const subs = (await getSubstitutions()) as { requests?: HistoryItem[] };
      setHistory((subs?.requests ?? []).filter((r) => r.absentTeacherId === userId));
    } catch {
      /* keep the current list */
    }
  };

  const handleRequest = async (substitute: Substitute) => {
    if (!selectedPeriod || !userId) return;
    setIsRequesting(true);
    try {
      await createSubstitution({
        date: today,
        period: selectedPeriod.period,
        absentTeacherId: userId,
        substituteTeacherId: substitute.id,
        notes: "Coverage request (teacher)",
      });
      setIsSent(true);
      toast.success(`Request sent to ${substitute.name}`);
      await refreshHistory();
    } catch (err) {
      console.error("Failed to request substitution", err);
      toast.error("Could not send the request. Try again.");
    } finally {
      setIsRequesting(false);
    }
  };

  const reset = () => {
    setIsSent(false);
    setSelectedPeriod(null);
    setAvailable([]);
  };

  return (
    <PageSection card
      eyebrow="Schedule Coordination"
      title="Substitutions"
      description="Request coverage for a class you cannot take and see the status of your recent requests."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Create Request */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-5">
            <div className="flex items-end justify-between border-b border-[var(--fg-line)] pb-2.5 mb-4">
              <div>
                <h3 className="text-[15px] font-bold text-[var(--fg-ink)] flex items-center gap-1.5">
                  <Plus size={14} className="text-[var(--fg-orange)]" weight="bold" />
                  New Substitution Request
                </h3>
                <p className="text-[11.5px] text-slate-500">
                  {new Date().toLocaleDateString("en-IN", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {!isSent ? (
                <motion.div
                  key="form"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-5"
                >
                  {/* Step 1: My periods today */}
                  <div>
                    <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.1em] mb-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-ink)]" />
                      1. Select Your Period
                    </label>

                    {isLoading ? (
                      <div className="flex items-center gap-3 py-6 text-slate-500 text-[13px]">
                        <div className="w-4 h-4 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                        Loading your timetable…
                      </div>
                    ) : myPeriods.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center">
                        <Calendar size={28} weight="duotone" className="mx-auto text-slate-300 mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          No classes scheduled for you today.
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          Nothing to cover — enjoy the free period.
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {myPeriods.map((p) => {
                          const alreadyRequested = requestedPeriods.has(p.period);
                          return (
                            <button
                              key={p.id}
                              onClick={() => !alreadyRequested && findSubstitutes(p)}
                              disabled={alreadyRequested}
                              className={`p-3.5 rounded-xl border text-left transition-colors ${
                                selectedPeriod?.id === p.id
                                  ? "border-orange-200 bg-[var(--fg-orange-soft)]/50"
                                  : alreadyRequested
                                    ? "border-[var(--fg-line)] bg-slate-50 opacity-60 cursor-not-allowed"
                                    : "border-[var(--fg-line)] hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex items-center justify-between mb-2">
                                <Clock
                                  size={16}
                                  className={
                                    selectedPeriod?.id === p.id ? "text-[var(--fg-orange)]" : "text-slate-400"
                                  }
                                />
                                <span className="text-[11px] font-medium text-slate-500">
                                  {p.time || `Period ${p.period}`}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{p.subject}</div>
                                  <div className="text-xs text-slate-500">{p.grade}</div>
                                </div>
                                {alreadyRequested && (
                                  <span className="rounded-full bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
                                    Requested
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Step 2: Available staff */}
                  <div
                    className={
                      selectedPeriod ? "opacity-100" : "opacity-30 pointer-events-none transition-opacity"
                    }
                  >
                    <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.1em] mb-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />
                      2. Available Staff {selectedPeriod ? `· Period ${selectedPeriod.period}` : ""}
                    </label>

                    {isFinding ? (
                      <div className="flex items-center gap-3 py-6 text-slate-500 text-[13px]">
                        <div className="w-4 h-4 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                        Checking who is free…
                      </div>
                    ) : available.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center">
                        <Warning size={28} weight="duotone" className="mx-auto text-slate-300 mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          {selectedPeriod ? "No free teachers found for this period." : "Pick a period above."}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {available.map((staff) => (
                          <div
                            key={staff.id}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--fg-line)] bg-white hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-8 w-8 shrink-0 rounded-full bg-[#F6F7F9] flex items-center justify-center text-slate-400">
                                <UserCircle size={20} weight="duotone" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{staff.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {staff.dept}
                                  {staff.specialization ? ` • ${staff.specialization}` : ""}
                                  {staff.score > 0 ? " • Best match" : ""}
                                </div>
                              </div>
                            </div>
                            <button
                              onClick={() => handleRequest(staff)}
                              disabled={isRequesting}
                              className="h-8 rounded-lg bg-[var(--fg-ink)] px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                            >
                              {isRequesting ? "Sending..." : "Request"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center py-8"
                >
                  <div className="h-14 w-14 rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] flex items-center justify-center mx-auto mb-4">
                    <CheckCircle size={32} weight="fill" />
                  </div>
                  <h4 className="text-[15px] font-bold text-[var(--fg-ink)] mb-1">Request Sent</h4>
                  <p className="text-[12.5px] text-slate-500 max-w-sm mx-auto mb-5">
                    Your substitution request for {selectedPeriod?.subject} ({selectedPeriod?.grade}) has
                    been sent. It stays pending until the office approves it.
                  </p>
                  <button
                    onClick={reset}
                    className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
                  >
                    Create Another Request
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: History & Logs */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-4">
            <h3 className="text-[15px] font-bold text-[var(--fg-ink)] border-b border-[var(--fg-line)] pb-2.5 mb-3 flex items-center gap-1.5">
              <ArrowsLeftRight size={16} className="text-[var(--fg-orange)]" weight="duotone" />
              Recent History
            </h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
              {history.length === 0 ? (
                <div className="text-center py-8">
                  <Clock size={24} weight="duotone" className="mx-auto text-slate-300 mb-2" />
                  <p className="text-xs text-slate-500">
                    No substitution requests yet
                  </p>
                </div>
              ) : (
                history.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-[var(--fg-line)] bg-white"
                  >
                    <div className="flex justify-between items-start mb-1.5">
                      <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{log.suggestedTeacher}</div>
                      <span className="text-[11px] text-slate-500">{log.date}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] text-slate-500">
                        Covered period {log.period}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          STATUS_STYLES[log.status] ?? "border border-dashed border-slate-300 text-slate-500"
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-4">
            <div className="flex items-center gap-2 mb-2">
              <Warning size={18} className="text-[var(--fg-orange)]" />
              <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">Urgent Need?</h4>
            </div>
            <p className="text-[12.5px] text-slate-500 leading-snug mb-3">
              If you have an emergency and need immediate coverage, please contact the Office Admin
              directly via the Chat system.
            </p>
            <a
              href="/dashboard/chat"
              className="h-9 w-full rounded-lg bg-[var(--fg-ink)] text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
            >
              <ChatCircleDots size={16} weight="duotone" />
              Contact Admin
            </a>
          </div>
        </div>
      </div>
    </PageSection>
  );
}
