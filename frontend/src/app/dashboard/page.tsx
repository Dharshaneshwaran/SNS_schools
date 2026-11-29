"use client";

import { useAuth } from "../../hooks/use-auth";
import { AdminDashboard } from "../../components/dashboard/admin-dashboard";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function DashboardPage() {
  const { session } = useAuth();
  const router = useRouter();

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
    return <AdminDashboard />;
  }

  return <div className="flex items-center justify-center min-h-screen">Redirecting...</div>;
}
