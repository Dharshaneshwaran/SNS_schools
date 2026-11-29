"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { screenName } from "../../lib/screen-names";
import { Bell, MagnifyingGlass, Sun, Moon, ChatCircleDots, List, X, SidebarSimple, DownloadSimple, Plus } from "@phosphor-icons/react";
import { SidebarNav } from "./sidebar-nav";
import { NotificationCenter } from "./notification-center";
import { useAuth } from "../../hooks/use-auth";
import { canAccessWebDashboard, canManage, isManagementRoute } from "../../lib/role-access";
import { getProfilePhotoLocally } from "../../lib/supabase";

export function DashboardLayoutShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { isBootstrapping, logout, session } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(session?.user?.role === "parent");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (session?.user?.id) {
      const saved = getProfilePhotoLocally(session.user.id);
      if (saved) setAvatarUrl(saved);
    }
  }, [session?.user?.id]);
  const [isResizing, setIsResizing] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(242);

  useEffect(() => {
    const saved = localStorage.getItem("sidebarWidth");
    if (saved) setSidebarWidth(parseInt(saved));
  }, []);
  
  useEffect(() => {
    if (session?.user?.role === "parent") {
      setIsSidebarCollapsed(true);
    } else {
      setIsSidebarCollapsed(false);
    }
  }, [session?.user?.role]);

  const startResizing = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  };

  const stopResizing = () => {
    setIsResizing(false);
  };

  const resizeSidebar = (e: MouseEvent) => {
    if (isResizing) {
      const newWidth = e.clientX;
      if (newWidth >= 200 && newWidth <= 450) {
        setSidebarWidth(newWidth);
        localStorage.setItem("sidebarWidth", newWidth.toString());
      }
    }
  };

  useEffect(() => {
    if (isResizing) {
      window.addEventListener("mousemove", resizeSidebar);
      window.addEventListener("mouseup", stopResizing);
    } else {
      window.removeEventListener("mousemove", resizeSidebar);
      window.removeEventListener("mouseup", stopResizing);
    }
    return () => {
      window.removeEventListener("mousemove", resizeSidebar);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [isResizing]);

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [router]);

  useEffect(() => {
    if (isBootstrapping) return;
    if (!session) {
      router.replace("/");
      return;
    }
    if (!canAccessWebDashboard(session.user.role)) {
      logout();
      router.replace("/");
      return;
    }
    // Management screens are hidden from teachers — send them back home.
    if (isManagementRoute(pathname) && !canManage(session.user.role)) {
      router.replace("/dashboard");
    }
  }, [isBootstrapping, logout, router, session, pathname]);

  const [theme, setTheme] = useState("classic");

  useEffect(() => {
    const savedTheme = localStorage.getItem("sns_theme");
    if (savedTheme) setTheme(savedTheme);
  }, []);

  if (isBootstrapping || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="rounded-3xl border border-[#F1F5F9] bg-white/80 px-6 py-5 text-sm text-slate-600 shadow-[0_20px_40px_rgba(15,23,42,0.08)]">
          Restoring your workspace...
        </div>
      </div>
    );
  }

  const isModern = theme === "modern";

  return (
    <main className={`${isModern ? 'bg-[#FAF9F6]' : 'bg-[var(--fg-app-bg)]'} flex h-screen relative overflow-hidden`}>
      {/* Sidebar Overlay for Mobile */}
      <div className={`fixed inset-0 z-[60] transition-all duration-500 lg:hidden ${
        isSidebarOpen ? "visible opacity-100" : "invisible opacity-0"
      }`}>
         <div 
           className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
           onClick={() => setIsSidebarOpen(false)}
         />
         <div className={`relative h-full w-[280px] bg-white transition-transform duration-500 ${
           isSidebarOpen ? "translate-x-0" : "-translate-x-full"
         }`}>
            <SidebarNav />
         </div>
      </div>

      {/* Desktop Sidebar */}
      <div 
        className={`hidden lg:block flex-shrink-0 ${isModern ? 'border-none' : ''} relative group transition-all duration-300 ${isSidebarCollapsed ? 'opacity-0 invisible pointer-events-none' : 'opacity-100 visible'}`}
        style={{ width: isSidebarCollapsed ? '0px' : `${sidebarWidth}px` }}
      >
        <SidebarNav onToggleCollapse={() => setIsSidebarCollapsed(true)} />
        {/* Resize Handle */}
        {!isSidebarCollapsed && !isModern && (
          <div 
            className={`sidebar-resizer ${isResizing ? 'is-resizing' : ''}`}
            onMouseDown={startResizing}
          />
        )}
      </div>
      
      <div className="flex-1 flex flex-col min-w-0 hide-scrollbar overflow-hidden relative z-10">
        {/* ── Modern Header ── */}
        {isModern && (
          <header className="sticky top-0 h-14 bg-white border-b border-slate-100 px-5 flex items-center justify-between z-40 flex-shrink-0">
            {/* Left: sidebar toggle + breadcrumb */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-all"
                title={isSidebarCollapsed ? "Show Sidebar" : "Hide Sidebar"}
              >
                <SidebarSimple size={18} weight="duotone" />
              </button>
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-all"
              >
                <List size={18} />
              </button>
              {/* Breadcrumb */}
              <nav className="hidden sm:flex items-center gap-1.5 text-[12px] font-semibold">
                <span className="text-slate-400">Workspace</span>
                <span className="text-slate-300">/</span>
                <span className="text-slate-800 capitalize">
                  {screenName(pathname)}
                </span>
              </nav>
            </div>

            {/* Right: actions */}
            <div className="flex items-center gap-1.5">
              {/* Dark mode toggle */}
              <button
                onClick={() => {
                  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
                  document.documentElement.setAttribute("data-theme", next);
                  localStorage.setItem("theme", next);
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-all"
                title="Toggle dark mode"
              >
                <Moon size={17} weight="duotone" />
              </button>

              {/* Notifications */}
              <button
                onClick={() => router.push("/dashboard/notifications")}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-all relative"
                title="Notifications"
              >
                <Bell size={17} weight="duotone" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#FF7F50]" />
              </button>

              {/* Chat */}
              <button
                onClick={() => router.push("/dashboard/chat")}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-all"
                title="Messages"
              >
                <ChatCircleDots size={17} weight="duotone" />
              </button>

              <div className="w-px h-5 bg-slate-100 mx-1" />

              {/* Export */}
              <button className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-bold hover:bg-slate-50 transition-all">
                <DownloadSimple size={14} weight="bold" />
                Export
              </button>

              {/* Quick Add (announcements are admin/leader only) */}
              {session.user.role !== "teacher" && (
              <button
                onClick={() => router.push("/dashboard/notice-post")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF7F50] text-white text-[11px] font-bold shadow-sm shadow-[#FF7F50]/30 hover:bg-[#e66a3e] transition-all active:scale-95"
              >
                <Plus size={13} weight="bold" />
                Quick Add
              </button>
              )}
            </div>
          </header>
        )}

        {/* ── Classic Header (Figma design) ── */}
        {!isModern && (
          <header className="sticky top-0 h-[52px] bg-[var(--fg-app-bg)] border-b border-[var(--fg-line)] px-4 lg:px-5 flex items-center justify-between z-40 flex-shrink-0">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <List size={18} />
              </button>

              {isSidebarCollapsed && (
                <button
                  onClick={() => setIsSidebarCollapsed(false)}
                  className="hidden lg:flex p-1.5 rounded-lg border border-slate-200 bg-white text-[var(--fg-orange)] hover:bg-slate-50 transition-colors"
                  title="Show Sidebar"
                >
                  <SidebarSimple size={16} weight="bold" />
                </button>
              )}

              <nav className="hidden sm:flex items-center gap-1.5 text-[13px]">
                <span className="text-slate-500">Workspace</span>
                <span className="text-slate-400">/</span>
                <span className="font-semibold text-[var(--fg-ink)] capitalize">
                  {screenName(pathname)}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
                  document.documentElement.setAttribute('data-theme', next);
                  localStorage.setItem('theme', next);
                }}
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
                title="Toggle Theme"
              >
                <Moon size={15} />
              </button>

              <div className="hidden sm:block">
                <NotificationCenter />
              </div>

              <button
                onClick={() => router.push('/dashboard/chat')}
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
                title="Messages"
              >
                <ChatCircleDots size={15} />
              </button>

              <div
                className="h-7 w-7 rounded-full bg-[var(--fg-ink)] text-white flex items-center justify-center text-[10px] font-bold overflow-hidden ml-1"
                title={`${session.user.name} · ${session.user.role}`}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="avatar" className="h-full w-full object-cover" />
                ) : (
                  session.user.name.slice(0, 2).toUpperCase()
                )}
              </div>

              <button
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[var(--fg-ink)] transition hover:bg-rose-50 hover:text-rose-600"
                onClick={logout}
              >
                Logout
              </button>
            </div>
          </header>
        )}
        <section className={`flex-1 overflow-hidden ${pathname === '/dashboard/chat' ? 'p-0' : isModern ? 'p-0 overflow-y-auto hide-scrollbar' : 'p-4 lg:p-[18px] overflow-y-auto hide-scrollbar'}`}>
          {children}
        </section>
      </div>
    </main>
  );
}
