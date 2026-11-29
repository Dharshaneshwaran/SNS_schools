"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  ArrowsLeftRight, 
  UserCircle, 
  MagnifyingGlass, 
  CheckCircle,
  Clock,
  Warning,
  Plus,
  Calendar,
  UserFocus,
  Sparkle,
  TrendUp,
  XCircle,
  Selection,
  Faders,
  ArrowRight
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { getUsersDirectory } from "../../services/users-service";
import { getAvailableSubstitutes, createSubstitution, getSubstitutions } from "../../services/substitutions-service";

export function SubstitutionsPage() {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({ pendingApproval: 0, emergencyReplacements: 0, autoAssigned: 0 });
  
  const [step, setStep] = useState(1);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedTeacher, setSelectedTeacher] = useState<any>(null);
  const [selectedPeriods, setSelectedPeriods] = useState<number[]>([]);
  const [availableSubstitutes, setAvailableSubstitutes] = useState<any[]>([]);
  
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [users, subs] = await Promise.all([
          getUsersDirectory(),
          getSubstitutions()
        ]);
        setTeachers(users.filter((u: any) => u.role === 'teacher'));
        setHistory((subs as any).requests);
        setSummary((subs as any).summary);
      } catch (err) {
        console.error("Failed to fetch data", err);
      }
    };
    fetchData();
  }, []);

  const togglePeriod = (period: number) => {
    setSelectedPeriods(prev => 
      prev.includes(period) ? prev.filter(p => p !== period) : [...prev, period]
    );
  };

  const selectAllPeriods = () => {
    if (selectedPeriods.length === 8) {
      setSelectedPeriods([]);
    } else {
      setSelectedPeriods([1, 2, 3, 4, 5, 6, 7, 8]);
    }
  };

  const handleFetchAvailable = async () => {
    if (selectedPeriods.length === 0) return;
    setIsLoading(true);
    try {
      // Fetch available substitutes for EACH period and find the intersection
      const results = await Promise.all(
        selectedPeriods.map(p => getAvailableSubstitutes(selectedDate, p, selectedTeacher.id))
      );
      
      // Find teachers who are available in ALL selected periods
      const intersection = results.reduce((acc, current) => {
        if (acc === null) return current;
        const currentIds = current.map((t: any) => t.id);
        return acc.filter((t: any) => currentIds.includes(t.id));
      }, null as any[] | null) || [];

      setAvailableSubstitutes(intersection);
      setStep(3);
    } catch (err) {
      console.error("Failed to fetch available substitutes", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAssign = async (substituteId: string) => {
    setIsSubmitting(true);
    try {
      // Loop through all selected periods and create substitutions
      await Promise.all(selectedPeriods.map(period => 
        createSubstitution({
          date: selectedDate,
          period: period,
          absentTeacherId: selectedTeacher.id,
          substituteTeacherId: substituteId,
          notes: "Manual Assignment (Bulk)",
        })
      ));
      
      setIsSuccess(true);
      // Refresh history
      const subs = await getSubstitutions() as any;
      setHistory(subs.requests);
      setSummary(subs.summary);
    } catch (err) {
      console.error("Failed to assign substitute", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setSelectedTeacher(null);
    setSelectedPeriods([]);
    setAvailableSubstitutes([]);
    setIsSuccess(false);
  };

  const filteredTeachers = teachers.filter(t => 
    t.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    t.department.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const fieldCls =
    "w-full h-[34px] rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] pl-9 pr-3 text-[13px] text-[var(--fg-ink)] placeholder:text-slate-400 outline-none transition-colors focus:border-[var(--fg-orange)] focus:bg-white";
  const labelCls = "flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.1em]";

  const statCells = [
    { label: "Pending Requests", value: summary.pendingApproval, dot: "bg-[var(--fg-orange)]", warm: true, tag: undefined as string | undefined },
    { label: "Emergency Replacements", value: summary.emergencyReplacements, dot: "bg-[var(--fg-ink)]", warm: false, tag: undefined as string | undefined },
    { label: "Auto Assignments", value: summary.autoAssigned, dot: "bg-slate-400", warm: false, tag: undefined as string | undefined },
  ];
  const statTotal =
    (Number(summary.pendingApproval) || 0) +
    (Number(summary.emergencyReplacements) || 0) +
    (Number(summary.autoAssigned) || 0);
  const statPct = (n: number) => (statTotal ? Math.round(((Number(n) || 0) / statTotal) * 100) : 0);

  return (
    <PageSection card
      eyebrow="Admin Operations"
      title="Substitutions"
      description="Manage staff absences by intelligently assigning available substitutes based on timetable and specialization."
    >
      {/* Stats Overview */}
      <div className="mb-4 overflow-hidden rounded-xl border border-[var(--fg-line)]">
        <div className="grid grid-cols-1 divide-y divide-[var(--fg-line)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {statCells.map((stat) => (
            <div key={stat.label} className="px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${stat.dot}`} />
                  {stat.label}
                </p>
                {stat.tag ? (<span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    stat.warm
                      ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
                      : "border border-dashed border-slate-300 text-slate-500"
                  }`}
                >
                  {stat.tag}
                </span>) : null}
              </div>
              <p className="mt-1 text-[26px] font-bold leading-none text-[var(--fg-ink)]">{stat.value}</p>
            </div>
          ))}
        </div>
        <div className="flex h-[3px] w-full bg-slate-200">
          <div className="bg-[var(--fg-orange)]" style={{ width: `${statPct(summary.pendingApproval)}%` }} />
          <div className="bg-[var(--fg-ink)]" style={{ width: `${statPct(summary.emergencyReplacements)}%` }} />
          <div className="bg-slate-400" style={{ width: `${statPct(summary.autoAssigned)}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* Wizard Column */}
        <div className="lg:col-span-8">
           <div className="bg-white rounded-2xl border border-[var(--fg-line)] overflow-hidden">
              <div className="p-5">
                <div className="flex items-center justify-between border-b border-[var(--fg-line)] pb-2.5 mb-4">
                  <h3 className="text-[15px] font-bold text-[var(--fg-ink)] flex items-center gap-1.5">
                    <Selection size={16} className="text-[var(--fg-orange)]" weight="fill" />
                    New Assignment Wizard
                  </h3>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map((s) => (
                      <div key={s} className={`h-[3px] w-8 rounded-full transition-all duration-500 ${step >= s ? "bg-[var(--fg-orange)]" : "bg-slate-200"}`} />
                    ))}
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {!isSuccess ? (
                    <motion.div
                      key={step}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      className="space-y-4"
                    >
                      {step === 1 && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <label className={labelCls}>Assignment Date</label>
                              <div className="relative">
                                <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input 
                                  type="date" 
                                  value={selectedDate}
                                  onChange={(e) => setSelectedDate(e.target.value)}
                                  className={fieldCls}
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <label className={labelCls}>Search Teacher</label>
                              <div className="relative">
                                <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input 
                                  type="text" 
                                  placeholder="Search by name or dept..." 
                                  value={searchQuery}
                                  onChange={(e) => setSearchQuery(e.target.value)}
                                  className={fieldCls}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar">
                            {filteredTeachers.map((t) => (
                              <button
                                key={t.id}
                                onClick={() => { setSelectedTeacher(t); setStep(2); }}
                                className={`p-3 rounded-xl border text-left transition-colors flex items-center gap-3 ${
                                  selectedTeacher?.id === t.id ? "border-orange-200 bg-[var(--fg-orange-soft)]/50" : "border-[var(--fg-line)] bg-white hover:bg-slate-50"
                                }`}
                              >
                                <div className="w-8 h-8 shrink-0 rounded-full bg-[#F6F7F9] flex items-center justify-center text-slate-400">
                                  <UserCircle size={20} weight="duotone" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{t.name}</div>
                                  <div className="text-[11px] text-slate-500">{t.department} • {t.teacherProfile?.specialization || 'General'}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {step === 2 && (
                        <div className="space-y-4">
                          <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--fg-orange-soft)]/50 border border-orange-200">
                            <div className="w-9 h-9 rounded-lg bg-[var(--fg-orange)] text-white flex items-center justify-center">
                              <UserFocus size={20} weight="fill" />
                            </div>
                            <div>
                              <div className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.1em]">Absent Teacher</div>
                              <div className="text-[15px] font-bold text-[var(--fg-ink)]">{selectedTeacher?.name}</div>
                            </div>
                            <button onClick={() => setStep(1)} className="ml-auto p-1.5 text-slate-500 hover:text-slate-900 transition-colors">
                              <Faders size={16} />
                            </button>
                          </div>

                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <label className={labelCls}>
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-ink)]" />
                                Select Absent Periods
                              </label>
                              <button 
                                onClick={selectAllPeriods}
                                className="h-7 rounded-full border border-dashed border-slate-300 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                              >
                                {selectedPeriods.length === 8 ? "Deselect All" : "Select All"}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
                                <button
                                  key={p}
                                  onClick={() => togglePeriod(p)}
                                  className={`h-9 rounded-lg border text-[13px] font-semibold transition-colors ${
                                    selectedPeriods.includes(p) ? "border-[var(--fg-ink)] bg-[var(--fg-ink)] text-white" : "border-dashed border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  Period {p}
                                </button>
                              ))}
                            </div>
                          </div>

                          <button 
                            onClick={handleFetchAvailable}
                            disabled={isLoading || selectedPeriods.length === 0}
                            className="w-full h-9 bg-[var(--fg-ink)] text-white rounded-lg text-[13px] font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            {isLoading ? (
                               <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <>
                                Find Available Substitutes
                                <ArrowRight size={14} />
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {step === 3 && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                             <div className="flex items-center gap-1.5">
                               <Sparkle size={14} weight="fill" className="text-[var(--fg-orange)]" />
                               <span className={labelCls}>Available Substitutes</span>
                             </div>
                             <button onClick={() => setStep(2)} className="text-xs font-semibold text-[var(--fg-orange-deep)] hover:underline">Back to Periods</button>
                          </div>

                          <div className="space-y-2">
                            {availableSubstitutes.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center">
                                <Warning size={28} className="mx-auto text-slate-300 mb-2" />
                                <div className="text-sm font-semibold text-slate-600">No free teachers found for this period.</div>
                              </div>
                            ) : (
                              availableSubstitutes.map((sub, i) => (
                                <motion.div
                                  initial={{ opacity: 0, x: -10 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  transition={{ delay: i * 0.05 }}
                                  key={sub.id}
                                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-[var(--fg-line)] transition-colors hover:bg-slate-50"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-8 h-8 shrink-0 rounded-full bg-[#F6F7F9] flex items-center justify-center text-slate-400">
                                      <UserCircle size={20} weight="duotone" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-[13px] font-semibold text-[var(--fg-ink)] flex items-center gap-2">
                                        {sub.name}
                                        {sub.score > 0 && (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--fg-orange-deep)]">
                                            <CheckCircle size={11} weight="fill" />
                                            Best Match
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-500">{sub.dept} • {sub.specialization || 'General'}</div>
                                    </div>
                                  </div>
                                  <button
                                    onClick={() => handleAssign(sub.id)}
                                    disabled={isSubmitting}
                                    className="h-8 rounded-lg bg-[var(--fg-ink)] px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                                  >
                                    {isSubmitting ? "Assigning..." : "Assign"}
                                  </button>
                                </motion.div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="py-8 text-center"
                    >
                      <div className="w-14 h-14 bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] rounded-full flex items-center justify-center mx-auto mb-4">
                        <CheckCircle size={32} weight="fill" />
                      </div>
                      <h4 className="text-[15px] font-bold text-[var(--fg-ink)] mb-1">Assignment Complete!</h4>
                      <p className="text-[12.5px] text-slate-500 max-w-xs mx-auto mb-5">
                        The substitution for {selectedTeacher?.name} has been successfully recorded and the substitute has been notified.
                      </p>
                      <button
                        onClick={resetWizard}
                        className="h-9 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white hover:bg-slate-800 transition-colors"
                      >
                        Start New Assignment
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Wizard Footer */}
              {!isSuccess && (
                <div className="px-5 py-3 border-t border-[var(--fg-line)] flex items-center justify-between">
                   <div className="flex flex-wrap items-center gap-2">
                      {selectedTeacher && (
                        <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--fg-orange-soft)] text-xs font-semibold text-[var(--fg-orange-deep)]">
                          <UserFocus size={12} />
                          {selectedTeacher.name}
                        </div>
                      )}
                      {selectedPeriods.length > 0 && (
                        <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-dashed border-slate-300 text-xs font-medium text-slate-600">
                          <Clock size={12} />
                          Periods: {selectedPeriods.sort((a,b) => a-b).join(", ")}
                        </div>
                      )}
                   </div>
                   {step > 1 && (
                     <button 
                      onClick={() => setStep(step - 1)}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                     >
                        Cancel Wizard
                     </button>
                   )}
                </div>
              )}
           </div>
        </div>

        {/* History Column */}
        <div className="lg:col-span-4 space-y-4">
           <div className="bg-white rounded-2xl border border-[var(--fg-line)] p-4">
              <h3 className="text-[15px] font-bold text-[var(--fg-ink)] border-b border-[var(--fg-line)] pb-2.5 mb-3 flex items-center gap-1.5">
                 <ArrowsLeftRight size={16} className="text-[var(--fg-orange)]" weight="duotone" />
                 Recent Assignments
              </h3>
              <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                {history.length === 0 ? (
                  <div className="text-center py-10">
                    <Clock size={24} className="mx-auto text-slate-300 mb-2" />
                    <p className="text-xs text-slate-500">No recent history</p>
                  </div>
                ) : (
                  history.map((log) => (
                    <div key={log.id} className="p-3 rounded-xl border border-[var(--fg-line)] bg-white">
                       <div className="flex justify-between items-start mb-2">
                          <div className="text-[11px] text-slate-500">{log.date}</div>
                          <div className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                            log.status === 'completed' ? 'bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]' : 'border border-dashed border-slate-300 text-slate-600'
                          }`}>
                            {log.status}
                          </div>
                       </div>
                       <div className="flex items-center gap-2 mb-1.5">
                          <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{log.absentTeacher}</div>
                          <ArrowRight size={12} className="text-slate-400" />
                          <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{log.suggestedTeacher}</div>
                       </div>
                       <div className="text-[11.5px] text-slate-500 flex items-center gap-1.5">
                          <Clock size={12} />
                          Period {log.period} • {log.mode}
                       </div>
                    </div>
                  ))
                )}
              </div>
           </div>

        </div>

      </div>
    </PageSection>
  );
}
