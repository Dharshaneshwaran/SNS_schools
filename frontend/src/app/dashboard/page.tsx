"use client";

import { useAuth } from "../../hooks/use-auth";
import { AdminDashboard } from "../../components/dashboard/admin-dashboard";
import { ModernDashboard } from "../../components/dashboard/modern-dashboard";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function DashboardPage() {
  const { session } = useAuth();
  const router = useRouter();
  const [theme, setTheme] = useState("classic");

  useEffect(() => {
    const t = localStorage.getItem("sns_theme");
    if (t) setTheme(t);
  }, []);

  useEffect(() => {
    // Teachers now use the main console (admin UI); only parents have their own portal.
    if (session?.user.role === "parent") {
      router.replace("/parent-dashboard");
    }
  }, [session, router]);

  const isParent = session?.user.role === "parent";

  if (isParent) {
    return <div className="flex items-center justify-center min-h-screen">Redirecting...</div>;
  }

  if (session) {
    if (theme === "modern") return <ModernDashboard />;
    return <AdminDashboard />;
  }

  return <div className="flex items-center justify-center min-h-screen">Redirecting...</div>;
}
