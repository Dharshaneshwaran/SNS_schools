"use client";

import { useState, useEffect } from "react";
import ParentSidebar from "../../components/parent/ParentSidebar";
import EventsGallery from "../../components/parent/sections/EventsGallery";
import ProfileSection from "../../components/parent/sections/ProfileSection";
import DiarySection from "../../components/parent/sections/DiarySection";
import AcademicSection from "../../components/parent/sections/AcademicSection";
import TransportSection from "../../components/parent/sections/TransportSection";
import SettingsSection from "../../components/parent/sections/SettingsSection";
import NotificationsSection from "../../components/parent/sections/NotificationsSection";
import DashboardHome from "../../components/parent/sections/DashboardHome";
import MobileBottomNav from "../../components/parent/MobileBottomNav";
import { ChatPage } from "../../components/dashboard/chat-page";
import {
  Bell, Sun, Moon, List, GraduationCap,
  CalendarBlank, CalendarCheck, Clock, ChartBar, ClipboardText, PaperPlaneTilt,
  BookOpen, IdentificationCard, Bus, Gear,
} from "@phosphor-icons/react";

import { DashboardTheme } from "../../types/theme";
import { MenuKey, Student, AcademicTab } from "../../types/dashboard";
import { useAuth } from "../../hooks/use-auth";
import { notificationService } from "../../services/notification-service";


function readLinkedStudents(): Student[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem("sns-linked-students") || "[]") as {
      id: string; name: string; studentId: string; class?: string; section?: string;
    }[];
    return raw.map((s) => ({
      id: s.id,
      studentId: s.studentId,
      name: s.name,
      class: s.class || "N/A",
      section: s.section || "N/A",
      avatar: s.name.split(" ").map((n: string) => n[0]).join("").toUpperCase(),
      schoolName: "SNS Academy, Coimbatore",
      classTeacher: "Assigning...",
      teacherEmail: "contact@school.com",
    }));
  } catch { return []; }
}

export default function ParentDashboard() {
  const { session, isBootstrapping } = useAuth();
  const [activeMenu, setActiveMenu] = useState<MenuKey>("dashboard");
  const [academicTab, setAcademicTab] = useState<AcademicTab | "timetable">("calendar");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [bellCount, setBellCount] = useState(0);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = localStorage.getItem('sns-dark-mode');
      return saved ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  // Persist dark mode preference to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('sns-dark-mode', JSON.stringify(isDarkMode));
      // Update document class and attribute for global CSS selectors
      if (typeof document !== 'undefined') {
        if (isDarkMode) {
          document.documentElement.classList.add('dark');
          document.documentElement.setAttribute('data-theme', 'dark');
        } else {
          document.documentElement.classList.remove('dark');
          document.documentElement.setAttribute('data-theme', 'light');
        }
      }
    } catch {
      // Silently fail if localStorage is not available
    }
  }, [isDarkMode]);

  // Primary student derived from session
  const studentProfile = session?.user?.studentProfile;
  const primaryStudent: Student = {
    id: studentProfile?.id || "N/A",
    studentId: studentProfile?.studentId || "N/A",
    name: session?.user?.name || "Student Name",
    class: studentProfile?.class || "N/A",
    section: studentProfile?.section || "N/A",
    avatar: (session?.user?.name || "S").split(" ").map(n => n[0]).join("").toUpperCase(),
    schoolName: studentProfile?.presentSchool || "SNS Academy, Coimbatore",
    fatherName: studentProfile?.fatherName || "Not Provided",
    fatherNumber: studentProfile?.fatherContact || "N/A",
    fatherEmail: studentProfile?.fatherEmail || "N/A",
    motherName: studentProfile?.motherName || "Not Provided",
    motherNumber: studentProfile?.motherContact || "N/A",
    motherEmail: studentProfile?.motherEmail || "N/A",
    guardianName: "Not Provided",
    guardianNumber: "N/A",
    relation: "Contact",
    address: studentProfile?.fatherOfficeAddress || "N/A",
    parentMobile: studentProfile?.fatherContact || "N/A",
    classTeacher: "Assigning...",
    teacherEmail: "contact@school.com"
  };

  // Linked students from localStorage — updates live via storage events
  const [linkedStudents, setLinkedStudents] = useState<Student[]>(() => readLinkedStudents());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "sns-linked-students") setLinkedStudents(readLinkedStudents());
    };
    window.addEventListener("storage", onStorage);
    // Also poll when the tab regains focus (same-tab localStorage changes don't fire storage events)
    const onFocus = () => setLinkedStudents(readLinkedStudents());
    window.addEventListener("focus", onFocus);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("focus", onFocus); };
  }, []);

  const students: Student[] = [primaryStudent, ...linkedStudents.filter((s) => s.id !== primaryStudent.id)];

  // Active student state — defaults to primary, can be switched via dropdown
  const [activeStudent, setActiveStudent] = useState<Student>(primaryStudent);

  // When session loads (after bootstrap), ensure primary student is up to date
  useEffect(() => {
    if (session?.user && activeStudent.id === "N/A") {
      setActiveStudent(primaryStudent);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  // Fetch unread notification count for the bell badge
  useEffect(() => {
    if (!session?.accessToken) return;
    notificationService
      .getNotifications(session.accessToken)
      .then((list) => setBellCount(list.filter((n) => !n.isRead).length))
      .catch(() => {});
  }, [session?.accessToken]);

  if (isBootstrapping) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#FF7F50]"></div>
      </div>
    );
  }

  const theme: DashboardTheme = {
    isDark: isDarkMode,
    bg: isDarkMode ? "#0A0A0A" : "#F1F3F6",
    sidebarBg: isDarkMode ? "#121212" : "#F6F7F8",
    cardBg: isDarkMode ? "#1A1A1A" : "#ffffff",
    text: isDarkMode ? "#FFFFFF" : "#111318",
    textMuted: isDarkMode ? "#A0A0A0" : "#64748b",
    border: isDarkMode ? "rgba(255,255,255,0.08)" : "#E3E6EA",
    accent: "#E8832A",
    primary: "#E8832A",
    success: "#10B981",
    danger: "#EF4444",
  };

  const renderContent = () => {
    switch (activeMenu) {
      case "dashboard":     return <DashboardHome theme={theme} onNavigate={(tab) => { setAcademicTab(tab); setActiveMenu("academic"); }} onNavigateMenu={setActiveMenu} />;
      case "events":        return <EventsGallery theme={theme} />;
      case "profile":       return <ProfileSection student={activeStudent} theme={theme} />;
      case "diary":         return <DiarySection student={activeStudent} theme={theme} />;
      case "notifications": return <NotificationsSection theme={theme} />;
      case "academic":      return <AcademicSection student={activeStudent} theme={theme} initialTab={academicTab} onTabChange={setAcademicTab} />;
      case "transport":     return <TransportSection theme={theme} />;
      case "settings":      return <SettingsSection theme={theme} isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} />;
      case "communication": return <div className="flex-1 min-h-0 min-w-0 overflow-hidden"><ChatPage /></div>;
      default:              return <EventsGallery theme={theme} />;
    }
  };

  /* ── Contextual page header: icon tile + what you're looking at + who it's for.
        Replaces the old "student name / class" block, which duplicated the top bar. ── */
  const academicMeta: Record<string, { title: string; icon: React.ReactNode }> = {
    calendar:   { title: "Academic Calendar", icon: <CalendarBlank size={24} weight="bold" /> },
    attendance: { title: "Attendance",        icon: <CalendarCheck size={24} weight="bold" /> },
    timetable:  { title: "Time Table",        icon: <Clock size={24} weight="bold" /> },
    exam:       { title: "Exam Report Card",  icon: <ChartBar size={24} weight="bold" /> },
    schedule:   { title: "Exam Schedule",     icon: <ClipboardText size={24} weight="bold" /> },
    leave:      { title: "Leave Application", icon: <PaperPlaneTilt size={24} weight="bold" /> },
  };
  const sectionMeta: { title: string; icon: React.ReactNode } | undefined =
    activeMenu === "academic"
      ? academicMeta[academicTab]
      : ({
          diary:         { title: "Diary & Homework",   icon: <BookOpen size={24} weight="bold" /> },
          profile:       { title: "Student Profile",    icon: <IdentificationCard size={24} weight="bold" /> },
          transport:     { title: "Transport", icon: <Bus size={24} weight="bold" /> },
          settings:      { title: "Settings",           icon: <Gear size={24} weight="bold" /> },
          notifications: { title: "Announcements",      icon: <Bell size={24} weight="bold" /> },
        } as Record<string, { title: string; icon: React.ReactNode }>)[activeMenu];

  const sectionLabel = sectionMeta?.title ?? (activeMenu === "dashboard" ? "Dashboard" : activeMenu === "communication" ? "Messages" : activeMenu === "events" ? "Event Gallery" : "Parent Portal");
  const eyebrowFor: Record<string, string> = {
    dashboard: "Overview",
    diary: "Academics",
    academic: "Academics",
    notifications: "School Bulletin",
    events: "School Bulletin",
    communication: "Communication",
    transport: "Logistics & Safety",
    settings: "Account",
    profile: "Student Records",
  };
  const iconBtn: React.CSSProperties = {
    width: 36, height: 36, borderRadius: 8, border: `1px solid ${theme.border}`, background: theme.cardBg,
    color: theme.text, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", position: "relative", flexShrink: 0,
  };
  const initials = (session?.user?.name ?? activeStudent.name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "P";

  return (
    <div className={`${isDarkMode ? "dark-mode " : ""}flex h-screen w-full max-w-full font-sans relative overflow-hidden`} style={{ background: theme.bg, transition: "background 0.2s ease", overflow: "clip" }}>
      {/* Sidebar Overlay for mobile */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-[60] lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar Wrapper */}
      <div
        className={`fixed lg:relative inset-y-0 left-0 z-[70] transform ${isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"} transition-transform duration-200 ease-out`}
        style={{ background: theme.sidebarBg }}
      >
        <ParentSidebar
          students={students}
          activeStudent={activeStudent}
          setActiveStudent={(s) => { setActiveStudent(s); setIsSidebarOpen(false); }}
          activeMenu={activeMenu}
          setActiveMenu={(m) => { setActiveMenu(m); setIsSidebarOpen(false); }}
          theme={theme}
          unreadCount={bellCount}
        />
      </div>

      <main className="flex-1 h-screen min-w-0 max-w-full relative z-10 flex flex-col overflow-hidden pb-[calc(78px_+_env(safe-area-inset-bottom,0px))] lg:pb-0">
        {/* Top bar - same layout as the staff console: breadcrumb left, actions right */}
        <header
          className="flex items-center gap-3 px-4 md:px-5 shrink-0 z-30"
          style={{ height: 52, background: theme.cardBg, borderBottom: `1px solid ${theme.border}` }}
        >
          <button
            type="button"
            aria-label="Open menu"
            title="Open menu"
            onClick={() => setIsSidebarOpen(true)}
            className="flex items-center justify-center lg:hidden"
            style={{ ...iconBtn, display: undefined }}
          >
            <List size={18} />
          </button>
          <nav aria-label="Breadcrumb" className="min-w-0 flex-1 flex items-center gap-1.5 text-[13px] whitespace-nowrap" style={{ color: theme.textMuted }}>
            <span className="hidden sm:inline">Parent Portal</span>
            <span className="hidden sm:inline">/</span>
            <span className="truncate font-semibold" style={{ color: theme.text }}>{sectionLabel}</span>
          </nav>

          <button
            onClick={() => setIsDarkMode(!isDarkMode)}
            style={iconBtn}
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDarkMode ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            onClick={() => setActiveMenu("notifications")}
            style={iconBtn}
            title="Announcements"
            aria-label={`Announcements${bellCount > 0 ? `, ${bellCount} unread` : ""}`}
          >
            <Bell size={17} />
            {bellCount > 0 && (
              <span
                className="absolute flex items-center justify-center text-white"
                style={{ top: -5, right: -5, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "#E8832A", fontSize: 9.5, fontWeight: 700, boxShadow: `0 0 0 2px ${theme.cardBg}` }}
              >
                {bellCount > 99 ? "99+" : bellCount}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Open profile"
            title={activeStudent.name}
            onClick={() => setActiveMenu("profile")}
            className="flex items-center justify-center text-white font-bold cursor-pointer"
            style={{ width: 32, height: 32, borderRadius: "50%", background: "#111318", fontSize: 11, flexShrink: 0 }}
          >
            {activeStudent.avatar || initials}
          </button>
        </header>

        {/* Content */}
        <div className={`flex-1 min-h-0 min-w-0 custom-scrollbar flex flex-col ${activeMenu === 'communication' ? 'overflow-hidden' : 'overflow-y-auto py-4 px-4 md:px-5'}`}>
          {sectionMeta && (
            <div className="mb-4 shrink-0 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: theme.textMuted }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: "#E8832A" }} />
                  {eyebrowFor[activeMenu] ?? "Parent Portal"}
                </p>
                <h1 className="font-display mt-1 truncate text-[28px] leading-8 font-bold tracking-tight" style={{ color: theme.text }}>
                  {sectionMeta.title}
                </h1>
                <p className="mt-0.5 truncate text-[12.5px]" style={{ color: theme.textMuted }}>
                  {activeStudent.name} · Class {activeStudent.class}-{activeStudent.section}
                </p>
              </div>
            </div>
          )}
          {renderContent()}
        </div>
      </main>

      {/* Fixed mobile bottom navigation — Figma button placement */}
      <MobileBottomNav
        activeMenu={activeMenu}
        academicTab={academicTab}
        theme={theme}
        onNavigate={(menu, tab) => {
          if (tab) setAcademicTab(tab);
          setActiveMenu(menu);
          setIsSidebarOpen(false);
        }}
      />
    </div>
  );
}
