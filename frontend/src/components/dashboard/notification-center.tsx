"use client";

import { useState, useEffect, useRef } from "react";
import { Bell, Checks, ChatCircle, Info, WarningCircle, Trash } from "@phosphor-icons/react";
import { useAuth } from "../../hooks/use-auth";
import { notificationService, type AppNotification } from "../../services/notification-service";
import { useRouter } from "next/navigation";
import { requestForToken } from "../../lib/firebase";
import { apiRequest } from "../../services/api-client";

export function NotificationCenter() {
  const { session } = useAuth();
  const router = useRouter();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  // Browser alerts are opt-in. The browser is only asked when the person presses the button below.
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  useEffect(() => {
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
  }, []);
  const enableBrowserAlerts = async () => {
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result !== "granted") return;
    try {
      const token = await requestForToken();
      if (token) await apiRequest("/notifications/token", { method: "POST", body: JSON.stringify({ token, device: "web" }) });
    } catch (error) {
      console.error("Could not register this browser:", error);
    }
  };

  const fetchNotifications = async () => {
    if (!session?.accessToken) return;
    try {
      const data = await notificationService.getNotifications(session.accessToken);
      setNotifications(data);
    } catch (error) {
      console.error("Failed to fetch notifications:", error);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const tick = () => { if (document.visibilityState === "visible") fetchNotifications(); };
    const interval = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", tick); };
  }, [session?.accessToken]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id: string) => {
    if (!session?.accessToken) return;
    try {
      await notificationService.markAsRead(session.accessToken, id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    } catch (error) {
      console.error("Failed to mark notification as read:", error);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!session?.accessToken) return;
    try {
      await notificationService.markAllAsRead(session.accessToken);
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (error) {
      console.error("Failed to mark all as read:", error);
    }
  };

  const handleNotificationClick = (n: AppNotification) => {
    handleMarkAsRead(n.id);
    if (n.type === 'message') {
      router.push('/dashboard/chat');
    }
    setIsOpen(false);
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'message': return <ChatCircle size={20} weight="fill" className="text-emerald-500" />;
      case 'alert': return <WarningCircle size={20} weight="fill" className="text-rose-500" />;
      default: return <Info size={20} weight="fill" className="text-blue-500" />;
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={isOpen}
        className={`h-8 w-8 flex items-center justify-center rounded-lg border transition-colors relative ${
          isOpen ? 'bg-[var(--fg-soft)] border-slate-200 text-[var(--fg-ink)]' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
        }`}
      >
        <Bell size={15} />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-0.5 bg-[var(--fg-ink)] rounded-full flex items-center justify-center text-[9px] text-white font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-3 w-[360px] bg-white rounded-2xl border border-slate-100 z-[100] overflow-hidden flex flex-col max-h-[500px]">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Notifications</h3>
            {unreadCount > 0 && (
              <button 
                onClick={handleMarkAllAsRead}
                className="text-[10px] font-bold text-[#111318] uppercase tracking-tighter hover:underline flex items-center gap-1"
              >
                <Checks size={14} weight="bold" />
                Mark all read
              </button>
            )}
          </div>

          {permission === "default" ? (
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
              <p className="text-[12px] text-slate-600">Show alerts in this browser when the tab is closed.</p>
              <button type="button" onClick={enableBrowserAlerts} className="shrink-0 rounded-lg bg-[var(--fg-ink)] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-slate-800">Turn on</button>
            </div>
          ) : null}

          <div className="flex-1 overflow-y-auto hide-scrollbar">
            {notifications.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-slate-50 flex items-center justify-center">
                  <Bell size={24} weight="duotone" className="text-slate-300" />
                </div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">No notifications yet</p>
              </div>
            ) : (
              notifications.map((n) => (
                <div 
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`p-4 border-b border-slate-50 cursor-pointer transition-all hover:bg-slate-50 flex gap-4 relative ${!n.isRead ? 'bg-slate-100/20' : ''}`}
                >
                  {!n.isRead && <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#111318]" />}
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    n.type === 'message' ? 'bg-emerald-50' : n.type === 'alert' ? 'bg-rose-50' : 'bg-blue-50'
                  }`}>
                    {getIcon(n.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[13px] leading-tight mb-1 truncate ${!n.isRead ? 'font-bold text-slate-900' : 'font-bold text-slate-600'}`}>{n.title}</p>
                    <p className="text-[12px] text-slate-600 line-clamp-2 leading-snug">{n.message}</p>
                    <p className="text-[10px] text-slate-600 mt-2 font-bold uppercase tracking-tighter">
                      {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
             <button className="text-[10px] font-bold text-slate-500 uppercase tracking-wider hover:text-[#111318] transition-colors">
               View All Activity
             </button>
          </div>
        </div>
      )}
    </div>
  );
}
