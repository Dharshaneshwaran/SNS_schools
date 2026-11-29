"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Bell, 
  Users, 
  UserCircle, 
  PaperPlaneTilt, 
  CheckCircle,
  ClockCounterClockwise,
  X,
  PencilLine,
  Trash,
  Plus,
  MagnifyingGlass,
  Funnel,
  Megaphone,
  Check,
  Clock
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";
import { toast } from "sonner";

import { useSearchParams } from "next/navigation";

export function NotificationsPage() {
  const searchParams = useSearchParams();
  const { session } = useAuth();
  // Broadcasts are a management action (backend: admin/leader only).
  const canBroadcast =
    session?.user.role === "admin" ||
    session?.user.role === "leader" ||
    session?.user.role === "principal" ||
    session?.user.role === "coordinator";
  const [step, setStep] = useState(1);
  const [history, setHistory] = useState<any[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [audience, setAudience] = useState<"parents" | "staff" | "both" | "notice" | "">("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetClasses, setTargetClasses] = useState<string[]>([]);
  const [dbClasses, setDbClasses] = useState<string[]>([]);

  const fetchClasses = async () => {
    try {
      const data = await apiRequest<string[]>("/users/classes");
      setDbClasses(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch classes", err);
      setDbClasses([]);
    }
  };

  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "new") {
      setAudience("notice");
      setStep(2);
    }
  }, [searchParams]);

  const fetchHistory = async () => {
    try {
      const data = await apiRequest<any[]>("/notifications");
      setHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch notification history", err);
      setHistory([]);
    }
  };

  useEffect(() => {
    fetchHistory();
    fetchClasses();
  }, []);

  const handleSend = async () => {
    if (!message || !title) {
      toast.error("Please fill in both title and message");
      return;
    }
    setIsSending(true);
    try {
      await apiRequest("/notifications/broadcast", {
        method: "POST",
        body: JSON.stringify({
          audience: audience || "both",
          title,
          message,
          targetClasses: audience === "parents" ? targetClasses : undefined,
        }),
      });
      setIsSending(false);
      setStep(4); // Success step
      setTitle("");
      setMessage("");
      setAudience("");
      setTargetClasses([]);
      toast.success("Broadcast delivered successfully!");
      fetchHistory();
    } catch (err) {
      setIsSending(false);
      toast.error("Delivery failed. Please try again.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest("/notifications/delete", {
        method: "POST",
        body: JSON.stringify({ id }),
      });
      toast.success("Notification removed from archive");
      fetchHistory();
    } catch (err) {
      toast.error("Failed to delete notification");
    }
  };

  const fieldCls =
    "w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-700 outline-none focus:border-[var(--fg-orange)] placeholder:text-slate-400";
  const stepTitleCls = "mb-4 text-[15px] font-bold text-[var(--fg-ink)]";
  const labelCls = "mb-1 block text-xs font-medium text-slate-600";

  return (
    <PageSection card
      eyebrow="SNS COMMUNICATION"
      title="Notifications"
      description="Manage and broadcast real-time updates to the school community."
    >
      <div className="flex flex-col gap-4">
        
        {/* Tool Panel */}
        <div className="flex flex-col items-center justify-between rounded-xl border border-[var(--fg-line)] bg-white px-4 py-3 md:flex-row">
           <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-[var(--fg-ink)]">
                 <Bell size={16} weight="duotone" className="text-[var(--fg-orange)]" />
                 <p className="text-xs font-semibold">{history.length} Broadcasts</p>
              </div>
           </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          
          {/* Left Column: Broadcast Wizard */}
          <div className="lg:col-span-8">
            {canBroadcast ? (
            <div className="bg-white border border-[var(--fg-line)] rounded-2xl p-5">
              
              {/* Stepper Header */}
              <div className="flex items-center justify-center mb-6 relative">
                <div className="absolute top-1/2 left-0 right-0 h-px bg-[var(--fg-line)] -translate-y-1/2" />
                <div className="relative flex justify-between w-full max-w-md">
                  {[1, 2, 3, 4].map((s) => (
                    <div 
                      key={s}
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold z-10 transition-colors ${
                        step >= s ? "bg-[var(--fg-ink)] text-white" : "bg-white border border-dashed border-slate-300 text-slate-400"
                      }`}
                    >
                      {step > s ? <Check size={14} weight="bold" /> : s}
                    </div>
                  ))}
                </div>
              </div>

              {/* Step Content Rendering */}
              <div className="flex-1">
                {step === 1 && (
                  <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                    <h3 className={stepTitleCls}>Step 1: Select Notification Type</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button 
                        onClick={() => { setAudience("both"); setStep(2); }}
                        className={`p-4 rounded-xl border transition-colors text-left group ${
                          audience === "both" ? 'border-orange-200 bg-[var(--fg-orange-soft)]' : 'border-[var(--fg-line)] bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${
                          audience === "both" ? 'bg-[var(--fg-ink)] text-white' : 'bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]'
                        }`}>
                          <Bell size={16} weight="duotone" />
                        </div>
                        <h4 className="text-[13px] font-semibold text-[var(--fg-ink)] mb-0.5">General Alert</h4>
                        <p className="text-[11.5px] text-slate-500 leading-tight">Broadcast to everyone.</p>
                      </button>

                      <button 
                        onClick={() => { setAudience("parents"); setStep(2); }}
                        className={`p-4 rounded-xl border transition-colors text-left group ${
                          audience === "parents" ? 'border-orange-200 bg-[var(--fg-orange-soft)]' : 'border-[var(--fg-line)] bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${
                          audience === "parents" ? 'bg-[var(--fg-ink)] text-white' : 'bg-[#F6F7F9] text-slate-500'
                        }`}>
                          <Users size={16} weight="duotone" />
                        </div>
                        <h4 className="text-[13px] font-semibold text-[var(--fg-ink)] mb-0.5">Class-wise</h4>
                        <p className="text-[11.5px] text-slate-500 leading-tight">Target specific grades.</p>
                      </button>
                    </div>
                  </motion.div>
                )}

                {step === 2 && (
                  <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                    <h3 className={stepTitleCls}>Step 2: Compose Message</h3>
                    <div className="space-y-3">
                       <div>
                         <label className={labelCls}>Message Headline</label>
                         <input 
                           type="text"
                           value={title}
                           onChange={(e) => setTitle(e.target.value)}
                           placeholder="e.g. Annual Sports Meet 2026"
                           className={`${fieldCls} h-[34px]`}
                         />
                       </div>
                       <div>
                          <label className={labelCls}>Content</label>
                          <textarea 
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            placeholder="What would you like to say to the community?"
                            className={`${fieldCls} h-32 py-2.5 resize-none leading-relaxed`}
                          />
                       </div>

                       {audience === "parents" && (
                         <div className="space-y-2">
                           <div className="flex items-center justify-between">
                             <label className="block text-xs font-medium text-slate-600">Select Target Class</label>
                             <div className="flex gap-1.5">
                               <button
                                 type="button"
                                 onClick={() => setTargetClasses(dbClasses)}
                                 className="h-7 px-3 rounded-full text-xs font-medium bg-[var(--fg-ink)] text-white hover:bg-slate-800 transition-colors"
                               >
                                 Select All
                               </button>
                               <button
                                 type="button"
                                 onClick={() => setTargetClasses([])}
                                 className="h-7 px-3 rounded-full text-xs font-medium border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 transition-colors"
                               >
                                 Clear
                               </button>
                             </div>
                           </div>
                           <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                             {dbClasses.length > 0 ? dbClasses.map((cls) => {
                               const isSelected = targetClasses.includes(cls);
                               return (
                                 <button
                                   key={cls}
                                   type="button"
                                   onClick={() => {
                                     setTargetClasses(prev => 
                                       isSelected ? prev.filter(c => c !== cls) : [...prev, cls]
                                     );
                                   }}
                                   className={`h-8 px-3 rounded-lg text-xs font-medium border transition-colors ${
                                     isSelected 
                                       ? 'border-orange-200 bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] font-semibold' 
                                       : 'border-dashed border-slate-300 text-slate-600 hover:bg-slate-50'
                                   }`}
                                 >
                                   {cls}
                                 </button>
                               );
                             }) : (
                               <p className="col-span-full text-center py-4 text-xs text-slate-400">No classes found in database</p>
                             )}
                           </div>
                         </div>
                       )}

                       {audience === "notice" && (
                         <div>
                           <label className={labelCls}>Attach Media (Images/Videos)</label>
                           <div className="w-full p-6 border border-dashed border-slate-300 rounded-xl bg-[#F6F7F9] flex flex-col items-center justify-center gap-2 group hover:border-[var(--fg-orange)] transition-colors cursor-pointer">
                             <div className="w-9 h-9 rounded-full bg-white border border-[var(--fg-line)] flex items-center justify-center text-slate-400 group-hover:text-[var(--fg-orange)] transition-colors">
                               <Plus size={18} weight="bold" />
                             </div>
                             <p className="text-xs text-slate-500">Click to upload or drag & drop</p>
                           </div>
                         </div>
                       )}
                    </div>
                  </motion.div>
                )}

                {step === 3 && (
                  <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                    <h3 className={stepTitleCls}>Step 3: Review & Schedule</h3>
                    <div className="bg-[#F6F7F9] rounded-xl p-5 border border-[var(--fg-line)]">
                       <div className="flex items-center justify-between gap-3 mb-4 pb-4 border-b border-[var(--fg-line)]">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-white border border-[var(--fg-line)] flex items-center justify-center text-[var(--fg-orange)]"><Megaphone size={20} weight="duotone" /></div>
                            <div>
                               <p className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Broadcast Preview</p>
                               <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">{title || "Untitled Message"}</h4>
                            </div>
                          </div>
                          <div className="px-2.5 py-0.5 bg-[var(--fg-orange-soft)] rounded-full text-xs font-semibold text-[var(--fg-orange-deep)] border border-orange-200">
                            To: {audience} {targetClasses.length > 0 && `(${targetClasses.length === dbClasses.length ? 'All Classes' : targetClasses.join(", ")})`}
                          </div>
                       </div>
                       <p className="text-slate-600 leading-relaxed text-[13px]">&quot;{message || "No content provided..."}&quot;</p>
                       
                       <div className="mt-6 flex items-center gap-2.5 p-3 bg-white rounded-lg border border-dashed border-slate-300">
                          <CheckCircle size={16} className="text-[var(--fg-orange)]" />
                          <p className="text-xs font-medium text-slate-600">Ready for immediate delivery via Push Notification & Web Hub.</p>
                       </div>
                    </div>
                  </motion.div>
                )}

                {step === 4 && (
                  <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center text-center py-8">
                    <div className="w-14 h-14 rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 flex items-center justify-center mb-4">
                       <PaperPlaneTilt size={26} weight="fill" />
                    </div>
                    <h3 className="text-[22px] font-bold text-[var(--fg-ink)] mb-2">Broadcast Launched!</h3>
                    <p className="text-[12.5px] text-slate-500 max-w-sm mb-6 leading-relaxed">Your message has been delivered to all registered devices in the {audience} {targetClasses.length > 0 && `(${targetClasses.length === dbClasses.length ? 'All Classes' : targetClasses.length + ' Classes'})`} group.</p>
                    <button 
                      onClick={() => { setStep(1); setTitle(""); setMessage(""); setAudience(""); setTargetClasses([]); }}
                      className="h-9 px-5 bg-[var(--fg-ink)] text-white rounded-lg text-[13px] font-semibold hover:bg-slate-800 transition-colors"
                    >
                      New Broadcast
                    </button>
                  </motion.div>
                )}
              </div>

              {/* Wizard Footer Navigation */}
              {step < 4 && (
                <div className="mt-6 flex items-center justify-between pt-4 border-t border-[var(--fg-line)]">
                  <button 
                    onClick={() => setStep(s => Math.max(1, s - 1))}
                    disabled={step === 1}
                    className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-0"
                  >
                    Back
                  </button>
                  <button 
                    onClick={() => step === 3 ? handleSend() : setStep(s => s + 1)}
                    disabled={(step === 1 && !audience) || (step === 2 && (!title || !message || (audience === 'parents' && targetClasses.length === 0))) || isSending}
                    className={`h-9 px-5 bg-[var(--fg-ink)] text-white rounded-lg text-[13px] font-semibold hover:bg-slate-800 transition-colors disabled:opacity-40 flex items-center gap-2 ${
                      step === 1 ? 'hidden' : ''
                    }`}
                  >
                    {step === 3 ? (isSending ? "Launching..." : "Deliver Now") : "Continue"}
                    <Plus size={14} weight="bold" />
                  </button>
                </div>
              )}
            </div>
            ) : (
              <div className="bg-white border border-[var(--fg-line)] rounded-2xl p-8 text-center">
                <Megaphone size={28} className="mx-auto text-[var(--fg-orange)]" weight="duotone" />
                <h3 className="mt-3 text-[15px] font-bold text-[var(--fg-ink)]">
                  Broadcasts are sent by the office
                </h3>
                <p className="mt-1.5 text-[12.5px] text-slate-500 max-w-md mx-auto">
                  Only admins and leaders can push notifications to the school community.
                  Every broadcast still appears in the history on the right.
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Recent History */}
          <div className="lg:col-span-4">
            <div className="bg-white border border-[var(--fg-line)] rounded-2xl p-5">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-lg bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] flex items-center justify-center">
                   <Clock size={16} weight="duotone" />
                </div>
                <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Recent History</h3>
              </div>

              <div className="space-y-2">
                {history.length > 0 ? history.map((item) => (
                  <div key={item.id} className="px-3.5 py-3 rounded-xl bg-[#F6F7F9] border border-[var(--fg-line)] hover:border-orange-200 transition-colors group">
                    <div className="flex items-center justify-between mb-1.5">
                       <span className="text-[10.5px] font-semibold text-[var(--fg-orange-deep)] uppercase tracking-[0.08em]">
                         TO: {item.audience}
                       </span>
                       <span className="text-[11px] text-slate-400">
                         {new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                       </span>
                    </div>
                    <h4 className="text-[13px] font-semibold text-[var(--fg-ink)] mb-0.5 truncate">{item.title}</h4>
                    <p className="text-[11.5px] text-slate-500 line-clamp-1 leading-relaxed">{item.message}</p>
                  </div>
                )) : (
                  <div className="py-6 text-center">
                    <p className="text-xs text-slate-400">No Recent History</p>
                  </div>
                )}
              </div>

              <button className="w-full mt-4 h-8 text-xs font-semibold text-slate-600 border border-dashed border-slate-300 rounded-lg hover:bg-slate-50 transition-colors">
                See Full Archive
              </button>
            </div>
          </div>
        </div>
      </div>
    </PageSection>
  );
}
