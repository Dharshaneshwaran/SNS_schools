"use client";

import { useState, useEffect, useRef } from "react";
import {
  UserCircle,
  PencilSimple,
  CheckCircle,
  Phone,
  EnvelopeSimple,
  Briefcase,
  IdentificationCard,
  Lock,
  SpinnerGap
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { useAuth } from "../../hooks/use-auth";
import { apiRequest } from "../../services/api-client";
import { uploadAvatar, saveProfilePhotoLocally, getProfilePhotoLocally } from "../../lib/supabase";

export function ProfilePage() {
  const { session, refreshSession } = useAuth();
  const userId = session?.user?.id ?? "unknown";
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const user = session?.user;
  const saved = {
    name: user?.name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? user?.teacherProfile?.phone ?? "",
  };
  const role = user?.role ?? "";
  const department = user?.department ?? "";
  const empId = user?.teacherProfile?.employeeId || user?.studentProfile?.studentId || "";

  /** Edits live in `draft` until saved, so the card always shows what the server has. */
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const isEditing = draft !== null;
  const profile = draft ?? saved;

  useEffect(() => {
    const cached = getProfilePhotoLocally(userId);
    if (cached) setPhotoUrl(cached);
  }, [userId]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setPhotoError(null);
    try {
      const url = await uploadAvatar(file, userId);
      saveProfilePhotoLocally(userId, url);
      setPhotoUrl(url);
    } catch (err: any) {
      const msg = err?.message ?? String(err);
      console.error("Avatar upload failed:", msg);
      setPhotoError(`Photo upload failed: ${msg}`);
    } finally {
      setIsUploading(false);
      // Let the same file be picked again after a failure.
      e.target.value = "";
    }
  };

  const startEditing = () => {
    setSaveError(null);
    setSaveNotice(null);
    setDraft({ ...saved });
  };

  const cancelEditing = () => {
    if (isSaving) return;
    setSaveError(null);
    setDraft(null);
  };

  const handleSave = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    const email = draft.email.trim();
    const phone = draft.phone.trim();

    if (!name) return setSaveError("Name cannot be empty.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setSaveError("Enter a valid email address.");
    if (phone && !/^[+()\d\s-]{7,20}$/.test(phone)) return setSaveError("Enter a valid phone number.");

    const changes: Record<string, string> = {};
    if (name !== saved.name) changes.name = name;
    if (email.toLowerCase() !== saved.email.toLowerCase()) changes.email = email;
    if (phone !== saved.phone) changes.phone = phone;

    if (Object.keys(changes).length === 0) {
      setDraft(null);
      setSaveNotice("No changes to save.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await apiRequest("/auth/profile", { method: "PATCH", body: JSON.stringify(changes) });
      // Pull the saved profile back into the session so every screen updates.
      await refreshSession();
      setDraft(null);
      setSaveNotice("Profile saved.");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setIsSaving(false);
    }
  };

  const inputCls =
    "h-[34px] w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-[var(--fg-ink)] outline-none transition-colors focus:border-[var(--fg-ink)] focus:bg-white disabled:opacity-60";
  const labelCls = "block text-xs font-medium text-slate-600";

  const editButton = isEditing ? (
    <div className="flex gap-2">
      <button
        onClick={cancelEditing}
        disabled={isSaving}
        className="flex h-9 items-center rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
      >
        Cancel
      </button>
      <button
        onClick={handleSave}
        disabled={isSaving}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
      >
        {isSaving ? <SpinnerGap size={14} className="animate-spin" /> : <CheckCircle size={14} weight="bold" />}
        {isSaving ? "Saving..." : "Save Changes"}
      </button>
    </div>
  ) : (
    <button
      onClick={startEditing}
      className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
    >
      <PencilSimple size={14} weight="bold" />
      Edit Profile
    </button>
  );

  return (
    <PageSection card
      eyebrow="Account Settings"
      title="My Profile"
      description="Manage your professional profile, contact information, and system preferences."
      actions={editButton}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">

        {/* Left: Profile Card */}
        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-5 text-center">
            <div className="relative mb-4 inline-block">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl bg-[#F6F7F9] text-slate-300">
                {photoUrl
                  ? <img src={photoUrl} alt="Profile" className="h-full w-full object-cover" />
                  : <UserCircle size={72} weight="duotone" />}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoChange}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                aria-label="Change photo" className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[var(--fg-ink)] text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {isUploading
                  ? <SpinnerGap size={14} className="animate-spin" />
                  : <PencilSimple size={14} weight="bold" />}
              </button>
            </div>
            {photoError ? (
              <p role="alert" className="mb-4 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-left text-xs font-medium text-rose-600">
                {photoError}
              </p>
            ) : null}
            <h3 className="mb-1 text-[17px] font-bold text-[var(--fg-ink)]">{profile.name}</h3>
            <span className="mb-5 inline-block rounded-full bg-[var(--fg-soft)] px-2.5 py-0.5 text-xs font-semibold capitalize text-[var(--fg-ink)]">
              {role}
            </span>

            <div className="space-y-2 text-left">
              <div className="flex items-center gap-3 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2.5">
                <IdentificationCard size={18} className="text-slate-500" />
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">Employee ID</div>
                  <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{empId || "—"}</div>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2.5">
                <Briefcase size={18} className="text-slate-500" />
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-600">Department</div>
                  <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{department || "—"}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Detailed Form */}
        <div className="lg:col-span-8">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-5">
            <div className="mb-4 border-b border-[var(--fg-line)] pb-2.5">
              <h4 className="text-[15px] font-bold text-[var(--fg-ink)]">Personal Information</h4>
            </div>

            <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label className={labelCls}>Full Name</label>
                <input aria-label="Full Name"
                  type="text"
                  disabled={!isEditing}
                  value={profile.name}
                  onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className={labelCls}>Email Address</label>
                <div className="relative">
                  <EnvelopeSimple size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="email" aria-label="Email"
                    disabled={!isEditing}
                    value={profile.email}
                    onChange={(e) => setDraft((d) => (d ? { ...d, email: e.target.value } : d))}
                    className={`${inputCls} pl-9`}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className={labelCls}>Phone Number</label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input aria-label="Phone"
                    type="text"
                    disabled={!isEditing}
                    value={profile.phone}
                    onChange={(e) => setDraft((d) => (d ? { ...d, phone: e.target.value } : d))}
                    className={`${inputCls} pl-9`}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className={labelCls}>Account Status</label>
                <div className="flex h-[34px] items-center gap-2 rounded-lg bg-[var(--fg-soft)] px-3 text-xs font-semibold capitalize text-[var(--fg-ink)]">
                  <Lock size={14} /> {user?.status ?? "active"}
                </div>
              </div>
            </div>

            {saveError ? (
              <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                {saveError}
              </p>
            ) : null}
            {saveNotice && !isEditing ? (
              <p role="status" className="rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 py-2 text-xs font-medium text-slate-600">
                {saveNotice}
              </p>
            ) : null}
            {isEditing ? (
              <p className="text-[11.5px] text-slate-600">
                Changing your email changes the address you sign in with.
              </p>
            ) : null}
          </div>
        </div>

      </div>
    </PageSection>
  );
}
