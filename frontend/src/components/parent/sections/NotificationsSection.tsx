"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, Megaphone, CheckCircle, ClockCounterClockwise, SpinnerGap } from "@phosphor-icons/react";
import { DashboardTheme } from "../../../types/theme";
import { notificationService, AppNotification } from "../../../services/notification-service";
import { Announcement, getAnnouncements } from "../../../services/announcements-service";
import { useAuth } from "../../../hooks/use-auth";

function timeAgo(value: string) {
  const date = new Date(value);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 172800) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function NotificationsSection({ theme }: { theme: DashboardTheme }) {
  const { session } = useAuth();
  const [tab, setTab] = useState<"personal" | "announcements">("personal");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  // Load both on mount and mark personal notifications as read
  useEffect(() => {
    if (!session?.accessToken) return;
    const token = session.accessToken;

    setLoading(true);
    setLoadError(null);
    Promise.all([
      notificationService.getNotifications(token),
      getAnnouncements(0, 50),
    ])
      .then(([notifs, ann]) => {
        setNotifications(notifs);
        setAnnouncements(ann.filter((a) => a.target === "all" || a.target === "parents"));
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Could not load your notifications."))
      .finally(() => setLoading(false));
  }, [session?.accessToken]);

  const unreadPersonal = notifications.filter((n) => !n.isRead).length;

  const open = (n: AppNotification) => {
    if (n.isRead || !session?.accessToken) return;
    setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    notificationService.markAsRead(session.accessToken, n.id).catch(() => {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: false } : x)));
    });
  };
  const readAll = () => {
    if (!session?.accessToken) return;
    setNotifications((prev) => prev.map((x) => ({ ...x, isRead: true })));
    notificationService.markAllAsRead(session.accessToken).catch(() => {});
  };
  const shown = filter === "unread" ? notifications.filter((n) => !n.isRead) : notifications;
  const groups = (() => {
    const out = new Map<string, AppNotification[]>();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (const n of shown) {
      const d = new Date(n.createdAt); d.setHours(0, 0, 0, 0);
      const days = Math.round((today.getTime() - d.getTime()) / 86400000);
      const key = days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : "Earlier";
      out.set(key, [...(out.get(key) ?? []), n]);
    }
    return [...out.entries()];
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      style={{ width: "100%", display: "flex", flexDirection: "column", gap: 20 }}
    >
      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, background: theme.isDark ? "rgba(255,255,255,0.04)" : "#E9ECEF", borderRadius: 10, padding: 3, alignSelf: "flex-start" }}>
        {(["personal", "announcements"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: "7px 16px", borderRadius: 8, border: "none", cursor: "pointer",
              fontWeight: 700, fontSize: 13, transition: "all 0.2s",
              background: tab === t ? (theme.isDark ? "rgba(255,255,255,0.12)" : "#FFFFFF") : "transparent",
              color: tab === t ? "#111318" : theme.textMuted,
              boxShadow: tab === t ? "0 1px 2px rgba(16,24,40,0.06)" : "none",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            }}
          >
            {t === "personal" ? <Bell size={14} weight="bold" /> : <Megaphone size={14} weight="bold" />}
            {t === "personal" ? "My Alerts" : "Announcements"}
            {t === "personal" && unreadPersonal > 0 && (
              <span style={{ background: "#111318", color: "white", borderRadius: 99, fontSize: 10, fontWeight: 700, padding: "1px 6px" }}>
                {unreadPersonal}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <SpinnerGap size={36} className="animate-spin" color="#111318" />
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {/* Personal notifications */}
          {tab === "personal" && (
            <motion.div key="personal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {loadError ? (
                <div className="premium-card" role="alert" style={{ padding: "40px 24px", textAlign: "center" }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: theme.text }}>Could not load your notifications</p>
                  <p style={{ fontSize: 13, color: theme.textMuted, marginTop: 4 }}>{loadError}</p>
                  <button onClick={() => window.location.reload()} style={{ marginTop: 14, padding: "8px 16px", borderRadius: 10, border: "none", background: "#111318", color: "white", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Try again</button>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {(["all", "unread"] as const).map((f) => (
                      <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
                        style={{ padding: "6px 14px", borderRadius: 99, border: "1px solid " + (filter === f ? "#111318" : "#E4E7EC"), background: filter === f ? "#111318" : "white", color: filter === f ? "white" : "#344054", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                        {f === "all" ? "All" : `Unread${unreadPersonal ? ` (${unreadPersonal})` : ""}`}
                      </button>
                    ))}
                    {unreadPersonal > 0 && (
                      <button onClick={readAll} style={{ marginLeft: "auto", padding: "6px 12px", borderRadius: 10, border: "none", background: "transparent", color: "#111318", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>Mark all read</button>
                    )}
                  </div>
                  {shown.length === 0 ? (
                    <div className="premium-card" style={{ padding: "64px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                      <CheckCircle size={56} weight="duotone" color={theme.textMuted} style={{ opacity: 0.4 }} />
                      <p style={{ fontSize: 16, fontWeight: 700, color: theme.text }}>{filter === "unread" ? "Nothing unread" : "You're all caught up"}</p>
                      <p style={{ fontSize: 13, color: theme.textMuted }}>{filter === "unread" ? "New alerts from the school will appear here." : "Alerts from the school and your child's teachers will appear here."}</p>
                    </div>
                  ) : groups.map(([name, items]) => (
                    <div key={name}>
                      <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: theme.textMuted, margin: "0 0 8px 6px" }}>{name}</p>
                      <div className="premium-card" style={{ padding: 0, overflow: "hidden" }}>
                        {items.map((n, i) => (
                          <button key={n.id} onClick={() => open(n)} aria-label={`${n.isRead ? "" : "Unread. "}${n.title}`}
                            style={{ display: "flex", alignItems: "flex-start", gap: 14, width: "100%", textAlign: "left", padding: "16px 20px", background: "transparent", border: "none", borderTop: i ? "1px solid #F2F4F7" : "none", cursor: n.isRead ? "default" : "pointer" }}>
                            <span style={{ width: 40, height: 40, borderRadius: 999, flexShrink: 0, background: "#F2F4F7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <Bell size={20} weight="duotone" color="#111318" />
                            </span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{ display: "block", fontSize: 14, fontWeight: n.isRead ? 600 : 800, color: theme.text, lineHeight: 1.4 }}>{n.title}</span>
                              <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 13, color: theme.textMuted, marginTop: 2, lineHeight: 1.5 }}>{n.message}</span>
                            </span>
                            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
                              <span style={{ fontSize: 12, fontWeight: n.isRead ? 500 : 700, color: n.isRead ? theme.textMuted : "#111318" }}>{timeAgo(n.createdAt)}</span>
                              <span aria-hidden style={{ width: 9, height: 9, borderRadius: 99, background: n.isRead ? "transparent" : "#111318" }} />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </motion.div>
          )}

          {/* Announcements */}
          {tab === "announcements" && (
            <motion.div key="announcements" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {announcements.length === 0 ? (
                <div className="premium-card" style={{ padding: "64px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                  <Megaphone size={56} weight="duotone" color={theme.textMuted} style={{ opacity: 0.3 }} />
                  <p style={{ fontSize: 16, fontWeight: 700, color: theme.text }}>No Announcements Yet</p>
                  <p style={{ fontSize: 13, color: theme.textMuted }}>Admin posts will appear here.</p>
                </div>
              ) : (
                announcements.map((a, i) => (
                  <motion.div
                    key={a.id}
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="premium-card"
                    style={{ padding: "24px", display: "flex", alignItems: "flex-start", gap: 20 }}
                  >
                    <div style={{ width: 52, height: 52, borderRadius: 16, background: "rgba(17,19,24,0.08)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Megaphone size={28} color="#111318" weight="duotone" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 16, fontWeight: 700, color: theme.text, lineHeight: 1.4 }}>{a.title}</p>
                          <p style={{ fontSize: 12, fontWeight: 700, color: theme.textMuted, marginTop: 4 }}>
                            Posted by {a.author?.name ?? "Admin"}
                          </p>
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: theme.textMuted, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                          <ClockCounterClockwise size={14} /> {timeAgo(a.createdAt)}
                        </span>
                      </div>
                      <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.7, color: theme.text }}>{a.content}</p>
                      <span style={{ display: "inline-block", marginTop: 12, fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#111318", background: "rgba(17,19,24,0.05)", padding: "4px 10px", borderRadius: 6 }}>
                        {a.target}
                      </span>
                    </div>
                  </motion.div>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </motion.div>
  );
}
