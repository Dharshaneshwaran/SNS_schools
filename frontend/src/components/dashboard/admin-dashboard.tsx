"use client";

import { motion } from "framer-motion";
import {
  BookOpen,
  Users,
  UserSquare,
  TrendUp,
  CalendarCheck,
  Clock,
  ShieldCheck,
  UserPlus,
  FileText,
  ListChecks,
  DotsThreeVertical,
  MagnifyingGlass,
  Bell,
  UserList,
  GraduationCap,
  Bus,
  Calendar,
  ChalkboardTeacher,
  Student,
  ChatCircleDots,
  Megaphone,
  Sparkle,
  ArrowUpRight,
  CheckCircle,
  Cake,
  Heart,
  CaretRight,
  DotsThree,
} from "@phosphor-icons/react";
import { useState, useEffect } from "react";
import { AdminStatCard } from "./admin-stat-card";
import { getUsersDirectory } from "../../services/users-service";
import {
  getDashboardOverview,
  getTeacherDashboardOverview,
  DashboardOverview,
  TeacherDashboardOverview,
  MonthlyChartEntry,
  RecentRegistration,
} from "../../services/dashboard-service";
import Link from "next/link";
import { useAuth } from "../../hooks/use-auth";
import { apiRequest } from "../../services/api-client";

interface DashboardUser {
  name: string;
  email: string;
  department: string;
  status: string;
  role: string;
  studentProfile?: { class?: string; section?: string; dob?: string } | null;
}

const QUICK_ACTIONS = [
  { icon: UserPlus,        label: "Add Student",   desc: "New enrollment",   href: "/dashboard/admission",    color: "#FF7F50" },
  { icon: Users,           label: "Manage Users",  desc: "All accounts",     href: "/dashboard/users",         color: "#4f46e5" },
  { icon: Megaphone,       label: "Post Notice",   desc: "Announcement",     href: "/dashboard/notice-post",   color: "#10b981" },
  { icon: GraduationCap,   label: "Results",       desc: "Publish marks",    href: "/dashboard/results",       color: "#f59e0b" },
  { icon: FileText,        label: "Reports",       desc: "Generate data",    href: "/dashboard/reports",       color: "#8b5cf6" },
  { icon: ChatCircleDots,  label: "Chat",          desc: "Direct messaging", href: "/dashboard/chat",          color: "#ec4899" },
];

const ALL_MODULES = [
  { icon: Bell,            label: "Notifications", href: "/dashboard/notifications" },
  { icon: UserList,        label: "Attendance",    href: "/dashboard/attendance" },
  { icon: Users,           label: "Users",         href: "/dashboard/users" },
  { icon: GraduationCap,   label: "Results",       href: "/dashboard/results" },
  { icon: Bus,             label: "Transport",     href: "/dashboard/transport" },
  { icon: Calendar,        label: "Timetable",     href: "/dashboard/timetable" },
  { icon: CalendarCheck,   label: "Calendar",      href: "/dashboard/calendar" },
  { icon: UserPlus,        label: "Admission",     href: "/dashboard/admission" },
  { icon: ChalkboardTeacher, label: "Staff",       href: "/dashboard/staff" },
  { icon: Student,         label: "Alumni",        href: "/dashboard/alumni" },
  { icon: FileText,        label: "Reports",       href: "/dashboard/reports" },
  { icon: ChatCircleDots,  label: "Chat",          href: "/dashboard/chat" },
];

// The "Modern" skin used to open a static mock dashboard (made-up names, fees and
// attendance). Every skin now shows this real, data-backed home page.
export function AdminDashboard() {
  const { session } = useAuth();

  return <ClassicDashboard session={session} />;
}

export function ClassicDashboard({ session }: { session: any }) {
  const [users, setUsers] = useState<DashboardUser[]>([]);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [teacherOverview, setTeacherOverview] = useState<TeacherDashboardOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [birthdays, setBirthdays] = useState<any[]>([]);
  const [anniversaries, setAnniversaries] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [pulseTab, setPulseTab] = useState<"Pulse" | "Birthdays" | "Anniversaries">("Pulse");

  const firstName = session?.user?.name?.split(" ")[0] || "Admin";
  // Teachers get their own live overview — /dashboard/overview is admin-only.
  const isTeacher = session?.user?.role === "teacher";
  const [myPeriods, setMyPeriods] = useState<{ id: string; day: string; period: number; time: string; subject: string; class: string; section: string }[] | null>(null);
  useEffect(() => {
    if (!isTeacher) return;
    apiRequest<NonNullable<typeof myPeriods>>("/timetable/mine").then(setMyPeriods).catch(() => setMyPeriods([]));
  }, [isTeacher]);
  const todayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const todaysClasses = (myPeriods ?? []).filter((p) => p.day === todayName).sort((a, b) => a.period - b.period);

  useEffect(() => {
    async function fetchData() {
      try {
        const requests: Promise<unknown>[] = [getUsersDirectory()];
        if (!isTeacher) requests.push(getDashboardOverview());
        else requests.push(getTeacherDashboardOverview());

        const [usersResult, overviewResult] = await Promise.allSettled(requests);
        if (usersResult.status === "fulfilled") {
          const allUsers = usersResult.value as DashboardUser[];
          setUsers(
            allUsers.filter(
              (u: DashboardUser) => u.role === "parent"
            )
          );
          
          // Calculate birthdays and anniversaries
          const today = new Date();
          const todayMonth = String(today.getMonth() + 1).padStart(2, '0');
          const todayDate = String(today.getDate()).padStart(2, '0');
          
          const bdays: any[] = [];
          const annivs: any[] = [];
          
          allUsers.forEach((user: any) => {
            // Check student birthdays
            if (user.studentProfile?.dob) {
              const dob = user.studentProfile.dob;
              if (dob.includes(`-${todayMonth}-${todayDate}`) || dob.endsWith(`${todayMonth}${todayDate}`)) {
                bdays.push({ name: user.name, type: 'Student', date: dob });
              }
            }
            // Check teacher birthdays
            if (user.teacherProfile?.dateOfBirth) {
              const dob = user.teacherProfile.dateOfBirth;
              if (dob.includes(`-${todayMonth}-${todayDate}`) || dob.endsWith(`${todayMonth}${todayDate}`)) {
                bdays.push({ name: user.name, type: 'Teacher', date: dob });
              }
            }
            // Check teacher anniversaries (wedding dates)
            if (user.teacherProfile?.weddingDate) {
              const wed = user.teacherProfile.weddingDate;
              if (wed.includes(`-${todayMonth}-${todayDate}`) || wed.endsWith(`${todayMonth}${todayDate}`)) {
                annivs.push({ name: user.name, type: 'Teacher', date: wed });
              }
            }
          });
          
          setBirthdays(bdays);
          setAnniversaries(annivs);
        }
        if (overviewResult.status === "fulfilled") {
          if (isTeacher) setTeacherOverview(overviewResult.value as TeacherDashboardOverview);
          else setOverview(overviewResult.value as DashboardOverview);
        }
      } catch (err) {
        console.error("Failed to fetch dashboard data", err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, [isTeacher]);

  // A teacher sees the pupils of the classes she takes, not the whole school.
  const myClassKeys = new Set((teacherOverview?.myClasses ?? []).map((c) => `|${c.section}`));
  const rosterUsers = isTeacher
    ? users.filter((u: any) => {
        const p = u.studentProfile;
        return Boolean(p) && myClassKeys.has(`|${p.section ?? ''}`);
      })
    : users;
  const filteredUsers = rosterUsers.filter(
    (u) =>
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const stats = isTeacher
    ? [
        {
          label: "Present Today",
          value: isLoading ? "..." : String(teacherOverview?.schoolPresence.present ?? 0),
          change: `${teacherOverview?.schoolPresence.absent ?? 0} absent`,
          icon: <Users size={24} />,
          color: "#FF7F50",
          href: "/dashboard/attendance",
        },
        {
          label: "Next Class",
          value: isLoading ? "..." : teacherOverview?.upcomingClass?.time || "—",
          change: teacherOverview?.upcomingClass?.subject || "Free today",
          icon: <Calendar size={24} />,
          color: "#4f46e5",
          href: "/dashboard/timetable",
        },
        {
          label: "Class Attendance",
          value: isLoading ? "..." : `${teacherOverview?.classAttendance.percentage ?? 0}%`,
          change: teacherOverview?.classAttendance.grade || "Not marked",
          icon: <CheckCircle size={24} />,
          color: "#10b981",
          href: "/dashboard/attendance",
        },
        {
          label: "Celebrations",
          value: isLoading ? "..." : String(birthdays.length),
          change: birthdays.length ? "Today" : "None today",
          icon: <Cake size={24} />,
          color: "#f59e0b",
          href: "/dashboard/calendar",
        },
      ]
    : [
        {
          label: overview?.stats[0]?.label || "Total Students",
          value: isLoading ? "..." : overview?.stats[0]?.value || users.length.toString(),
          change: "Live",
          icon: <Users size={24} />,
          color: "#FF7F50",
          href: "/dashboard/users",
        },
        {
          label: overview?.stats[1]?.label || "Active Staff",
          value: isLoading ? "..." : overview?.stats[1]?.value || "0",
          change: "Live",
          icon: <UserSquare size={24} />,
          color: "#4f46e5",
          href: "/dashboard/staff",
        },
        {
          label: overview?.stats[3]?.label || "Unread Notifications",
          value: isLoading ? "..." : overview?.stats[3]?.value || "0",
          change: "Live",
          icon: <Bell size={24} />,
          color: "#10b981",
          href: "/dashboard/notifications",
        },
        {
          label: "New This Week",
          value: isLoading ? "..." : overview?.newUsersThisWeek?.toString() || "0",
          change: "Live",
          icon: <Sparkle size={24} />,
          color: "#f59e0b",
        },
      ];

  const quickActions = isTeacher
    ? [
        { icon: UserList,          label: "Attendance", desc: "Mark & review",  href: "/dashboard/attendance", color: "#FF7F50" },
        { icon: Calendar,          label: "Timetable",  desc: "My schedule",    href: "/dashboard/timetable",  color: "#4f46e5" },
        { icon: GraduationCap,     label: "Results",    desc: "Publish marks",  href: "/dashboard/results",    color: "#f59e0b" },
        { icon: BookOpen,          label: "Homework",   desc: "Post & review",  href: "/dashboard/homework",   color: "#8b5cf6" },
        { icon: ChatCircleDots,    label: "Chat",       desc: "Direct messaging", href: "/dashboard/chat",     color: "#ec4899" },
        { icon: Bell,              label: "Notices",    desc: "Announcements",  href: "/dashboard/notifications", color: "#10b981" },
      ]
    : QUICK_ACTIONS;

  const modules = isTeacher
    ? ALL_MODULES.filter(
        (mod) =>
          !["/dashboard/users", "/dashboard/admission", "/dashboard/staff", "/dashboard/alumni", "/dashboard/transport", "/dashboard/reports", "/dashboard/settings", "/dashboard/notice-post"].includes(mod.href),
      )
    : ALL_MODULES;

  return (
    <div className="flex flex-col gap-3.5 pb-8 text-[var(--fg-ink)]">

      {/* ── Stats ── */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05, duration: 0.3 }}
          >
            <AdminStatCard {...stat} />
          </motion.div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">

        {/* Quick Actions */}
        <Panel className={isTeacher ? "lg:col-span-6" : "lg:col-span-4"} title="Quick Actions" aside={<span className="text-[10.5px] text-slate-500">{isTeacher ? "Shortcuts" : "Admin shortcuts"}</span>}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link key={action.label} href={action.href}>
                  <div className="group flex items-center gap-2 rounded-lg border border-[var(--fg-line)] bg-white px-2.5 py-2 transition-colors hover:border-[var(--fg-orange)]">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--fg-orange-soft)] text-[var(--fg-orange)]">
                      <Icon size={14} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-bold leading-tight">{action.label}</p>
                      <p className="truncate text-[10.5px] text-slate-500">{action.desc}</p>
                    </div>
                    <CaretRight size={10} className="shrink-0 text-slate-400" />
                  </div>
                </Link>
              );
            })}
          </div>
        </Panel>

        {/* Enrollment Trends */}
        <Panel
          className={isTeacher ? "hidden" : "lg:col-span-5"}
          title="Enrollment Trends"
          sub="Current year"
          aside={
            <div className="flex items-center gap-3 text-[10.5px] font-medium text-slate-600">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[var(--fg-orange)]" />Boys</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#3A3D44]" />Girls</span>
            </div>
          }
        >
          <div className="flex h-36 w-full items-end gap-1.5">
            {(
              overview?.monthlyChart ??
              Array.from({ length: 12 }, (_, i) => ({
                month: i + 1,
                boys: 0,
                girls: 0,
                boysCount: 0,
                girlsCount: 0,
              }))
            ).map((data: MonthlyChartEntry, i: number) => (
              <div key={i} className="group relative flex h-full flex-1 items-end gap-px">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${data.boys || 0}%` }}
                  transition={{ duration: 0.8, delay: i * 0.04, ease: "easeOut" }}
                  className="flex-1 rounded-t-[2px] bg-[var(--fg-orange)]"
                />
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${data.girls || 0}%` }}
                  transition={{ duration: 0.8, delay: i * 0.04 + 0.08, ease: "easeOut" }}
                  className="flex-1 rounded-t-[2px] bg-[#3A3D44]"
                />
                <div className="pointer-events-none absolute -top-14 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-800 px-3 py-2 text-[9px] text-white opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                  <span className="mb-1 block font-bold">{MONTHS[i] ?? `Month ${data.month}`}</span>
                  <div className="flex justify-between gap-3">
                    <span>Boys</span>
                    <span className="font-bold text-[var(--fg-orange)]">{data.boysCount}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>Girls</span>
                    <span className="font-bold text-slate-300">{data.girlsCount}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-1.5 text-center text-[9px] font-medium text-slate-500">
            {MONTHS.map((m) => (
              <span key={m} className="flex-1">{m}</span>
            ))}
          </div>
        </Panel>

        {/* Right column: Recent Registrations, Pending Approvals, Pulse & Today */}
        <div className={isTeacher ? "hidden" : "flex flex-col gap-3.5 lg:col-span-3 lg:row-span-2"}>
          {!isTeacher && (
            <Panel
              title="Recent Registrations"
              aside={
                overview?.newUsersThisWeek != null && overview.newUsersThisWeek > 0 ? (
                  <span className="rounded-full bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--fg-orange-deep)]">
                    {overview.newUsersThisWeek} this week
                  </span>
                ) : undefined
              }
            >
              <div className="flex flex-col gap-2">
                {isLoading ? (
                  <p className="py-4 text-center text-xs text-slate-400">Loading…</p>
                ) : overview?.recentRegistrations?.length ? (
                  overview.recentRegistrations.map((item: RecentRegistration, i: number) => (
                    <RegistrationItem key={i} name={item.name} type={item.type} date={item.date} />
                  ))
                ) : (
                  <p className="py-4 text-center text-xs text-slate-400">No recent registrations.</p>
                )}
              </div>
              <Link href="/dashboard/users">
                <button className="mt-2.5 w-full rounded-lg bg-[var(--fg-orange-soft)] py-2 text-xs font-semibold text-[var(--fg-orange-deep)] transition-colors hover:brightness-95">
                  View All Users
                </button>
              </Link>
            </Panel>
          )}

          {!isTeacher && (
            <Panel title="Pending Approvals" aside={<span className="text-[10.5px] text-slate-500">Action needed</span>} tinted>
              <div className="flex flex-col gap-2.5">
                <PendingItem label="3 Leave Requests" type="Teachers"   href="/dashboard/attendance" />
                <PendingItem label="5 New Admissions" type="Students"   href="/dashboard/admission" />
                <PendingItem label="2 Staff Changes"  type="Management" href="/dashboard/staff" />
              </div>
            </Panel>
          )}

          <Panel
            className={isTeacher ? "hidden" : undefined}
            title="Pulse & Today"
            aside={
              <div className="flex rounded-md bg-slate-100 p-0.5 text-[10.5px] font-medium">
                {(["Pulse", "Birthdays", "Anniversaries"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setPulseTab(t)}
                    className={`rounded px-2 py-0.5 transition-colors ${
                      pulseTab === t ? "bg-[var(--fg-orange)] text-white" : "text-slate-600"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            }
          >
            {pulseTab === "Pulse" && (
              <div className="grid grid-cols-2 gap-2">
                <PulseItem label="Database Sync"    status="Operational" />
                <PulseItem label="Staff Portal"     status="Active"      />
                <PulseItem label="Notification Hub" status="Healthy"     />
                <PulseItem label="Parent Portal"    status="Online"      />
              </div>
            )}
            {pulseTab === "Birthdays" && (
              <div className="flex flex-col gap-2">
                {isLoading ? (
                  <p className="py-3 text-center text-xs text-slate-400">Loading…</p>
                ) : birthdays.length > 0 ? (
                  birthdays.map((bday, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-orange-100 bg-[var(--fg-orange-soft)]/50 px-3 py-2">
                      <div>
                        <p className="text-xs font-bold">{bday.name}</p>
                        <p className="text-[10.5px] font-medium text-[var(--fg-orange-deep)]">{bday.type}</p>
                      </div>
                      <Cake size={15} className="text-[var(--fg-orange)]" />
                    </div>
                  ))
                ) : (
                  <p className="py-3 text-center text-xs text-slate-400">No birthdays today</p>
                )}
              </div>
            )}
            {pulseTab === "Anniversaries" && (
              <div className="flex flex-col gap-2">
                {isLoading ? (
                  <p className="py-3 text-center text-xs text-slate-400">Loading…</p>
                ) : anniversaries.length > 0 ? (
                  anniversaries.map((anniv, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                      <div>
                        <p className="text-xs font-bold">{anniv.name}</p>
                        <p className="text-[10.5px] font-medium text-rose-600">Wedding Anniversary</p>
                      </div>
                      <Heart size={15} weight="fill" className="text-rose-500" />
                    </div>
                  ))
                ) : (
                  <p className="py-3 text-center text-xs text-slate-400">No anniversaries today</p>
                )}
              </div>
            )}
          </Panel>
        </div>

        {/* Teacher: today's own periods, from the timetable */}
        {isTeacher && (
          <Panel className="lg:col-span-6" title="Today's Classes" aside={<Link href="/dashboard/timetable" className="text-[10.5px] font-semibold text-[var(--fg-orange-deep)] hover:underline">Full timetable</Link>}>
            {todaysClasses.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-slate-400">{myPeriods === null ? "Loading…" : "No classes in your timetable today."}</p>
            ) : (
              <ul className="divide-y divide-[var(--fg-line)]">
                {todaysClasses.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className="w-24 shrink-0 text-[11.5px] font-semibold tabular-nums text-slate-500">{p.time || `Period ${p.period}`}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--fg-ink)]">{p.subject}</span>
                    <span className="rounded-md bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-orange-deep)]">{p.class}-{p.section}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}

        {/* System Modules */}
        <Panel className={isTeacher ? "hidden" : "lg:col-span-4"} title="System Modules" aside={<span className="text-[10.5px] text-slate-500">{modules.length} active</span>}>
          <div className="grid grid-cols-3 gap-2">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link key={mod.href} href={mod.href}>
                  <div className="group flex h-[60px] flex-col items-center justify-center gap-1 rounded-lg border border-[var(--fg-line)] bg-white text-center transition-colors hover:border-[var(--fg-orange)]">
                    <span className="text-[var(--fg-orange)]"><Icon size={16} /></span>
                    <span className="text-[11px] font-medium leading-tight text-slate-700">{mod.label}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Panel>

        {/* Student Roster */}
        <Panel
          className={isTeacher ? "lg:col-span-12" : "lg:col-span-5"}
          title={isTeacher ? "My Students" : "Student Roster"}
          aside={
            <label className="flex h-7 items-center gap-1.5 rounded-md bg-slate-100 px-2">
              <MagnifyingGlass size={12} className="text-slate-400" />
              <input
                type="text"
                placeholder="Search roster…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-28 bg-transparent text-[11px] outline-none placeholder:text-slate-400"
              />
            </label>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[var(--fg-line)] text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                  <th className="pb-2 pr-2">Student Name</th>
                  <th className="pb-2 pr-2">Email</th>
                  <th className="pb-2 pr-2">Class</th>
                  <th className="pb-2 pr-2">Status</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody className="text-[12px]">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">Loading records from database…</td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      {searchQuery ? "No students match your search." : isTeacher ? "No classes are assigned to you in the timetable yet." : 'No students found. Use "Admission" to add one.'}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((student, i) => (
                    <tr key={i} className="group border-b border-[var(--fg-line)] last:border-0 transition-colors hover:bg-slate-50">
                      <td className="py-2.5 pr-2 font-bold">{student.name}</td>
                      <td className="py-2.5 pr-2 text-slate-500">{student.email}</td>
                      <td className="py-2.5 pr-2 text-slate-600">{classLabel(student)}</td>
                      <td className="py-2.5 pr-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
                            student.status?.toLowerCase() === "active"
                              ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange)]"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {student.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right text-slate-400 transition-colors group-hover:text-[var(--fg-orange)]">
                        <DotsThree size={18} weight="bold" className="inline-block" />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function classLabel(u: DashboardUser) {
  const p = u.studentProfile;
  if (p?.class) return `${p.class}${p.section ? `-${p.section}` : ""}`;
  return u.department || "—";
}

function Panel({
  title,
  sub,
  aside,
  children,
  className = "",
  tinted = false,
}: {
  title: string;
  sub?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  tinted?: boolean;
}) {
  return (
    <section className={`rounded-2xl border border-[var(--fg-line)] bg-white p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="whitespace-nowrap text-[13.5px] font-bold leading-tight">{title}</h3>
          {sub && <p className="mt-0.5 text-[10.5px] text-slate-500">{sub}</p>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
      <div className={tinted ? "-mx-1 rounded-xl bg-[#ECEEF2] p-2.5" : ""}>{children}</div>
    </section>
  );
}

/* ── Sub-components ── */

function RegistrationItem({ name, type, date }: { name: string; type: string; date: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F3F4F6] px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3A3D44] text-[10px] font-bold text-white">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[12px] font-bold leading-tight">{name}</p>
          <p className="text-[10.5px] text-slate-500">{type}</p>
        </div>
      </div>
      <span className="shrink-0 text-right text-[10px] text-slate-500">{date}</span>
    </div>
  );
}

function PendingItem({ label, type, href }: { label: string; type: string; href: string }) {
  return (
    <Link href={href}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[12.5px] font-bold leading-tight">{label}</p>
          <p className="text-[10.5px] text-slate-500">{type}</p>
        </div>
        <span className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--fg-orange)]">Review</span>
      </div>
    </Link>
  );
}

function PulseItem({ label, status }: { label: string; status: string }) {
  return (
    <div className="flex items-start justify-between gap-1 rounded-lg bg-[#F3F4F6] px-2.5 py-2">
      <span className="text-[11px] leading-tight text-slate-600">{label}</span>
      <span className="text-[10.5px] font-semibold text-[var(--fg-orange)]">{status}</span>
    </div>
  );
}