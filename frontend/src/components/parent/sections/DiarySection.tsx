"use client";

import { useState, useEffect, useRef } from "react";
import { formatDate } from "../../../lib/screen-names";
import { motion, AnimatePresence } from "framer-motion";
import { 
  BookOpen, 
  Clock, 
  CalendarCheck, 
  Bell, 
  CalendarBlank,
  Funnel,
  MapPin,
  CaretRight
} from "@phosphor-icons/react";

import { Student } from "../../../types/dashboard";
import { DashboardTheme } from "../../../types/theme";
import { getHomework, Homework } from "../../../services/homework-service";
import { apiRequest } from "../../../services/api-client";
import { useAuth } from "../../../hooks/use-auth";

type Tab = "homework" | "events";

const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
  { key: "homework",       label: "Homework",        icon: <BookOpen size={16} /> },
  { key: "events",         label: "Upcoming Events", icon: <CalendarBlank size={16} /> },
];

// Removed mock arrays (hwData, classTT, examTT, upcomingEvents, notifications)
// using real API calls instead.

export default function DiarySection({ student, theme }: { student: Student; theme: DashboardTheme }) {
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>("homework");
  const [hwFilter, setHwFilter] = useState<string>("All");
  const [homework, setHomework] = useState<Homework[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [timetable, setTimetable] = useState<{ day: string; periods: string[] }[]>([]);
  const [examSchedule, setExamSchedule] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!student.class || !student.section) return;
    
    setIsLoading(true);
    
    Promise.all([
      getHomework(student.class, student.section).then(setHomework).catch(() => {}),
      apiRequest<any[]>('/announcements').then(setAnnouncements).catch(() => {}),
      apiRequest<any[]>(`/timetable/student?class=${student.class}&section=${student.section}`).then((data) => {
        // Transform TimetableEntry[] to { day, periods } format
        const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
        const formatted = days.map(day => {
          const dayEntries = (data || []).filter(e => e.day === day).sort((a, b) => a.period - b.period);
          const maxPeriod = Math.max(6, ...dayEntries.map(e => e.period));
          const periods = Array.from({ length: maxPeriod }, (_, i) => {
            const entry = dayEntries.find(e => e.period === i + 1);
            return entry ? entry.subject : "-";
          });
          return { day, periods };
        });
        setTimetable(formatted);
      }).catch(() => {}),
      apiRequest<any[]>(`/exams/schedule?class=${student.class}&section=${student.section}`).then(setExamSchedule).catch(() => {})
    ]).finally(() => {
      setIsLoading(false);
    });
    
  }, [student.class, student.section]);

  const subjects = ["All", ...Array.from(new Set(homework.map(h => h.subject)))];
  const filteredHw = hwFilter === "All" ? homework : homework.filter(h => h.subject === hwFilter);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Tabs */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", background: theme.isDark ? "rgba(255,255,255,0.05)" : "#f1f5f9", padding: "6px", borderRadius: 16, width: "fit-content" }}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 20px", borderRadius: 12, border: "none",
                  cursor: "pointer", fontSize: 14, fontWeight: 700,
                  background: isActive ? (theme.isDark ? "rgba(255,255,255,0.1)" : "#FFFFFF") : "transparent",
                  color: isActive ? "#E8832A" : theme.textMuted,
                  boxShadow: isActive ? "0 4px 12px rgba(0,0,0,0.05)" : "none",
                  transition: "all 0.2s",
                  fontFamily: "var(--font-inter,'Inter',sans-serif)",
                }}>
                {tab.icon} {tab.label}
              </button>
            );
          })}
        </div>


      {/* Content */}
      <AnimatePresence mode="wait">
        {activeTab === "homework" && (
          <motion.div 
            key="homework" 
            initial={{ opacity: 0, y: 12 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: -12 }} 
            transition={{ duration: 0.2 }}
            style={{ width: "100%", display: "flex", flexDirection: "column", gap: 24 }}
          >
            {/* Subject filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: theme.textMuted, marginRight: 4 }}>
                <Funnel size={18} weight="bold" />
                <span style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase" }}>Subject:</span>
              </div>
              {subjects.map(sub => (
                <button 
                  key={`filter-${sub}`}
                  onClick={() => setHwFilter(sub)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 100,
                    border: `1px solid ${hwFilter === sub ? theme.primary : theme.border}`,
                    background: hwFilter === sub ? theme.primary + "10" : "transparent",
                    color: hwFilter === sub ? theme.primary : theme.textMuted,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                >
                  {sub}
                </button>
              ))}
            </div>

            {/* Class homework, laid out like a chat so earlier days can be read by scrolling up */}
            <HomeworkFeed items={filteredHw} theme={theme} />
          </motion.div>
        )}



        {activeTab === "events" && (
          <motion.div 
            key="events" 
            initial={{ opacity: 0, y: 12 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: -12 }} 
            transition={{ duration: 0.2 }}
            style={{ width: "100%", display: "flex", flexDirection: "column", gap: 20 }}
          >
            {announcements.map((ev, i) => (
              <motion.div
                key={`event-${ev.id}-${i}`}
                className="premium-card"
                style={{
                  padding: "16px 24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(232,131,42,0.08)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <CalendarBlank size={24} color="#E8832A" weight="bold" />
                  </div>
                  <div>
                    <p style={{ fontWeight: 700, fontSize: 16, color: theme.text }}>{ev.title}</p>
                    <p style={{ fontSize: 13, color: theme.textMuted, fontWeight: 600, marginTop: 2 }}>{formatDate(ev.createdAt)}</p>
                  </div>
                </div>
                <span style={{ 
                  padding: "8px 16px", borderRadius: 12, fontSize: 13, fontWeight: 700, 
                  background: theme.isDark ? "rgba(255,255,255,0.05)" : "#F1F5F9",
                  color: "#E8832A",
                }}>{ev.target === 'all' ? 'Announcement' : ev.target.toUpperCase()}</span>
              </motion.div>
            ))}
            {announcements.length === 0 && (
              <p style={{ textAlign: "center", color: theme.textMuted, padding: "40px" }}>No upcoming events or announcements.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const SENDER_COLOURS = ["#B8621A", "#2563EB", "#047857", "#7C3AED", "#BE185D", "#0E7490"];
const colourOf = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SENDER_COLOURS[h % SENDER_COLOURS.length];
};

const dayText = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

/** Homework as a chat: oldest at the top, newest at the bottom, grouped by the day it was posted. */
function HomeworkFeed({ items, theme }: { items: Homework[]; theme: DashboardTheme }) {
  const ref = useRef<HTMLDivElement>(null);
  const ordered = [...items].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));

  // Open at the newest homework, the way a chat does.
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items]);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div
      ref={ref}
      aria-label="Homework messages"
      style={{
        maxHeight: "min(68vh, 640px)",
        minHeight: 240,
        overflowY: "auto",
        padding: "16px 14px",
        borderRadius: 12,
        background: theme.isDark ? "#0B141A" : "#F3EEE6",
        border: `1px solid ${theme.border}`,
      }}
    >
      {ordered.length === 0 ? (
        <p style={{ textAlign: "center", color: theme.textMuted, padding: "48px 12px", fontWeight: 600 }}>
          No homework has been posted for your class yet.
        </p>
      ) : (
        ordered.map((hw, i) => {
          const showDay = i === 0 || new Date(hw.createdAt).toDateString() !== new Date(ordered[i - 1].createdAt).toDateString();
          const teacher = hw.teacherName ?? "Class teacher";
          const overdue = hw.dueDate < today;
          return (
            <div key={hw.id}>
              {showDay && (
                <div style={{ display: "flex", justifyContent: "center", margin: "14px 0 10px" }}>
                  <span style={{ padding: "3px 12px", borderRadius: 100, fontSize: 11, fontWeight: 700, background: theme.isDark ? "#182229" : "rgba(255,255,255,0.9)", color: theme.textMuted, boxShadow: "0 1px 1px rgba(0,0,0,0.06)" }}>
                    {dayText(hw.createdAt)}
                  </span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: 8 }}>
                <div
                  style={{
                    maxWidth: "min(88%, 520px)",
                    padding: "8px 12px 6px",
                    borderRadius: "4px 16px 16px 16px",
                    background: theme.isDark ? "#202C33" : "#FFFFFF",
                    boxShadow: "0 1px 1px rgba(0,0,0,0.08)",
                  }}
                >
                  <p style={{ fontSize: 12, fontWeight: 700, color: colourOf(teacher), marginBottom: 4 }}>{teacher}</p>
                  <span style={{ display: "inline-block", fontSize: 10, fontWeight: 700, color: theme.primary, textTransform: "uppercase", letterSpacing: "0.1em", background: theme.primary + "10", padding: "3px 8px", borderRadius: 6, marginBottom: 6 }}>
                    {hw.subject}
                  </span>
                  <p style={{ fontSize: 15, fontWeight: 700, color: theme.text, lineHeight: 1.35 }}>{hw.title}</p>
                  {hw.description ? (
                    <p style={{ fontSize: 13, color: theme.textMuted, marginTop: 4, whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{hw.description}</p>
                  ) : null}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: overdue ? "#B91C1C" : theme.text }}>
                      <CalendarBlank size={14} weight="bold" />
                      Due {new Date(hw.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
                    </span>
                    {overdue ? (
                      <span style={{ fontSize: 10, fontWeight: 700, color: "#B91C1C", background: "#FEE2E2", padding: "2px 7px", borderRadius: 6 }}>PAST DUE</span>
                    ) : null}
                  </div>
                  <p style={{ fontSize: 10, color: theme.textMuted, textAlign: "right", marginTop: 4 }}>
                    {new Date(hw.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}