"use client";

import { useEffect } from "react";
import { AuthProvider, useAuth } from "../../hooks/use-auth";
import { requestForToken } from "../../lib/firebase";
import { apiRequest } from "../../services/api-client";
import { Toaster } from "sonner";

function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();

  // Browser alerts are opt-in. Nothing here asks for permission: the bell in the top bar has a button for that.
  // If the person already allowed alerts on this browser, keep this device registered so the server can reach it.
  useEffect(() => {
    if (!session) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    (async () => {
      try {
        const token = await requestForToken();
        if (token) {
          await apiRequest("/notifications/token", { method: "POST", body: JSON.stringify({ token, device: "web" }) });
        }
      } catch (err) {
        console.error("FCM Setup Error:", err);
      }
    })();
  }, [session]);

  return <>{children}</>;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <NotificationProvider>
        {children}
        <Toaster position="top-right" richColors />
      </NotificationProvider>
    </AuthProvider>
  );
}
