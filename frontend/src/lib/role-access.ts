import type { UserRole } from "../types/auth";

export const webAllowedRoles: UserRole[] = [
  "admin",
  "leader",
  "teacher",
  "parent",
  "principal",
  "coordinator",
];

export function canAccessWebDashboard(role: UserRole) {
  return webAllowedRoles.includes(role);
}

export function getDashboardRoute(role: UserRole): string {
  if (role === "parent") return "/parent-dashboard";
  // Teachers share the main console (the same UI admins use) — the old
  // mock teacher portal was removed.
  return "/dashboard";
}

/** Management screens (users, staff, academic structure, approvals). */
export function canManage(role: UserRole) {
  return (
    role === "admin" ||
    role === "leader" ||
    role === "principal" ||
    role === "coordinator"
  );
}

/** Routes only management roles may open (teachers are redirected home). */
const MANAGEMENT_ROUTES = [
  "/dashboard/users",
  "/dashboard/academics",
  "/dashboard/staff",
  "/dashboard/roles",
  "/dashboard/admission",
  "/dashboard/profile-requests",
  "/dashboard/leaves",
  "/dashboard/birthdays",
  "/dashboard/substitutions",
  "/dashboard/alumni",
  "/dashboard/transport",
  "/dashboard/reports",
  "/dashboard/settings",
  "/dashboard/notice-post",
];

export function isManagementRoute(pathname: string) {
  return MANAGEMENT_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}
