"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell, BookOpen, ChartBar, Bus, Gear, Images, CaretDown, SignOut, ChatCircleDots, House,
} from "@phosphor-icons/react";
import { MenuKey, Student } from "../../types/dashboard";
import { DashboardTheme } from "../../types/theme";
import { clearSession } from "../../lib/session-storage";

interface Props {
  students: Student[];
  activeStudent: Student;
  setActiveStudent: (s: Student) => void;
  activeMenu: MenuKey;
  setActiveMenu: (m: MenuKey) => void;
  theme: DashboardTheme;
  onMenuClick?: () => void;
  /** Unread announcements, shown on the Announcements entry. */
  unreadCount?: number;
}

/**
 * Parent portal sidebar. Same structure and tokens as the staff console sidebar
 * (brand tile, small caps section titles, soft orange active row) so a parent and
 * a teacher see one product.
 */
export default function ParentSidebar({
  students, activeStudent, setActiveStudent, activeMenu, setActiveMenu, theme, onMenuClick, unreadCount = 0,
}: Props) {
  const [showStudentDropdown, setShowStudentDropdown] = useState(false);
  const router = useRouter();

  const handleSignOut = () => {
    clearSession();
    router.push("/login");
  };

  const sections: {
    title: string;
    items: { key: MenuKey; label: string; icon: any; count?: number }[];
  }[] = [
    {
      title: "WORKSPACE",
      items: [
        { key: "dashboard", label: "Dashboard", icon: House },
        { key: "diary", label: "Diary & Homework", icon: BookOpen },
        { key: "notifications", label: "Announcements", icon: Bell, count: unreadCount },
        { key: "communication", label: "Messages", icon: ChatCircleDots },
        { key: "events", label: "Event Gallery", icon: Images },
      ],
    },
    {
      title: "TOOLS",
      items: [
        { key: "academic", label: "Academic Reports", icon: ChartBar },
        { key: "transport", label: "Transport", icon: Bus },
        { key: "settings", label: "Settings", icon: Gear },
      ],
    },
  ];

  const soft = theme.isDark ? "rgba(232,131,42,0.16)" : "#FDEBD3";
  const softText = theme.isDark ? "#F4A860" : "#B8621A";

  return (
    <aside
      className="hide-scrollbar"
      style={{
        width: 240,
        height: "100vh",
        background: theme.sidebarBg,
        borderRight: `1px solid ${theme.border}`,
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        zIndex: 50,
        overflow: "visible",
      }}
    >
      {/* Brand */}
      <div style={{ padding: "14px 14px 10px", display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 32, height: 32, borderRadius: 8, background: "#E8832A", color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 14, flexShrink: 0,
          }}
        >
          S
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: theme.text, lineHeight: 1, letterSpacing: "-0.01em" }}>SNS Academy</p>
          <p style={{ fontSize: 10, fontWeight: 500, color: theme.textMuted, marginTop: 4 }}>Parent Portal</p>
        </div>
      </div>

      {/* Student switcher */}
      <div style={{ padding: "4px 12px 14px", position: "relative" }}>
        <div
          style={{
            display: "flex", alignItems: "center", background: theme.cardBg,
            border: `1px solid ${theme.border}`, borderRadius: 10, overflow: "hidden",
          }}
        >
          <button
            onClick={() => { setActiveMenu("profile"); onMenuClick?.(); }}
            style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "8px 0 8px 10px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
          >
            <div
              style={{
                width: 30, height: 30, borderRadius: "50%", background: soft, color: softText,
                fontWeight: 700, fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}
            >
              {activeStudent.avatar}
            </div>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 12.5, fontWeight: 600, color: theme.text, lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {activeStudent.name}
              </p>
              <p style={{ fontSize: 11, color: theme.textMuted }}>Class {activeStudent.class}-{activeStudent.section}</p>
            </div>
          </button>
          {students.length > 1 && (
            <button
              onClick={() => setShowStudentDropdown(!showStudentDropdown)}
              aria-label="Switch student"
              aria-expanded={showStudentDropdown}
              style={{ padding: "0 10px", alignSelf: "stretch", background: "none", border: "none", borderLeft: `1px solid ${theme.border}`, cursor: "pointer", display: "flex", alignItems: "center" }}
            >
              <CaretDown size={13} weight="bold" color={theme.textMuted} style={{ transform: showStudentDropdown ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
            </button>
          )}
        </div>

        <AnimatePresence>
          {showStudentDropdown && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              style={{
                position: "absolute", top: "100%", left: 12, right: 12, background: theme.cardBg, borderRadius: 10,
                border: `1px solid ${theme.border}`, boxShadow: "0 1px 2px rgba(16,24,40,0.04)", zIndex: 100, marginTop: -8, overflow: "hidden",
              }}
            >
              {students.map((student) => (
                <button
                  key={student.id}
                  onClick={() => { setActiveStudent(student); setShowStudentDropdown(false); onMenuClick?.(); }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 12px",
                    background: activeStudent.id === student.id ? soft : "transparent", border: "none",
                    borderBottom: `1px solid ${theme.border}`, cursor: "pointer", textAlign: "left",
                  }}
                >
                  <div style={{ width: 26, height: 26, borderRadius: "50%", background: soft, color: softText, fontWeight: 700, fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {student.avatar}
                  </div>
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 600, color: theme.text }}>{student.name}</p>
                    <p style={{ fontSize: 11, color: theme.textMuted }}>Class {student.class}-{student.section}</p>
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation */}
      <nav style={{ flex: 1, padding: "0 8px", overflowY: "auto" }} className="hide-scrollbar" aria-label="Parent portal">
        {sections.map((section) => (
          <div key={section.title} style={{ marginBottom: 14 }}>
            <p style={{ fontSize: 10, fontWeight: 600, color: theme.textMuted, letterSpacing: "0.1em", padding: "0 12px", margin: "10px 0 6px" }}>
              {section.title}
            </p>
            {section.items.map((item) => {
              const isActive = activeMenu === item.key;
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => { setActiveMenu(item.key); onMenuClick?.(); }}
                  aria-current={isActive ? "page" : undefined}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "7px 12px", borderRadius: 8,
                    border: "none", background: isActive ? soft : "transparent", color: isActive ? softText : theme.text,
                    cursor: "pointer", marginBottom: 2, textAlign: "left",
                    transition: "background-color 0.15s, color 0.15s",
                  }}
                >
                  <Icon size={16} weight="regular" style={{ flexShrink: 0, color: isActive ? softText : theme.textMuted }} />
                  <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 500, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {item.label}
                  </span>
                  {item.count ? (
                    <span style={{ minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: theme.isDark ? "rgba(255,255,255,0.10)" : "#E9ECEF", color: theme.textMuted, fontSize: 10.5, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {item.count > 99 ? "99+" : item.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sign out */}
      <div style={{ padding: "10px 12px", borderTop: `1px solid ${theme.border}` }}>
        <button
          onClick={handleSignOut}
          style={{
            width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 8,
            border: "none", background: "transparent", color: theme.textMuted, cursor: "pointer", fontSize: 13, fontWeight: 500,
          }}
        >
          <SignOut size={16} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
