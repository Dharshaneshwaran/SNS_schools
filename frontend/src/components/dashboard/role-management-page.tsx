"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MagnifyingGlass, SpinnerGap, CheckCircle, XCircle, ShieldCheck,
  Users, Folders, Plus, PencilSimple, Trash, CaretDown,
  UserList, ChalkboardTeacher, UserPlus, CurrencyCircleDollar,
  Calendar, Megaphone, FileText, GraduationCap,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";

type Role = "parent" | "teacher" | "coordinator" | "leader" | "principal" | "admin" | "superadmin";

interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  status: string;
  roleGroupId?: string | null;
  /** Access ticked in the Staff wizard. */
  permissions?: string[];
}

interface RoleGroup {
  id: string;
  name: string;
  permissions: Record<string, boolean>;
  users: { id: string; name: string; email: string; role: string }[];
}

const ROLES: { value: Role; label: string; color: string; bg: string }[] = [
  { value: "parent",      label: "Parent",    color: "#4f5b6e", bg: "#F1F5F9" },
  { value: "teacher",     label: "Teacher",   color: "#3B82F6", bg: "#EFF6FF" },
  { value: "coordinator", label: "Dept Head", color: "#0F766E", bg: "#F0FDFA" },
  { value: "leader",      label: "Leader",    color: "#8B5CF6", bg: "#F5F3FF" },
  { value: "principal",   label: "Principal", color: "#8B5CF6", bg: "#F5F3FF" },
  { value: "admin",       label: "Admin",     color: "#111318", bg: "#F1F3F6" },
];
// "superadmin" is never offered here, but it is shown with its own name instead of being mistaken for a parent.
const labelOf = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r.charAt(0).toUpperCase() + r.slice(1);

const PAGES: { key: string; label: string; sub: string; icon: React.ReactNode }[] = [
  { key: "users",      label: "Users",      sub: "Directory Search",  icon: <UserList size={28} weight="duotone" /> },
  { key: "staff",      label: "Staff",      sub: "Colleague Info",    icon: <ChalkboardTeacher size={28} weight="duotone" /> },
  { key: "admission",  label: "Admission",  sub: "Process Logs",      icon: <UserPlus size={28} weight="duotone" /> },
  { key: "finance",    label: "Finance",    sub: "Fee Status",        icon: <CurrencyCircleDollar size={28} weight="duotone" /> },
  { key: "timetable",  label: "Timetable",  sub: "Master Schedules",  icon: <Calendar size={28} weight="duotone" /> },
  { key: "broadcast",  label: "Broadcast",  sub: "Push Alerts",       icon: <Megaphone size={28} weight="duotone" /> },
  { key: "reports",    label: "Reports",    sub: "Academic Data",     icon: <FileText size={28} weight="duotone" /> },
  { key: "exams",      label: "Exams",      sub: "Marks & Control",   icon: <GraduationCap size={28} weight="duotone" /> },
];

const roleStyle = (r: Role) => ROLES.find((x) => x.value === r) ?? { value: r, label: labelOf(r), color: "#111318", bg: "#F1F3F6" };

const emptyPermissions = (): Record<string, boolean> =>
  Object.fromEntries(PAGES.map((p) => [p.key, false]));

export function RoleManagementPage() {
  const { session } = useAuth();
  const [tab, setTab] = useState<"users" | "groups">("users");

  /* ── Users state ── */
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [filterRole, setFilterRole] = useState<Role | "all">("all");
  const [assigningGroupId, setAssigningGroupId] = useState<string | null>(null);

  /* ── Groups state ── */
  const [groups, setGroups] = useState<RoleGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroup, setEditingGroup] = useState<RoleGroup | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupPerms, setGroupPerms] = useState<Record<string, boolean>>(emptyPermissions());
  const [savingGroup, setSavingGroup] = useState(false);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);

  /* ── Toast ── */
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  /* ── Load users ── */
  const loadUsers = async () => {
    if (!session?.accessToken) return;
    setLoading(true);
    try {
      const data = await apiRequest<User[]>("/users", {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setUsers(data);
    } catch { showToast("Failed to load users.", false); }
    finally { setLoading(false); }
  };

  /* ── Load groups ── */
  const loadGroups = async () => {
    if (!session?.accessToken) return;
    setGroupsLoading(true);
    try {
      const data = await apiRequest<RoleGroup[]>("/role-groups", {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setGroups(data);
    } catch { showToast("Failed to load groups.", false); }
    finally { setGroupsLoading(false); }
  };

  useEffect(() => {
    loadUsers();
    loadGroups();
  }, [session?.accessToken]);

  // Changing a role changes what a person can see and do, so it is confirmed first.
  const [pendingRole, setPendingRole] = useState<{ id: string; name: string; current: string; next: Role; label: string } | null>(null);

  /* ── Role change ── */
  const handleRoleChange = async (userId: string, newRole: Role) => {
    if (!session?.accessToken) return;
    setUpdatingId(userId);
    try {
      await apiRequest(`/users/${userId}/role`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({ role: newRole }),
      });
      setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, role: newRole } : u));
      showToast("Role updated successfully.", true);
    } catch { showToast("Failed to update role.", false); }
    finally { setUpdatingId(null); }
  };

  /* ── Group assignment ── */
  const handleAssignGroup = async (userId: string, roleGroupId: string | null) => {
    if (!session?.accessToken) return;
    setAssigningGroupId(userId);
    try {
      await apiRequest(`/role-groups/${userId}/assign`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({ roleGroupId }),
      });
      setUsers((prev) =>
        prev.map((u) => u.id === userId ? { ...u, roleGroupId } : u)
      );
      showToast("Group assigned.", true);
    } catch { showToast("Failed to assign group.", false); }
    finally { setAssigningGroupId(null); }
  };

  /* ── Save group (create/edit) ── */
  const handleSaveGroup = async () => {
    if (!session?.accessToken || !groupName.trim()) return;
    setSavingGroup(true);
    try {
      if (editingGroup) {
        const updated = await apiRequest<RoleGroup>(`/role-groups/${editingGroup.id}`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${session.accessToken}` },
          body: JSON.stringify({ name: groupName.trim(), permissions: groupPerms }),
        });
        setGroups((prev) => prev.map((g) => g.id === editingGroup.id ? { ...g, ...updated } : g));
        showToast("Group updated.", true);
      } else {
        const created = await apiRequest<RoleGroup>("/role-groups", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.accessToken}` },
          body: JSON.stringify({ name: groupName.trim(), permissions: groupPerms }),
        });
        setGroups((prev) => [...prev, created]);
        showToast("Group created.", true);
      }
      resetGroupForm();
    } catch { showToast("Failed to save group.", false); }
    finally { setSavingGroup(false); }
  };

  /* ── Delete group ── */
  const handleDeleteGroup = async (id: string) => {
    if (!session?.accessToken) return;
    setDeletingGroupId(id);
    try {
      await apiRequest(`/role-groups/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      setGroups((prev) => prev.filter((g) => g.id !== id));
      setUsers((prev) => prev.map((u) => u.roleGroupId === id ? { ...u, roleGroupId: null } : u));
      showToast("Group deleted.", true);
    } catch { showToast("Failed to delete group.", false); }
    finally { setDeletingGroupId(null); }
  };

  const openEditGroup = (g: RoleGroup) => {
    setEditingGroup(g);
    setGroupName(g.name);
    setGroupPerms({ ...emptyPermissions(), ...g.permissions });
    setShowGroupForm(true);
  };

  const resetGroupForm = () => {
    setShowGroupForm(false);
    setEditingGroup(null);
    setGroupName("");
    setGroupPerms(emptyPermissions());
  };

  /* ── Filtering ── */
  const filtered = users.filter((u) => {
    const matchSearch = u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = filterRole === "all" || u.role === filterRole;
    return matchSearch && matchRole;
  });

  const roleCounts = ROLES.map((r) => ({ ...r, count: users.filter((u) => u.role === r.value).length }));

  const rolePillCls = (r: Role) =>
    r === "admin"
      ? "bg-[var(--fg-ink)] text-white"
      : r === "parent"
        ? "border border-dashed border-slate-300 text-slate-600"
        : "bg-[var(--fg-soft)] text-[var(--fg-ink)]";

  const selectCls =
    "h-8 appearance-none rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] pl-3 pr-8 text-xs text-slate-700 outline-none transition-colors cursor-pointer focus:border-[var(--fg-ink)]";

  const thCls = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600";

  const tabButtons = (
    <>
      {([
        { key: "users",  label: "Users",        icon: <Users  size={14} weight="duotone" /> },
        { key: "groups", label: "Role Groups",   icon: <Folders size={14} weight="duotone" /> },
      ] as const).map((t) => (
        <button
          key={t.key}
          onClick={() => setTab(t.key)}
          className={`flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] transition-colors ${
            tab === t.key
              ? "border border-slate-200 bg-[var(--fg-soft)] font-semibold text-[var(--fg-ink)]"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {t.icon} {t.label}
        </button>
      ))}
    </>
  );

  const createGroupButton =
    tab === "groups" && !showGroupForm ? (
      <button
        onClick={() => { resetGroupForm(); setShowGroupForm(true); }}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
      >
        <Plus size={14} weight="bold" /> Create Group
      </button>
    ) : undefined;

  return (
    <PageSection card
      eyebrow="System Security"
      title="Role Assignment"
      description="Assign roles and manage permission groups. Changes take effect on next login."
      actions={createGroupButton}
      tabs={tabButtons}
    >
      {/* Toast */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
          className={`fixed top-5 right-5 z-[9999] flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] font-semibold shadow-lg ${
            toast.ok
              ? "bg-[var(--fg-ink)] text-white"
              : "border border-[var(--fg-line)] bg-white text-[var(--fg-ink)]"
          }`}
        >
          {toast.ok
            ? <CheckCircle size={18} weight="fill" className="text-[var(--fg-ink)]" />
            : <XCircle size={18} weight="fill" className="text-rose-500" />}
          {toast.msg}
        </motion.div>
      )}

      <AnimatePresence mode="wait">

        {/* ══════════════ USERS TAB ══════════════ */}
        {tab === "users" && (
          <motion.div key="users" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-4">

            {/* Role summary strip */}
            <div className="overflow-hidden rounded-xl border border-[var(--fg-line)]">
              <div className="grid grid-cols-2 divide-x divide-[var(--fg-line)] lg:grid-cols-6">
                {roleCounts.map((r) => (
                  <button
                    key={r.value}
                    onClick={() => setFilterRole(filterRole === r.value ? "all" : r.value)}
                    className={`px-4 py-3 text-left transition-colors ${
                      filterRole === r.value ? "bg-[var(--fg-soft)]" : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">
                        <span className={`h-1.5 w-1.5 rounded-full ${r.value === "admin" ? "bg-[var(--fg-ink)]" : "bg-slate-400"}`} />
                        {r.label}
                      </p>
                      {filterRole === r.value && (
                        <span className="rounded-full border border-dashed border-slate-200 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--fg-ink)]">
                          Filtered
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[26px] font-bold leading-none text-[var(--fg-ink)]">{r.count}</p>
                  </button>
                ))}
              </div>
              <div className="flex h-[3px] w-full bg-slate-200">
                {roleCounts.map((r, idx) => (
                  <div
                    key={r.value}
                    className={idx % 2 === 0 ? "bg-[var(--fg-ink)]" : "bg-slate-400"}
                    style={{ width: `${users.length ? Math.round((r.count / users.length) * 100) : 0}%` }}
                  />
                ))}
              </div>
            </div>

            {/* Search */}
            <label className="flex h-8 max-w-sm items-center gap-2 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-2.5 focus-within:border-[var(--fg-ink)]">
              <MagnifyingGlass size={13} className="text-slate-500" />
              <input
                type="text"
                placeholder="Search by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-slate-500"
              />
            </label>

            {loading ? (
              <div className="flex justify-center py-16"><SpinnerGap size={32} className="animate-spin text-[var(--fg-ink)]" /></div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-12 text-center">
                <ShieldCheck size={36} weight="duotone" className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No users found.</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--fg-line)]">
                        <th className={thCls}>User</th>
                        <th className={`${thCls} hidden md:table-cell`}>Department</th>
                        <th className={thCls}>Current Role</th>
                        <th className={thCls}>Role Group <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span></th>
                        <th className={thCls}>Change Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((user, i) => {
                        const style = roleStyle(user.role);
                        const isUpdating = updatingId === user.id;
                        const isAssigning = assigningGroupId === user.id;
                        return (
                          <motion.tr
                            key={user.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: i * 0.02 }}
                            className="border-b border-[var(--fg-line)] transition-colors last:border-b-0 hover:bg-slate-50/50"
                          >
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fg-soft)] text-[13px] font-bold text-[var(--fg-ink)]">
                                  {user.name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{user.name}</p>
                                  <p className="text-[11.5px] text-slate-600">{user.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="hidden px-4 py-2.5 md:table-cell">
                              <span className="text-[13px] text-slate-600">{user.department}</span>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${rolePillCls(user.role)}`}>
                                {style.label}
                              </span>
                            </td>
                            {/* Group assignment dropdown */}
                            <td className="px-4 py-2.5">
                              {isAssigning ? (
                                <SpinnerGap size={16} className="animate-spin text-[var(--fg-ink)]" />
                              ) : (
                                <div className="relative inline-block">
                                  <select
                                    value={user.roleGroupId ?? ""} aria-label={`Role group for ${user.name}`}
                                    onChange={(e) => handleAssignGroup(user.id, e.target.value || null)}
                                    className={selectCls}
                                  >
                                    <option value="">{user.permissions && user.permissions.length ? `From staff record (${user.permissions.length} access)` : "None (default for the role)"}</option>
                                    {groups.map((g) => (
                                      <option key={g.id} value={g.id}>{g.name}</option>
                                    ))}
                                  </select>
                                  <CaretDown size={11} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                                </div>
                              )}
                            </td>
                            {/* Role change buttons */}
                            <td className="px-4 py-2.5">
                              {isUpdating ? (
                                <SpinnerGap size={16} className="animate-spin text-[var(--fg-ink)]" />
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {ROLES.filter((r) => r.value !== user.role && user.role !== "superadmin").map((r) => (
                                    <button
                                      key={r.value}
                                      onClick={() => setPendingRole({ id: user.id, name: user.name, current: user.role, next: r.value, label: r.label })}
                                      className="h-7 rounded-full border border-dashed border-slate-300 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-[var(--fg-ink)] hover:text-white"
                                    >
                                      {r.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* ══════════════ GROUPS TAB ══════════════ */}
        {tab === "groups" && (
          <motion.div key="groups" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-4">

            {/* Header row */}
            <div className="border-b border-[var(--fg-line)] pb-2.5">
              <h3 className="text-[15px] font-bold text-[var(--fg-ink)]">Permission Groups</h3>
              <p className="text-[11.5px] text-slate-600">Create groups and control which pages each group can access.</p>
            </div>

            {/* Create / Edit form */}
            <AnimatePresence>
              {showGroupForm && (
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="rounded-2xl border border-[var(--fg-line)] bg-white p-4"
                >
                  <p className="mb-3 text-[15px] font-bold text-[var(--fg-ink)]">
                    {editingGroup ? "Edit Group" : "New Role Group"}
                  </p>

                  {/* Group name */}
                  <div className="mb-4">
                    <label className="mb-1 block text-xs font-medium text-slate-600">Group Name</label>
                    <input aria-label="Group Name"
                      type="text"
                      placeholder="e.g. Senior Faculty"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      className="h-[34px] w-full max-w-sm rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors placeholder:text-slate-500 focus:border-[var(--fg-ink)] focus:bg-white"
                    />
                  </div>

                  {/* Permission grid */}
                  <div className="mb-4">
                    <label className="mb-2 block text-xs font-medium text-slate-600">Page Access</label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PAGES.map((page) => {
                        const on = !!groupPerms[page.key];
                        return (
                          <button
                            key={page.key}
                            type="button"
                            onClick={() => setGroupPerms((prev) => ({ ...prev, [page.key]: !prev[page.key] }))}
                            className={`rounded-xl border p-3 text-left transition-colors ${
                              on
                                ? "border-slate-200 bg-[var(--fg-soft)]"
                                : "border-dashed border-slate-300 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className={`mb-2 transition-colors ${on ? "text-[var(--fg-ink)]" : "text-slate-300"}`}>
                              {page.icon}
                            </div>
                            <p className={`text-[13px] font-semibold transition-colors ${on ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>
                              {page.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {page.sub}
                            </p>
                            {/* Toggle pill */}
                            <div className="mt-2 flex items-center gap-2">
                              <div className={`relative h-4 w-8 rounded-full transition-all duration-300 ${on ? "bg-[var(--fg-ink)]" : "bg-slate-200"}`}>
                                <div className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all duration-300 ${on ? "left-4.5" : "left-0.5"}`} />
                              </div>
                              <span className={`text-[11px] font-semibold ${on ? "text-[var(--fg-ink)]" : "text-slate-500"}`}>
                                {on ? "On" : "Off"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="flex justify-end gap-2 border-t border-[var(--fg-line)] pt-3">
                    <button
                      onClick={resetGroupForm}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveGroup}
                      disabled={savingGroup || !groupName.trim()}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                    >
                      {savingGroup ? <SpinnerGap size={14} className="animate-spin" /> : <CheckCircle size={14} weight="bold" />}
                      {editingGroup ? "Update Group" : "Save Group"}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Groups list */}
            {groupsLoading ? (
              <div className="flex justify-center py-16"><SpinnerGap size={32} className="animate-spin text-[var(--fg-ink)]" /></div>
            ) : groups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-12 text-center">
                <Folders size={36} weight="duotone" className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No groups yet. Create one above.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {groups.map((group, i) => (
                  <motion.div
                    key={group.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="rounded-2xl border border-[var(--fg-line)] bg-white p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[15px] font-bold text-[var(--fg-ink)]">{group.name}</p>
                        <p className="mt-0.5 text-[11.5px] text-slate-600">
                          {group.users?.length ?? 0} member{(group.users?.length ?? 0) !== 1 ? "s" : ""}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => openEditGroup(group)}
                          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          <PencilSimple size={13} weight="bold" /> Edit
                        </button>
                        <button
                          onClick={() => handleDeleteGroup(group.id)}
                          disabled={deletingGroupId === group.id}
                          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:text-rose-500 disabled:opacity-50"
                        >
                          {deletingGroupId === group.id
                            ? <SpinnerGap size={13} className="animate-spin" />
                            : <Trash size={13} weight="bold" />}
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* Permission chips */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PAGES.map((page) => {
                        const on = !!group.permissions?.[page.key];
                        return (
                          <div
                            key={page.key}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${
                              on ? "border-slate-200 bg-[var(--fg-soft)]" : "border-dashed border-slate-300 bg-white"
                            }`}
                          >
                            <span className={on ? "text-[var(--fg-ink)]" : "text-slate-300"}>
                              {/* inline small icon */}
                              {page.key === "users"     && <UserList size={16} weight="duotone" />}
                              {page.key === "staff"     && <ChalkboardTeacher size={16} weight="duotone" />}
                              {page.key === "admission" && <UserPlus size={16} weight="duotone" />}
                              {page.key === "finance"   && <CurrencyCircleDollar size={16} weight="duotone" />}
                              {page.key === "timetable" && <Calendar size={16} weight="duotone" />}
                              {page.key === "broadcast" && <Megaphone size={16} weight="duotone" />}
                              {page.key === "reports"   && <FileText size={16} weight="duotone" />}
                              {page.key === "exams"     && <GraduationCap size={16} weight="duotone" />}
                            </span>
                            <div>
                              <p className={`text-xs font-semibold ${on ? "text-[var(--fg-ink)]" : "text-slate-600"}`}>{page.label}</p>
                              <p className="text-[10.5px] text-slate-600">{page.sub}</p>
                            </div>
                            {/* Mini toggle indicator */}
                            <div className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${on ? "bg-[var(--fg-ink)]" : "bg-slate-200"}`} />
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <ConfirmDialog
        open={pendingRole !== null}
        title={`Change role to ${pendingRole?.label ?? ""}?`}
        confirmLabel="Change role"
        destructive={pendingRole?.next === "admin"}
        onClose={() => setPendingRole(null)}
        onConfirm={() => {
          if (pendingRole) void handleRoleChange(pendingRole.id, pendingRole.next);
          setPendingRole(null);
        }}
      >
        {pendingRole?.name} will be a {pendingRole?.label} from their next sign-in. {pendingRole?.next === "admin" ? "Admins can change every setting in the school." : ""}
      </ConfirmDialog>
    </PageSection>
  );
}
