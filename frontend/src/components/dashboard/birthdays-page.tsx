"use client";

import { useState, useEffect } from "react";
import { 
  Cake, 
  Heart, 
  Calendar, 
  Users, 
  MagnifyingGlass,
  Funnel,
  CaretRight,
  Gift,
  Champagne,
  Star,
  Sparkle
} from "@phosphor-icons/react";
import { motion, AnimatePresence } from "framer-motion";
import { PageSection } from "./page-section";
import { getAllUsers } from "../../services/users-service";

export function BirthdaysPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<'today' | 'upcoming' | 'all'>('today');
  const [category, setCategory] = useState<'student' | 'teacher'>('student');
  const [search, setSearch] = useState("");

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const data = await getAllUsers();
        setUsers(data as any[]);
      } catch (err) {
        console.error("Failed to fetch users", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchUsers();
  }, []);

  const today = new Date();
  const todayMonth = today.getMonth() + 1;
  const todayDay = today.getDate();

  const getDayOfYear = (date: Date) => {
    const start = new Date(date.getFullYear(), 0, 0);
    const diff = date.getTime() - start.getTime();
    const oneDay = 1000 * 60 * 60 * 24;
    return Math.floor(diff / oneDay);
  };

  const todayDayOfYear = getDayOfYear(today);

  const processDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    // Handle YYYY-MM-DD or DD/MM/YYYY or other formats
    let date: Date;
    if (dateStr.includes('-')) {
      date = new Date(dateStr);
    } else if (dateStr.includes('/')) {
      const parts = dateStr.split('/');
      date = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    } else {
      date = new Date(dateStr);
    }
    
    if (isNaN(date.getTime())) return null;
    
    return {
      month: date.getMonth() + 1,
      day: date.getDate(),
      fullDate: date,
      dayOfYear: getDayOfYear(new Date(today.getFullYear(), date.getMonth(), date.getDate()))
    };
  };

  const filteredItems = users.reduce((acc: any[], user: any) => {
    const isStudent = user.role === 'parent';
    const isTeacher = user.role === 'teacher';

    if (category === 'student' && !isStudent) return acc;
    if (category === 'teacher' && !isTeacher) return acc;

    // Check Birthdays
    const dobStr = isStudent ? user.studentProfile?.dob : user.teacherProfile?.dateOfBirth;
    const dob = processDate(dobStr);
    if (dob) {
      acc.push({
        id: user.id,
        name: user.name,
        type: 'birthday',
        date: dob,
        originalDate: dobStr,
        userType: category
      });
    }

    // Check Wedding Anniversaries (only for teachers)
    if (isTeacher && user.teacherProfile?.weddingDate) {
      const wedStr = user.teacherProfile.weddingDate;
      const wed = processDate(wedStr);
      if (wed) {
        acc.push({
          id: `${user.id}-wed`,
          name: user.name,
          type: 'anniversary',
          date: wed,
          originalDate: wedStr,
          userType: 'teacher'
        });
      }
    }

    return acc;
  }, []);

  const sortedItems = filteredItems.filter((item: any) => {
    const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;

    if (tab === 'today') {
      return item.date.month === todayMonth && item.date.day === todayDay;
    } else if (tab === 'upcoming') {
      let diff = item.date.dayOfYear - todayDayOfYear;
      // Handle year wrap around
      if (diff < 0) diff += 365;
      return diff > 0 && diff <= 30;
    }
    return true;
  }).sort((a: any, b: any) => {
    let diffA = a.date.dayOfYear - todayDayOfYear;
    if (diffA < 0) diffA += 365;
    let diffB = b.date.dayOfYear - todayDayOfYear;
    if (diffB < 0) diffB += 365;
    return diffA - diffB;
  });

  return (
    <PageSection card
      eyebrow="School Celebrations"
      title="Birthdays"
      description="Celebrate our community members. Track upcoming birthdays for students and staff, and wedding anniversaries for faculty."
      tabs={
        <>
          {[
            { id: 'today', label: 'Today' },
            { id: 'upcoming', label: 'Next 30 Days' },
            { id: 'all', label: 'All Year' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`h-8 px-4 rounded-full text-[12.5px] transition-all ${
                tab === t.id
                  ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 font-semibold"
                  : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        
        {/* Header Filters */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex items-center gap-2">
            {[
              { id: 'student', label: 'Students', icon: <Users size={16} /> },
              { id: 'teacher', label: 'Teachers', icon: <GraduationCap size={16} /> }
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategory(cat.id as any)}
                className={`flex items-center gap-1.5 h-7 px-3 rounded-full text-xs transition-all ${
                  category === cat.id 
                    ? "bg-[var(--fg-ink)] text-white font-semibold" 
                    : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 w-full sm:max-w-xs">
            <MagnifyingGlass size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search by name..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 bg-[#F6F7F9] border border-[var(--fg-line)] rounded-lg pl-9 pr-3 text-[13px] outline-none focus:border-[var(--fg-orange)] transition-all"
            />
          </div>
        </div>

        {/* Content Grid */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
             <div className="w-8 h-8 border-[3px] border-[var(--fg-orange)] border-t-transparent rounded-full animate-spin" />
             <p className="text-slate-500 text-[13px]">Loading celebrations...</p>
          </div>
        ) : sortedItems.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center flex flex-col items-center gap-3"
          >
            <div className="w-12 h-12 bg-[#F6F7F9] rounded-full flex items-center justify-center text-slate-300">
               <Cake size={26} weight="thin" />
            </div>
            <div>
              <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">No celebrations found</h3>
              <p className="text-slate-500 text-[13px] mt-1">Try adjusting your filters or search query.</p>
            </div>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            <AnimatePresence mode="popLayout">
              {sortedItems.map((item, idx) => (
                <CelebrationCard key={item.id} item={item} today={today} index={idx} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </PageSection>
  );
}

function CelebrationCard({ item, today, index }: { item: any, today: Date, index: number }) {
  const isToday = item.date.month === (today.getMonth() + 1) && item.date.day === today.getDate();
  const isAnniversary = item.type === 'anniversary';
  
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.4), duration: 0.3 }}
      className={`rounded-2xl border p-4 transition-colors ${
        isToday
          ? "bg-[var(--fg-orange-soft)] border-orange-200"
          : "bg-white border-[var(--fg-line)] hover:border-[var(--fg-orange)]"
      }`}
    >
      <div className="flex flex-col h-full">
        <div className="flex items-start justify-between mb-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
            isToday ? "bg-[var(--fg-ink)] text-white" : "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
          }`}>
            {isAnniversary ? <Heart size={20} weight={isToday ? "fill" : "duotone"} /> : <Cake size={20} weight={isToday ? "fill" : "duotone"} />}
          </div>

          {isToday && (
            <div className="px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1.5 bg-[var(--fg-ink)] text-white">
              <Sparkle size={12} weight="fill" />
              Happening Today
            </div>
          )}
        </div>

        <div className="space-y-0.5">
          <h3 className="text-[15px] font-bold text-[var(--fg-ink)] leading-tight">{item.name}</h3>
          <p className="text-[10.5px] font-medium text-slate-500 uppercase tracking-[0.08em] flex items-center gap-2">
            {item.userType === 'student' ? 'Student' : 'Staff Member'}
            <span className="w-1 h-1 rounded-full bg-slate-300"></span>
            {isAnniversary ? 'Wedding Anniversary' : 'Birthday Celebration'}
          </p>
        </div>

        <div className="mt-4 flex items-center gap-4">
          <div className="flex flex-col">
            <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Month</span>
            <span className="text-[20px] font-bold text-[var(--fg-ink)]">{monthNames[item.date.month - 1]}</span>
          </div>
          <div className="w-px h-8 bg-[var(--fg-line)]"></div>
          <div className="flex flex-col">
            <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.08em]">Date</span>
            <span className="text-[20px] font-bold text-[var(--fg-ink)]">{item.date.day.toString().padStart(2, '0')}</span>
          </div>

          {!isToday && (
            <div className="ml-auto">
               <button className="flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-[var(--fg-orange-deep)] transition-all">
                  <Gift size={16} weight="duotone" />
               </button>
            </div>
          )}
        </div>

        {isToday && (
          <div className="mt-4 pt-3 border-t border-orange-200 flex gap-2">
            <button className="flex-1 h-9 rounded-lg bg-[var(--fg-ink)] text-white text-[13px] font-semibold hover:bg-slate-800 transition-all flex items-center justify-center gap-2">
              {isAnniversary ? <Champagne size={15} /> : <Gift size={15} />}
              Send Wishes
            </button>
            <button className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors">
              <Star size={15} />
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function GraduationCap(props: any) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width={props.size || 24} 
      height={props.size || 24} 
      viewBox="0 0 256 256" 
      fill="currentColor"
    >
      <path d="M224,104v64a8,8,0,0,1-16,0V113.11l-15.52,7.76a8,8,0,0,1-7.15,0l-53.13-26.57a4,4,0,0,0-3.58,0l-53.13,26.57a8,8,0,0,1-7.15,0L16.27,91a8,8,0,0,1,0-14.31l104.58-52.29a16,16,0,0,1,14.3,0L239.73,76.69A8,8,0,0,1,224,104ZM128,152a8,8,0,0,0-3.58.85L71.29,179.42a4,4,0,0,1-3.58,0L32,161.57V176a32,32,0,0,0,32,32h128a32,32,0,0,0,32-32V161.57l-35.71,17.85a4,4,0,0,1-3.58,0l-53.13-26.57A8,8,0,0,0,128,152Z" />
    </svg>
  );
}
