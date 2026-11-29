"use client";

import { useEffect, useMemo, useState } from "react";
import { PencilSimple, Plus, Trash, UserCircle } from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { ResourceError, ResourceLoading } from "./resource-states";
import { apiRequest } from "../../services/api-client";
import { useAuth } from "../../hooks/use-auth";
import {
  SidePanel,
  PanelButton,
  PanelField,
  PanelSection,
  panelInputCls,
  panelTextareaCls,
} from "../ui/side-panel";
import { ConfirmDialog } from "../ui/confirm-dialog";

interface Activity {
  id: string;
  name: string;
  category: string;
  classesInvolved: string;
  coordinator: string;
  description: string;
}

const CATEGORIES = [
  { key: "sports", label: "Sports" },
  { key: "club", label: "Clubs" },
  { key: "cultural", label: "Cultural" },
  { key: "co-scholastic", label: "Co-scholastic" },
] as const;

const EMPTY = { name: "", category: "club", classesInvolved: "", coordinator: "", description: "" };

/**
 * Sports, clubs and co-scholastic activities (sheet sections 8 and 9).
 * Everyone can browse; admins and leaders add, edit and remove entries.
 */
export function ActivitiesPage() {
  const { session } = useAuth();
  const canEdit = ["admin", "leader", "principal", "coordinator"].includes(session?.user?.role ?? "");

  const [items, setItems] = useState<Activity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<string>("club");

  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      setItems(await apiRequest<Activity[]>("/activities"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activities.");
    } finally {
      if (!opts?.silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const a of items) out[a.category] = (out[a.category] ?? 0) + 1;
    return out;
  }, [items]);

  const visible = items.filter((a) => a.category === tab);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY, category: tab });
    setFormError(null);
    setPanelOpen(true);
  };

  const openEdit = (a: Activity) => {
    setEditing(a);
    setForm({
      name: a.name,
      category: a.category,
      classesInvolved: a.classesInvolved,
      coordinator: a.coordinator,
      description: a.description,
    });
    setFormError(null);
    setPanelOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setFormError("Give the activity a name.");
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await apiRequest(editing ? `/activities/${editing.id}` : "/activities", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(form),
      });
      setPanelOpen(false);
      setTab(form.category);
      await load({ silent: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the activity.");
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/activities/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await load({ silent: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not remove the activity.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <PageSection
      card
      eyebrow="Co-curricular"
      title="Clubs & Activities"
      description="Sports, clubs and co-scholastic activities offered at SNS Academy."
      actions={
        canEdit ? (
          <button
            onClick={openCreate}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
          >
            <Plus size={14} weight="bold" /> Add Activity
          </button>
        ) : undefined
      }
      tabs={CATEGORIES.map((c) => (
        <button
          key={c.key}
          onClick={() => setTab(c.key)}
          className={`flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] transition-colors ${
            tab === c.key
              ? "border border-orange-200 bg-[var(--fg-orange-soft)] font-semibold text-[var(--fg-orange-deep)]"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {c.label}
          <span className="text-[11px] opacity-70">{counts[c.key] ?? 0}</span>
        </button>
      ))}
    >
      {isLoading ? <ResourceLoading label="activities" /> : null}
      {error ? <ResourceError label="activities" message={error} /> : null}

      {!isLoading && !error && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((a) => (
            <div key={a.id} className="flex flex-col gap-2 rounded-xl border border-[var(--fg-line)] bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-[15px] font-bold leading-snug text-[var(--fg-ink)]">{a.name}</h4>
                {canEdit && (
                  <div className="flex shrink-0">
                    <button
                      onClick={() => openEdit(a)}
                      aria-label={`Edit ${a.name}`}
                      className="p-1.5 text-slate-500 transition-colors hover:text-[var(--fg-ink)]"
                    >
                      <PencilSimple size={15} />
                    </button>
                    <button
                      onClick={() => { setDeleteError(null); setDeleteTarget(a); }}
                      aria-label={`Remove ${a.name}`}
                      className="p-1.5 text-slate-500 transition-colors hover:text-rose-500"
                    >
                      <Trash size={15} />
                    </button>
                  </div>
                )}
              </div>
              {a.description ? <p className="line-clamp-3 text-[12.5px] leading-snug text-slate-500">{a.description}</p> : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--fg-line)] pt-2.5 text-[11.5px] text-slate-500">
                <span className="font-medium text-slate-600">
                  {a.classesInvolved ? `Classes: ${a.classesInvolved}` : "Classes not set"}
                </span>
                {a.coordinator ? (
                  <span className="flex items-center gap-1">
                    <UserCircle size={14} weight="duotone" className="text-slate-400" />
                    {a.coordinator}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
          {visible.length === 0 && (
            <p className="col-span-full rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] py-10 text-center text-[13px] text-slate-500">
              Nothing listed here yet.{canEdit ? ' Use "Add Activity" to add one.' : ""}
            </p>
          )}
        </div>
      )}

      <SidePanel
        open={panelOpen}
        onClose={() => !isSaving && setPanelOpen(false)}
        busy={isSaving}
        size="md"
        title={editing ? "Edit Activity" : "Add Activity"}
        subtitle="Sports, clubs and other activities students can join"
        error={formError}
        footer={
          <>
            <PanelButton onClick={() => setPanelOpen(false)} disabled={isSaving}>
              Cancel
            </PanelButton>
            <PanelButton variant="primary" onClick={save} loading={isSaving} loadingLabel="Saving...">
              {editing ? "Save changes" : "Add Activity"}
            </PanelButton>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <PanelSection title="Activity" required>
            <PanelField label="Name" required>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Robotics"
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Category" required>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={panelInputCls}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </PanelField>
            <PanelField label="Description">
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={3}
                className={panelTextareaCls}
              />
            </PanelField>
          </PanelSection>
          <PanelSection title="Who takes part">
            <PanelField label="Classes involved" hint="(e.g. Grade 6 - 12)">
              <input
                type="text"
                value={form.classesInvolved}
                onChange={(e) => setForm({ ...form, classesInvolved: e.target.value })}
                className={panelInputCls}
              />
            </PanelField>
            <PanelField label="Coordinator / in-charge">
              <input
                type="text"
                value={form.coordinator}
                onChange={(e) => setForm({ ...form, coordinator: e.target.value })}
                className={panelInputCls}
              />
            </PanelField>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove this activity?"
        confirmLabel="Remove"
        loadingLabel="Removing..."
        loading={isDeleting}
        destructive
        error={deleteError}
        onConfirm={remove}
        onClose={() => setDeleteTarget(null)}
      >
        <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget?.name}</span> will be removed from the list.
      </ConfirmDialog>
    </PageSection>
  );
}
