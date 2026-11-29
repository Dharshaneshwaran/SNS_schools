"use client";

import { useState, useEffect } from "react";
import { 
  UserCircle, 
  PencilSimple, 
  Trash, 
  DownloadSimple,
  UploadSimple,
  MagnifyingGlass,
  CheckCircle,
  XCircle,
  ToggleLeft,
  ToggleRight,
  BookOpen,
  UsersThree,
  MapPin,
  Bus,
  Eye,
  Plus,
  UserGear,
  CaretDown
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { getAllUsers, deleteUser, updateUserStatus, updateUserName, assignRoleGroup } from "../../services/users-service";
import { apiRequest } from "../../services/api-client";
import {
  SidePanel,
  PanelButton,
  PanelField,
  PanelGrid,
  PanelSection,
  panelInputCls,
} from "../ui/side-panel";
import { ConfirmDialog } from "../ui/confirm-dialog";
import {
  exportStudentsExcel,
  downloadStudentTemplate,
  importStudentsExcel,
  type ImportResult,
} from "../../services/excel-service";

const VIEW_TABS = [
  { id: "overview", label: "Overview" },
  { id: "education", label: "Education" },
  { id: "parents", label: "Parents" },
  { id: "additional", label: "Additional" },
];

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="mb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">{label}</p>
      <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{value || "N/A"}</p>
    </div>
  );
}

export function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [isLoading, setIsLoading] = useState(true);
  const [roleGroups, setRoleGroups] = useState<any[]>([]);
  const [modal, setModal] = useState<{ type: 'delete' | 'edit' | 'view' | 'assign-bus' | 'inactivate' | 'import' | null, user: any | null }>({ type: null, user: null });
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", roleGroupId: "" });
  const [viewTab, setViewTab] = useState("overview");

  // Excel import (section 20)
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const resetImport = () => {
    setImportFile(null);
    setImportResult(null);
    setImportError(null);
    setIsImporting(false);
  };

  // Fetch Role Groups from API
  useEffect(() => {
    const fetchRoleGroups = async () => {
      try {
        const data = await apiRequest<any[]>("/role-groups");
        setRoleGroups(data);
      } catch (err) {
        console.error("Failed to fetch role groups:", err);
        setRoleGroups([]);
      }
    };
    fetchRoleGroups();
  }, []);

  const fetchUsers = async () => {
    try {
      const data = await getAllUsers() as any[];
      const mapped = data.map(u => ({
        id: u.studentProfile?.studentId || u.teacherProfile?.employeeId || u.id.slice(0, 8),
        dbId: u.id,
        name: u.name,
        role: u.role === 'parent' ? 'Student' : u.role.charAt(0).toUpperCase() + u.role.slice(1),
        status: u.status === 'active' ? 'Active' : 'Inactive',
        email: u.email,
        phone: u.studentProfile?.fatherContact || u.studentProfile?.motherContact || "No Contact",
        rawUser: u,
        roleGroupId: u.roleGroupId,
        features: ["Transport", "Attendance", "Results", "Reports"].filter(() => Math.random() > 0.3)
      }));
      setUsers(mapped);
    } catch (err) {
      console.error("Failed to fetch users", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchUsers();
    // Runs once on mount; fetchUsers is stable enough for a refresh trigger.
  }, []);

  const [notice, setNotice] = useState<string | null>(null);

  const handleDownload = async () => {
    try {
      const name = await exportStudentsExcel();
      setNotice(`Exported ${name}`);
    } catch (err) {
      setNotice(`Export failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  /** Step 1 of the import: validate the workbook without writing anything. */
  const previewImport = async () => {
    if (!importFile) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const result = await importStudentsExcel(importFile, true);
      setImportResult(result);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not read that file.");
    } finally {
      setIsImporting(false);
    }
  };

  /** Step 2: commit the rows the preview said were ready. */
  const commitImport = async () => {
    if (!importFile) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const result = await importStudentsExcel(importFile, false);
      setImportResult(result);
      await fetchUsers();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setIsImporting(false);
    }
  };

  const confirmDelete = async () => {
    if (!modal.user) return;
    setIsActionLoading(true);
    setPanelError(null);
    try {
      const success = await deleteUser(modal.user.dbId);
      if (success) {
        setUsers(users.filter(u => u.dbId !== modal.user.dbId));
        closeModal();
      } else {
        setPanelError("The server could not delete this user.");
      }
    } catch (err) {
      console.error(err);
      setPanelError(err instanceof Error ? err.message : "Error deleting user.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const confirmInactivate = async () => {
    if (!modal.user) return;
    setIsActionLoading(true);
    setPanelError(null);
    try {
      const response = await updateUserStatus(modal.user.dbId, 'inactive');
      if (response) {
        setUsers(users.map(u => u.dbId === modal.user.dbId ? { ...u, status: 'Inactive' } : u));
        closeModal();
        setFilter("Alumni"); // Automatically switch to Alumni tab to show the change
      } else {
        setPanelError("The server could not inactivate this user.");
      }
    } catch (err) {
      console.error(err);
      setPanelError(err instanceof Error ? err.message : "Failed to inactivate user");
    } finally {
      setIsActionLoading(false);
    }
  };

  /** Saves the display name and role group to the server, then updates the row. */
  const saveEdit = async () => {
    const user = modal.user;
    if (!user) return;
    const name = editForm.name.trim();
    if (!name) {
      setPanelError("Display name cannot be empty.");
      return;
    }

    setIsActionLoading(true);
    setPanelError(null);
    try {
      const nextGroupId = editForm.roleGroupId || null;
      const nameChanged = name !== user.name;
      const groupChanged = user.role !== 'Student' && nextGroupId !== (user.roleGroupId || null);

      if (nameChanged) await updateUserName(user.dbId, name);
      if (groupChanged) await assignRoleGroup(user.dbId, nextGroupId);

      setUsers(prev => prev.map(u =>
        u.dbId === user.dbId
          ? { ...u, name, ...(groupChanged ? { roleGroupId: nextGroupId } : {}) }
          : u,
      ));
      closeModal();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Could not save the changes.");
    } finally {
      setIsActionLoading(false);
    }
  };

  /** Inline role-group dropdown in the table: persist, and roll back on failure. */
  const changeRoleGroup = async (user: any, groupId: string) => {
    const previous = user.roleGroupId ?? null;
    setUsers(prev => prev.map(u => u.dbId === user.dbId ? { ...u, roleGroupId: groupId || null } : u));
    try {
      await assignRoleGroup(user.dbId, groupId || null);
    } catch (err) {
      setUsers(prev => prev.map(u => u.dbId === user.dbId ? { ...u, roleGroupId: previous } : u));
      setNotice(`Could not change the role group: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleDelete = (user: any) => {
    setPanelError(null);
    setModal({ type: 'delete', user });
  };

  const handleEdit = (user: any) => {
    setPanelError(null);
    setEditForm({ name: user.name, roleGroupId: user.roleGroupId || "" });
    setModal({ type: 'edit', user });
  };

  const handleView = (user: any) => {
    setViewTab('overview');
    setModal({ type: 'view', user });
  };

  const toggleFeature = (userId: string, feature: string) => {
    setUsers(users.map(u => {
      if (u.id === userId) {
        const hasFeature = u.features.includes(feature);
        return {
          ...u,
          features: hasFeature 
            ? u.features.filter((f: string) => f !== feature) 
            : [...u.features, feature]
        };
      }
      return u;
    }));
  };

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.name.toLowerCase().includes(search.toLowerCase()) || u.id.toLowerCase().includes(search.toLowerCase());
    let matchesFilter = false;
    
    if (filter === "All") {
      matchesFilter = true;
    } else if (filter === "Alumni") {
      matchesFilter = u.status === "Inactive";
    } else {
      matchesFilter = u.role === filter && u.status === "Active";
    }
    
    return matchesSearch && matchesFilter;
  });

  const thCls = "px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500";
  const closeModal = () => {
    // Keep `user` so the panel's content stays put while it slides out.
    setModal(m => ({ ...m, type: null }));
  };

  const headerActions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button
        onClick={() => window.location.href = '/dashboard/admission'}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
      >
        <Plus size={14} weight="bold" />
        Enroll Student
      </button>
      <button
        onClick={() => window.location.href = '/dashboard/staff'}
        className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        <Plus size={14} weight="bold" />
        Add Staff
      </button>
      <button
        onClick={() => { resetImport(); setModal({ type: 'import', user: null }); }}
        className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        <UploadSimple size={14} weight="bold" />
        Import Excel
      </button>
      <button
        onClick={handleDownload}
        title="Export the student register as .xlsx"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
      >
        <DownloadSimple size={16} />
      </button>
    </div>
  );

  const filterTabs = (
    <>
      {["All", "Student", "Teacher", "Alumni"].map((f) => (
        <button
          key={f}
          onClick={() => setFilter(f)}
          className={`h-8 rounded-full px-4 text-[12.5px] transition-colors ${
            filter === f
              ? "border border-orange-200 bg-[var(--fg-orange-soft)] font-semibold text-[var(--fg-orange-deep)]"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {f === "Student" ? "Students" : f === "Teacher" ? "Teachers" : f}
        </button>
      ))}
    </>
  );

  return (
    <PageSection card
      eyebrow="Identity Management"
      title="Users"
      description="Manage student and staff accounts, edit profiles, and toggle feature permissions for individual users."
      actions={headerActions}
      tabs={filterTabs}
    >
      {notice && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2 text-[12.5px] font-medium text-slate-700"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-400 transition-colors hover:text-slate-900"
            aria-label="Dismiss"
          >
            <XCircle size={16} />
          </button>
        </div>
      )}
      {/* ── Student record (view) ─────────────────────────────── */}
      <SidePanel
        open={modal.type === 'view'}
        onClose={closeModal}
        size="xl"
        icon={<UserCircle size={20} weight="duotone" />}
        title={modal.user?.name ?? "Student"}
        subtitle={[
          modal.user?.rawUser?.studentProfile?.admissionNo || modal.user?.rawUser?.studentProfile?.studentId,
          modal.user?.rawUser?.studentProfile?.class
            ? `Class ${modal.user.rawUser.studentProfile.class}-${modal.user.rawUser.studentProfile.section ?? ""}`
            : null,
        ].filter(Boolean).join("  ·  ") || "Admission record"}
        tabs={VIEW_TABS}
        activeTab={viewTab}
        onTabChange={setViewTab}
        footer={
          <>
            <PanelButton
              onClick={() => { if (modal.user) handleEdit(modal.user); }}
              disabled={!modal.user}
            >
              Edit access
            </PanelButton>
            <PanelButton variant="primary" onClick={closeModal}>
              Close
            </PanelButton>
          </>
        }
      >
        {(() => {
          const sp = modal.user?.rawUser?.studentProfile ?? {};
          if (viewTab === 'education') {
            return (
              <PanelSection title="Previous education" icon={<BookOpen size={15} weight="fill" />}>
                <PanelGrid>
                  <Detail label="Present school" value={sp.presentSchool} />
                  <Detail label="Previous grade" value={sp.previousGrade} />
                  <Detail label="Board of education" value={sp.boardOfEducation} />
                  <Detail label="Mother tongue" value={sp.motherTongue} />
                </PanelGrid>
              </PanelSection>
            );
          }
          if (viewTab === 'parents') {
            return (
              <>
                <PanelSection title="Father" icon={<UsersThree size={15} weight="fill" />}>
                  <PanelGrid>
                    <Detail label="Name" value={sp.fatherName} />
                    <Detail label="Occupation" value={sp.fatherOccupation} />
                    <Detail label="Phone" value={sp.fatherContact} />
                    <Detail label="Email" value={sp.fatherEmail} />
                  </PanelGrid>
                </PanelSection>
                <PanelSection title="Mother" icon={<UsersThree size={15} weight="fill" />}>
                  <PanelGrid>
                    <Detail label="Name" value={sp.motherName} />
                    <Detail label="Occupation" value={sp.motherOccupation} />
                    <Detail label="Phone" value={sp.motherContact} />
                    <Detail label="Email" value={sp.motherEmail} />
                  </PanelGrid>
                </PanelSection>
              </>
            );
          }
          if (viewTab === 'additional') {
            return (
              <PanelSection title="Additional info" icon={<MapPin size={15} weight="fill" />}>
                <PanelGrid>
                  <Detail label="Nationality" value={sp.nationality} />
                  <Detail label="Religion" value={sp.religion} />
                  <Detail label="Community" value={sp.community} />
                  <Detail label="Blood group" value={sp.bloodGroup} />
                </PanelGrid>
              </PanelSection>
            );
          }
          return (
            <PanelSection title="Student" icon={<UserCircle size={15} weight="fill" />}>
              <PanelGrid>
                <Detail label="Admission no." value={sp.admissionNo || sp.studentId} />
                <Detail label="Class &amp; section" value={sp.class ? `${sp.class} - ${sp.section ?? ""}` : undefined} />
                <Detail label="Date of birth" value={sp.dob} />
                <Detail label="Gender" value={sp.gender} />
                <Detail label="Email" value={modal.user?.email} />
                <Detail label="Status" value={modal.user?.status} />
              </PanelGrid>
            </PanelSection>
          );
        })()}
      </SidePanel>

      {/* ── Manage access (edit) ──────────────────────────────── */}
      <SidePanel
        open={modal.type === 'edit'}
        onClose={closeModal}
        busy={isActionLoading}
        size="md"
        icon={<UserGear size={18} weight="duotone" />}
        title="Manage Access"
        subtitle={modal.user ? `${modal.user.name} · ${modal.user.role}` : undefined}
        error={panelError}
        footer={
          <>
            <PanelButton onClick={closeModal} disabled={isActionLoading}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={saveEdit} loading={isActionLoading} loadingLabel="Saving...">
              Save changes
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveEdit();
          }}
        >
          <PanelSection title="Profile" required>
            <PanelField label="Display Name" required>
              <input
                type="text"
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className={panelInputCls}
              />
            </PanelField>
          </PanelSection>

          {modal.user && modal.user.role !== 'Student' && (
            <PanelSection title="Access" info="Role groups control which features this person can use.">
              <PanelField label="Role Group">
                <select
                  value={editForm.roleGroupId}
                  onChange={(e) => setEditForm({ ...editForm, roleGroupId: e.target.value })}
                  className={panelInputCls}
                >
                  <option value="">No role group</option>
                  {roleGroups.map(r => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </PanelField>
            </PanelSection>
          )}
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      {/* ── Assign transport ──────────────────────────────────── */}
      <SidePanel
        open={modal.type === 'assign-bus'}
        onClose={closeModal}
        size="md"
        icon={<Bus size={18} weight="duotone" />}
        title="Assign Transport"
        subtitle={modal.user?.name}
        footer={
          <>
            {modal.user?.busAssigned && (
              <PanelButton
                variant="danger"
                className="mr-auto"
                onClick={() => {
                  setUsers(users.map(u => u.dbId === modal.user.dbId ? { ...u, busAssigned: null } : u));
                  closeModal();
                }}
              >
                Remove
              </PanelButton>
            )}
            <PanelButton onClick={closeModal}>Cancel</PanelButton>
          </>
        }
      >
        <PanelSection title="Choose a route" required>
          <div className="space-y-2">
            {[
              { id: "Bus 1", route: "Downtown Express (Route A)" },
              { id: "Bus 2", route: "Northern Suburbs (Route B)" },
              { id: "Bus 3", route: "Eastern Campus Link (Route C)" },
              { id: "Bus 4", route: "West End Local (Route D)" },
            ].map(bus => {
              const isActive = modal.user?.busAssigned === bus.id;
              return (
                <button
                  key={bus.id}
                  type="button"
                  onClick={() => {
                    setUsers(users.map(u => u.dbId === modal.user?.dbId ? { ...u, busAssigned: bus.id } : u));
                    closeModal();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${isActive ? "border-orange-200 bg-[var(--fg-orange-soft)]" : "border-dashed border-slate-300 bg-white hover:bg-slate-50"}`}
                >
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isActive ? "bg-[var(--fg-ink)] text-white" : "bg-slate-100 text-slate-400"}`}>
                    <Bus size={16} weight={isActive ? "fill" : "duotone"} />
                  </div>
                  <div>
                    <p className={`text-[13px] font-semibold ${isActive ? "text-[var(--fg-orange-deep)]" : "text-[var(--fg-ink)]"}`}>{bus.id}</p>
                    <p className="text-[11.5px] text-slate-500">{bus.route}</p>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11.5px] text-slate-400">
            Bus assignments are shown on this screen only. The server has no transport records yet.
          </p>
        </PanelSection>
      </SidePanel>

      {/* ── Import students ───────────────────────────────────── */}
      <SidePanel
        open={modal.type === 'import'}
        onClose={closeModal}
        busy={isImporting}
        size="lg"
        icon={<UploadSimple size={18} weight="duotone" />}
        title="Import students from Excel"
        subtitle="Validate the file first, then import"
        error={importError}
        footer={
          <>
            <PanelButton onClick={closeModal} disabled={isImporting}>
              {importResult && !importResult.dryRun ? "Done" : "Cancel"}
            </PanelButton>

            {/* Only offer the next step while there is one: validate,
                then import. Once committed, only "Done" remains. */}
            {(!importResult || importResult.dryRun) && (
              <PanelButton
                variant="primary"
                onClick={() => (importResult?.dryRun ? commitImport() : previewImport())}
                disabled={!importFile}
                loading={isImporting}
                loadingLabel="Working..."
              >
                {importResult?.dryRun ? `Import ${importResult.ready.length} students` : "Validate file"}
              </PanelButton>
            )}
          </>
        }
      >
        <PanelSection title="Spreadsheet" required>
          <p className="text-[13px] leading-relaxed text-slate-500">
            Upload a spreadsheet with one pupil per row. Headers are matched
            case-insensitively, so you can keep your own column names. At minimum
            the sheet needs <span className="font-semibold text-slate-700">Name</span> and{" "}
            <span className="font-semibold text-slate-700">Email</span>.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadStudentTemplate()
                .then((name) => setNotice(`Downloaded ${name}`))
                .catch((err) => setImportError(err.message))}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <DownloadSimple size={14} weight="bold" />
              Download template
            </button>

            <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-600 transition-colors hover:border-[var(--fg-orange)] hover:text-[var(--fg-orange-deep)]">
              <UploadSimple size={14} weight="bold" />
              {importFile ? importFile.name : "Choose .xlsx file"}
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] ?? null);
                  setImportResult(null);
                  setImportError(null);
                }}
              />
            </label>
          </div>
        </PanelSection>

        {importResult && (
          <PanelSection title={importResult.dryRun ? "Validation result" : "Import result"}>
            <div className="space-y-3 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] p-4">
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-[var(--fg-orange-soft)] px-2.5 py-0.5 text-[var(--fg-orange-deep)]">
                  {importResult.dryRun
                    ? `${importResult.ready.length} ready to import`
                    : `${importResult.created.length} created`}
                </span>
                <span className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-slate-600">
                  {importResult.skipped.length} skipped
                </span>
                <span className={importResult.errors.length ? "rounded-full bg-[var(--fg-ink)] px-2.5 py-0.5 text-white" : "rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-slate-400"}>
                  {importResult.errors.length} errors
                </span>
              </div>

              {importResult.unmatchedFields.length > 0 && (
                <p className="text-[11.5px] text-slate-500">
                  Ignored (no matching column): {importResult.unmatchedFields.join(", ")}
                </p>
              )}

              {importResult.skipped.length > 0 && (
                <ul className="space-y-1 text-[11.5px] text-slate-500">
                  {importResult.skipped.slice(0, 5).map((s) => (
                    <li key={s.row}>• {s.reason}</li>
                  ))}
                </ul>
              )}

              {importResult.errors.length > 0 && (
                <ul className="space-y-1 text-[11.5px] text-rose-600">
                  {importResult.errors.slice(0, 5).map((e) => (
                    <li key={e.row}>• Row {e.row}: {e.message}</li>
                  ))}
                </ul>
              )}

              {!importResult.dryRun && importResult.created.length > 0 && (
                <div className="rounded-lg border border-[var(--fg-line)] bg-white p-3">
                  <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                    Login credentials. Save these now.
                  </p>
                  <ul className="space-y-1 font-mono text-[11.5px]">
                    {importResult.created.map((c) => (
                      <li key={c.email}>
                        {c.email} → <span className="font-bold text-[var(--fg-orange-deep)]">{c.password}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </PanelSection>
        )}
      </SidePanel>

      {/* ── Confirmations ─────────────────────────────────────── */}
      <ConfirmDialog
        open={modal.type === 'delete'}
        title="Confirm Deletion"
        confirmLabel="Delete User"
        loadingLabel="Deleting..."
        loading={isActionLoading}
        destructive
        error={panelError}
        onConfirm={confirmDelete}
        onClose={closeModal}
      >
        Are you sure you want to delete <span className="font-semibold text-[var(--fg-ink)]">{modal.user?.name}</span>? This will permanently remove all their associated records.
      </ConfirmDialog>

      <ConfirmDialog
        open={modal.type === 'inactivate'}
        title="Inactivate User"
        confirmLabel="Inactivate"
        loadingLabel="Processing..."
        loading={isActionLoading}
        error={panelError}
        onConfirm={confirmInactivate}
        onClose={closeModal}
      >
        Are you sure you want to inactivate <span className="font-semibold text-[var(--fg-ink)]">{modal.user?.name}</span>? They will be moved to the <span className="font-semibold">Alumni</span> list.
      </ConfirmDialog>

      <div className="flex flex-col gap-4">
        <label className="flex h-8 max-w-sm items-center gap-2 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-2.5 focus-within:border-[var(--fg-orange)]">
          <MagnifyingGlass size={13} className="text-slate-400" />
          <input
            type="text"
            placeholder="Search by name or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-slate-400"
          />
        </label>

        {notice && (
          <div className="flex items-center justify-between gap-4 rounded-lg bg-[var(--fg-orange-soft)] px-4 py-2 text-xs font-semibold text-[var(--fg-orange-deep)]">
            <span>{notice}</span>
            <button
              onClick={() => setNotice(null)}
              className="font-bold hover:opacity-70"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--fg-line)]">
                  <th className={thCls}>User Info</th>
                  <th className={thCls}>Role</th>
                  <th className={thCls}>Access & Permissions</th>
                  <th className={thCls}>Status</th>
                  <th className={`${thCls} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-16 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--fg-orange)] border-t-transparent" />
                        <p className="text-[13px] text-slate-500">Loading directory...</p>
                      </div>
                    </td>
                  </tr>
                ) : filteredUsers.map((user) => (
                  <tr
                    key={user.dbId}
                    className="group cursor-pointer border-b border-[var(--fg-line)] transition-colors last:border-b-0 hover:bg-slate-50/50"
                    onDoubleClick={() => {
                      if (user.role === 'Student') {
                        handleView(user);
                      }
                    }}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]">
                          <UserCircle size={20} weight="duotone" />
                        </div>
                        <div>
                          <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{user.name}</div>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="text-[11.5px] text-slate-500">{user.id}</div>
                            {user.phone && user.phone !== "No Contact" ? (
                              <>
                                <span className="text-[11px] text-slate-300">•</span>
                                <div className="text-[11.5px] text-slate-500">{user.phone}</div>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        user.role === 'Student'
                          ? 'border border-dashed border-slate-300 text-slate-600'
                          : 'bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]'
                      }`}>
                        {user.role === 'Student' ? user.role : (user.roleGroup || user.role)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {user.role === 'Student' ? (
                          ["Transport", "Chat"].map(feature => {
                            const isActive = user.features?.includes(feature) || false;
                            return (
                              <button
                                key={feature}
                                onClick={(e) => { e.stopPropagation(); toggleFeature(user.id, feature); }}
                                className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                                  isActive
                                    ? "bg-[var(--fg-ink)] text-white"
                                    : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                {feature}
                                {isActive ? <ToggleRight size={16} weight="fill" /> : <ToggleLeft size={16} />}
                              </button>
                            );
                          })
                        ) : (
                          <select
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 cursor-pointer rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-2.5 text-xs text-slate-700 outline-none transition-colors focus:border-[var(--fg-orange)]"
                            value={user.roleGroupId || ""}
                            onChange={(e) => {
                               e.stopPropagation();
                               void changeRoleGroup(user, e.target.value);
                            }}
                          >
                            <option value="" disabled>-- Assign Role Group --</option>
                            {roleGroups.map(r => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                          </select>
                        )}
                        {user.role === 'Student' && user.features?.includes("Transport") && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setModal({ type: 'assign-bus', user }); }}
                            className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                              user.busAssigned
                                ? "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]"
                                : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Bus size={14} weight="duotone" />
                            {user.busAssigned ? `Route: ${user.busAssigned}` : "Assign Bus"}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="group/status relative">
                        <div
                          className={`flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 transition-colors ${
                            user.status === 'Active'
                              ? 'cursor-pointer bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] hover:bg-orange-100'
                              : 'bg-[var(--fg-ink)] text-white'
                          }`}
                          onClick={(e) => {
                            if (user.status === 'Active') {
                              e.stopPropagation();
                              setModal({ type: 'inactivate', user });
                            }
                          }}
                        >
                          {user.status === 'Active' ? <CheckCircle size={13} weight="fill" /> : <XCircle size={13} weight="fill" />}
                          <span className="text-xs font-semibold">{user.status}</span>
                          {user.status === 'Active' && <CaretDown size={11} weight="bold" className="opacity-50" />}
                        </div>

                        {/* Hover Tooltip/Label */}
                        {user.status === 'Active' && (
                          <div className="absolute left-0 top-full z-20 mt-1.5 hidden whitespace-nowrap rounded-md bg-[var(--fg-ink)] px-2 py-1 text-[11px] font-medium text-white group-hover/status:block">
                            Click to Inactivate
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {user.role === 'Student' && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleView(user); }}
                            title="View student record"
                            className="p-1.5 text-slate-400 transition-colors hover:text-[var(--fg-ink)]"
                          >
                            <Eye size={16} />
                          </button>
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleEdit(user); }}
                          className="p-1.5 text-slate-400 transition-colors hover:text-[var(--fg-orange)]"
                        >
                          <PencilSimple size={16} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(user); }}
                          className="p-1.5 text-slate-400 transition-colors hover:text-rose-500"
                        >
                          <Trash size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PageSection>
  );
}
