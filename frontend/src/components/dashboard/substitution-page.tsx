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
  pending: "text-orange-500",
  approved: "text-blue-500",
  completed: "text-emerald-500",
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
    <PageSection
      eyebrow="Schedule Coordination"
      title="Substitution Management"
      description="Request coverage for a class you cannot take and see the status of your recent requests."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Create Request */}
        <div className="lg:col-span-8 space-y-8">
          <div className="rounded-[2.5rem] border border-slate-100 bg-white p-10 shadow-[0_24px_70px_rgba(15,23,42,0.05)]">
            <h3 className="text-xl font-bold text-slate-900 mb-2 flex items-center gap-2">
              <Plus size={24} className="text-[#FF7F50]" weight="bold" />
              New Substitution Request
            </h3>
            <p className="text-xs text-slate-400 font-medium mb-8">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>

            <AnimatePresence mode="wait">
              {!isSent ? (
                <motion.div
                  key="form"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-10"
                >
                  {/* Step 1: My periods today */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-4">
                      1. Select Your Period
                    </label>

                    {isLoading ? (
                      <div className="flex items-center gap-3 py-8 text-slate-400 text-sm font-bold">
                        <div className="w-5 h-5 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                        Loading your timetable…
                      </div>
                    ) : myPeriods.length === 0 ? (
                      <div className="p-8 text-center border-2 border-dashed border-slate-100 rounded-[2rem]">
                        <Calendar size={40} weight="duotone" className="mx-auto text-slate-200 mb-3" />
                        <div className="text-slate-400 font-bold text-sm">
                          No classes scheduled for you today.
                        </div>
                        <div className="text-slate-300 text-xs mt-1">
                          Nothing to cover — enjoy the free period.
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {myPeriods.map((p) => {
                          const alreadyRequested = requestedPeriods.has(p.period);
                          return (
                            <button
                              key={p.id}
                              onClick={() => !alreadyRequested && findSubstitutes(p)}
                              disabled={alreadyRequested}
                              className={`p-6 rounded-3xl border-2 text-left transition-all ${
                                selectedPeriod?.id === p.id
                                  ? "border-[#FF7F50] bg-[#FF7F50]/5"
                                  : alreadyRequested
                                    ? "border-slate-50 bg-slate-50/60 opacity-60 cursor-not-allowed"
                                    : "border-slate-50 hover:border-slate-100"
                              }`}
                            >
                              <div className="flex items-center justify-between mb-3">
                                <Clock
                                  size={20}
                                  className={
                                    selectedPeriod?.id === p.id ? "text-[#FF7F50]" : "text-slate-300"
                                  }
                                />
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
                                  {p.time || `Period ${p.period}`}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="font-bold text-slate-900">{p.subject}</div>
                                  <div className="text-xs text-slate-500">{p.grade}</div>
                                </div>
                                {alreadyRequested && (
                                  <span className="text-[9px] font-black uppercase tracking-widest text-orange-500 bg-orange-50 px-2 py-1 rounded-full">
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
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-4">
                      2. Available Staff {selectedPeriod ? `· Period ${selectedPeriod.period}` : ""}
                    </label>

                    {isFinding ? (
                      <div className="flex items-center gap-3 py-6 text-slate-400 text-sm font-bold">
                        <div className="w-5 h-5 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                        Checking who is free…
                      </div>
                    ) : available.length === 0 ? (
                      <div className="p-8 text-center border-2 border-dashed border-slate-100 rounded-[2rem]">
                        <Warning size={40} weight="duotone" className="mx-auto text-slate-200 mb-3" />
                        <div className="text-slate-400 font-bold text-sm">
                          {selectedPeriod ? "No free teachers found for this period." : "Pick a period above."}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {available.map((staff) => (
                          <div
                            key={staff.id}
                            className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-100 group hover:bg-white hover:shadow-lg transition-all"
                          >
                            <div className="flex items-center gap-4">
                              <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                                <UserCircle size={24} weight="duotone" />
                              </div>
                              <div>
                                <div className="text-sm font-bold text-slate-900">{staff.name}</div>
                                <div className="text-[10px] text-slate-400 font-bold uppercase">
                                  {staff.dept}
                                  {staff.specialization ? ` • ${staff.specialization}` : ""}
                                  {staff.score > 0 ? " • Best match" : ""}
                                </div>
                              </div>
                            </div>
                            <button
                              onClick={() => handleRequest(staff)}
                              disabled={isRequesting}
                              className="px-6 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all disabled:opacity-50"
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
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center py-10"
                >
                  <div className="h-20 w-20 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto mb-6">
                    <CheckCircle size={48} weight="fill" />
                  </div>
                  <h4 className="text-2xl font-bold text-slate-900 mb-2">Request Sent</h4>
                  <p className="text-slate-500 max-w-sm mx-auto mb-8">
                    Your substitution request for {selectedPeriod?.subject} ({selectedPeriod?.grade}) has
                    been sent. It stays pending until the office approves it.
                  </p>
                  <button
                    onClick={reset}
                    className="px-8 py-3 bg-[#FF7F50] text-white rounded-2xl font-bold text-sm shadow-lg shadow-[#FF7F50]/20 hover:bg-[#e66a3e] transition-all"
                  >
                    Create Another Request
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: History & Logs */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-[2rem] border border-slate-100 bg-white p-8 shadow-[0_24px_70px_rgba(15,23,42,0.05)]">
            <h3 className="text-lg font-bold text-slate-900 mb-8 flex items-center gap-2">
              <ArrowsLeftRight size={24} className="text-[#FF7F50]" weight="duotone" />
              Recent History
            </h3>
            <div className="space-y-4 max-h-[420px] overflow-y-auto pr-2 custom-scrollbar">
              {history.length === 0 ? (
                <div className="text-center py-8">
                  <Clock size={32} weight="duotone" className="mx-auto text-slate-200 mb-3" />
                  <p className="text-[10px] font-bold text-slate-300 uppercase">
                    No substitution requests yet
                  </p>
                </div>
              ) : (
                history.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-100"
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="text-xs font-bold text-slate-900">{log.suggestedTeacher}</div>
                      <span className="text-[10px] text-slate-400 font-medium">{log.date}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-500 uppercase font-bold">
                        Covered period {log.period}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-widest ${
                          STATUS_STYLES[log.status] ?? "text-slate-400"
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

          <div className="rounded-[2rem] bg-slate-900 p-8 text-white">
            <div className="flex items-center gap-3 mb-4">
              <Warning size={24} className="text-[#FF7F50]" />
              <h4 className="font-bold">Urgent Need?</h4>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed mb-6">
              If you have an emergency and need immediate coverage, please contact the Office Admin
              directly via the Chat system.
            </p>
            <a
              href="/dashboard/chat"
              className="w-full py-3 bg-white/10 rounded-xl text-xs font-bold hover:bg-white/20 transition-all flex items-center justify-center gap-2"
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
