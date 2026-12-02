"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "../../hooks/use-auth";
import { apiRequest } from "../../services/api-client";
import {
  Layout,
  UserList,
  Calendar,
  ArrowsLeftRight,
  ChalkboardTeacher,
  FileText,
  Gear,
  Bell,
  Users,
  GraduationCap,
  Bus,
  CalendarCheck,
  UserPlus,
  Student,
  ChatCircleDots,
  UserCircle,
  Plus,
  IdentificationCard,
  ClipboardText,
  ListChecks,
  Cake,
  MagnifyingGlass,
  Command,
  Images,
  BookOpen,
  Stack,
  SidebarSimple,
  Trophy,
} from "@phosphor-icons/react";

interface SidebarCounts {
  notifications: number;
  profileRequests: number;
  substitutions: number;
  leaves: number;
  admission: number;
}

export function SidebarNav({ onToggleCollapse }: { onToggleCollapse?: () => void }) {
  const pathname = usePathname();
  const { session, logout } = useAuth();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  // Principal and coordinator inherit the management console (they approve
  // leaves, exams and events for their wing).
  const isAdmin =
    session?.user.role === "admin" ||
    session?.user.role === "leader" ||
    session?.user.role === "principal" ||
    session?.user.role === "coordinator";
  const isTeacher = session?.user.role === "teacher";

  const roleLabel =
    session?.user.role === "admin"
      ? "Admin"
      : session?.user.role === "leader"
      ? "Leader"
      : session?.user.role === "teacher"
      ? "Teacher"
      : session?.user.role === "principal"
      ? "Principal"
      : session?.user.role === "coordinator"
      ? "Coordinator"
      : "Portal";

  const [counts, setCounts] = useState<SidebarCounts>({
    notifications: 0,
    profileRequests: 0,
    substitutions: 0,
    leaves: 0,
    admission: 0,
  });

  useEffect(() => {
    if (!session) return;
    apiRequest<SidebarCounts>("/dashboard/counts")
      .then(setCounts)
      .catch(() => {});
  }, [session]);

  // ⌘K / Ctrl+K focuses the menu search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sections = [
    {
      title: "WORKSPACE",
      items: [
        { label: "Dashboard",     href: "/dashboard",               icon: <Layout            size={16} weight="regular" />, badge: "Live" },
        { label: "Notifications", href: "/dashboard/notifications",  icon: <Bell             size={16} weight="regular" />, count: counts.notifications || undefined },
        { label: "Attendance",    href: "/dashboard/attendance",     icon: <UserList          size={16} weight="regular" /> },
        { label: "Timetable",     href: "/dashboard/timetable",      icon: <Calendar          size={16} weight="regular" /> },
    { label: "Exam Timetable", href: "/dashboard/exam-timetable", icon: <ListChecks   size={16} weight="regular" /> },
        { label: "Homework",      href: "/dashboard/homework",       icon: <BookOpen          size={16} weight="regular" /> },
        { label: "Calendar",      href: "/dashboard/calendar",       icon: <CalendarCheck     size={16} weight="regular" /> },
        // Announcements can only be created by admin/leader.
        ...(isTeacher ? [] : [
          { label: "New Post", href: "/dashboard/notice-post", icon: <Plus size={16} weight="bold" />, highlight: true },
        ]),
        { label: "Event Gallery",  href: "/dashboard/events-gallery",  icon: <Images size={16} weight="regular" /> },
        { label: "Clubs & Activities", href: "/dashboard/activities", icon: <Trophy size={16} weight="regular" /> },
      ],
    },
    ...(isAdmin ? [{
      title: "MANAGEMENT",
      items: [
        { label: "Users",              href: "/dashboard/users",            icon: <Users              size={16} weight="regular" /> },
        { label: "Academic Structure", href: "/dashboard/academics",        icon: <Stack              size={16} weight="regular" /> },
        { label: "Staff",              href: "/dashboard/staff",            icon: <ChalkboardTeacher  size={16} weight="regular" /> },
        { label: "Role Assignment",    href: "/dashboard/roles",            icon: <IdentificationCard size={16} weight="regular" /> },
        { label: "Admission",          href: "/dashboard/admission",        icon: <UserPlus           size={16} weight="regular" />, count: counts.admission || undefined },
        { label: "Profile Requests",   href: "/dashboard/profile-requests", icon: <UserCircle         size={16} weight="regular" />, count: counts.profileRequests || undefined },
        { label: "Leave Applications", href: "/dashboard/leaves",           icon: <ClipboardText      size={16} weight="regular" />, count: counts.leaves || undefined },
        { label: "Birthdays",          href: "/dashboard/birthdays",        icon: <Cake               size={16} weight="regular" /> },
        { label: "Substitutions",      href: "/dashboard/substitutions",    icon: <ArrowsLeftRight    size={16} weight="regular" />, count: counts.substitutions || undefined },
      ],
    }] : []),
    {
      title: "TOOLS",
      items: [
        ...(isTeacher ? [
          { label: "My Profile",     href: "/dashboard/profile",      icon: <UserCircle        size={16} weight="regular" /> },
          { label: "Substitution",   href: "/dashboard/substitution", icon: <ArrowsLeftRight   size={16} weight="regular" /> },
        ] : []),
        // Teachers get the tools they use in class. Records, transport and school settings stay with the office.
        ...(isTeacher ? [] : [{ label: "Alumni",    href: "/dashboard/alumni",    icon: <Student        size={16} weight="regular" /> }]),
        { label: "Results",   href: "/dashboard/results",   icon: <GraduationCap  size={16} weight="regular" /> },
        ...(isTeacher ? [] : [{ label: "Transport", href: "/dashboard/transport", icon: <Bus            size={16} weight="regular" /> }]),
        ...(isTeacher ? [] : [{ label: "Reports",   href: "/dashboard/reports",   icon: <FileText       size={16} weight="regular" /> }]),
        { label: "Chat",      href: "/dashboard/chat",      icon: <ChatCircleDots size={16} weight="regular" /> },
        ...(isTeacher ? [] : [{ label: "Settings",  href: "/dashboard/settings",  icon: <Gear           size={16} weight="regular" /> }]),
      ],
    },
  ];

  const needle = query.trim().toLowerCase();
  const visibleSections = sections
    .map((s) => ({
      ...s,
      items: needle ? s.items.filter((i) => i.label.toLowerCase().includes(needle)) : s.items,
    }))
    .filter((s) => s.items.length > 0);

  return (
    <aside className="hide-scrollbar h-screen w-full flex flex-col bg-[var(--fg-sidebar-bg)] border-r border-[var(--fg-line)] z-50 overflow-hidden">

      {/* Brand */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[var(--fg-orange)] text-white flex items-center justify-center font-bold text-sm shrink-0">
          S
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-[var(--fg-ink)] leading-none tracking-tight truncate">SNS Academy</p>
          <p className="text-[10px] font-medium text-slate-400 mt-1">ERP · {roleLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => searchRef.current?.focus()}
          className="p-1 text-slate-500 hover:text-slate-900 transition-colors"
          title="Search menu"
        >
          <MagnifyingGlass size={14} />
        </button>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1 text-slate-500 hover:text-slate-900 transition-colors"
            title="Hide sidebar"
          >
            <SidebarSimple size={14} />
          </button>
        )}
      </div>

      {/* Search */}
      <div className="px-3.5 mb-2">
        <label className="flex items-center gap-2 bg-[#ECEEF1] border border-transparent focus-within:border-slate-300 rounded-lg px-2.5 h-8 cursor-text transition-all">
          <MagnifyingGlass size={13} className="text-slate-400 shrink-0" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search menu..."
            className="flex-1 min-w-0 bg-transparent outline-none text-xs text-slate-700 placeholder:text-slate-400"
          />
          <span className="flex items-center gap-0.5 text-[10px] font-semibold text-slate-400 bg-white border border-slate-200 rounded px-1 h-4 shrink-0">
            <Command size={9} />K
          </span>
        </label>
      </div>

      {/* Nav sections */}
      <div className="flex-1 px-2 overflow-y-auto hide-scrollbar pb-4">
        {visibleSections.map((section) => (
          <div key={section.title} className="mb-1">
            <p className="px-3 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              {section.title}
            </p>
            <nav className="flex flex-col gap-px">
              {section.items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    href={item.href}
                    key={item.href}
                    className={`group flex w-full items-center gap-2.5 rounded-lg px-3 h-[29px] text-[12.5px] font-medium transition-colors duration-150 ${
                      item.highlight
                        ? "bg-[var(--fg-orange)] text-white my-1 h-8 font-semibold hover:brightness-95"
                        : isActive
                        ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange)] font-semibold"
                        : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                    }`}
                  >
                    <span className={`shrink-0 ${
                      item.highlight ? "text-white" :
                      isActive ? "text-[var(--fg-orange)]" :
                      "text-slate-500"
                    }`}>
                      {item.icon}
                    </span>

                    <span className="flex-1 truncate">{item.label}</span>

                    {item.badge && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--fg-orange)]">
                        {item.badge}
                      </span>
                    )}

                    {item.count !== undefined && (
                      <span className={`text-[10px] font-semibold min-w-[18px] h-[16px] flex items-center justify-center rounded-md px-1 ${
                        isActive
                          ? "bg-white/70 text-slate-600"
                          : "bg-slate-200/80 text-slate-600"
                      }`}>
                        {item.count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        ))}
        {visibleSections.length === 0 && (
          <p className="px-3 py-6 text-xs text-slate-400">No menu items match “{query}”.</p>
        )}
      </div>

      {/* Bottom profile */}
      {session && (
        <div className="px-2 pb-3 border-t border-[var(--fg-line)] pt-2">
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/60 transition-colors group">
            <div className="w-7 h-7 rounded-full bg-[var(--fg-ink)] text-white flex items-center justify-center text-[10px] font-bold shrink-0">
              {session.user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-slate-900 truncate leading-none">{session.user.name}</p>
              <p className="text-[10px] font-medium text-slate-400 truncate mt-1">{session.user.email}</p>
            </div>
            <button
              onClick={logout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-all"
              title="Sign out"
            >
              <Gear size={14} />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
