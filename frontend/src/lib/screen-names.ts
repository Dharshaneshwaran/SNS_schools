/**
 * One name per screen. The sidebar, the breadcrumb and the page heading all read
 * from here so a screen is never called two different things.
 */
export const SCREEN_NAMES: Record<string, string> = {
  dashboard: "Dashboard",
  notifications: "Notifications",
  attendance: "Attendance",
  timetable: "Timetable",
  "exam-timetable": "Exam Timetable",
  homework: "Homework",
  calendar: "Calendar",
  "notice-post": "New Post",
  "events-gallery": "Event Gallery",
  activities: "Clubs & Activities",
  users: "Users",
  academics: "Academic Structure",
  staff: "Staff",
  roles: "Role Assignment",
  admission: "Admission",
  "profile-requests": "Profile Requests",
  leaves: "Leave Applications",
  birthdays: "Birthdays",
  substitutions: "Substitutions",
  substitution: "Substitutions",
  alumni: "Alumni",
  results: "Results",
  transport: "Transport",
  reports: "Reports",
  chat: "Chat",
  settings: "Settings",
  profile: "My Profile",
};

export function screenName(pathname: string): string {
  const last = pathname.split("/").filter(Boolean).pop() ?? "dashboard";
  return SCREEN_NAMES[last] ?? last.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** One date format everywhere: 5 Nov 2026. Accepts ISO strings, Dates and "2026-11-05". */
export function formatDate(value: string | number | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(d);
}
