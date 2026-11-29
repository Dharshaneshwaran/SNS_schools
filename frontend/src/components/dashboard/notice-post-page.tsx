"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PaperPlaneTilt,
  Image as ImageIcon,
  X,
  Megaphone,
  Bell,
  Globe,
  SpinnerGap,
} from "@phosphor-icons/react";
import { PageSection } from "./page-section";
import { toast } from "sonner";
import { createAnnouncement } from "../../services/announcements-service";
import { uploadFile } from "../../lib/supabase";

const fieldCls =
  "w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] px-3 text-[13px] text-slate-700 outline-none focus:border-[var(--fg-orange)] placeholder:text-slate-400";

export function NoticePostPage() {
  const router = useRouter();
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [target, setTarget] = useState<"all" | "parents" | "staff">("all");

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isPosting, setIsPosting] = useState(false);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Only image files are allowed");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image must be smaller than 10 MB");
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handlePost = async () => {
    if (!title.trim() || !content.trim()) {
      toast.error("Please provide both title and content");
      return;
    }

    let imageUrl: string | undefined;

    if (imageFile) {
      setIsUploading(true);
      try {
        imageUrl = await uploadFile(imageFile, "announcements");
      } catch (err) {
        toast.error("Image upload failed. Please try again.");
        setIsUploading(false);
        return;
      }
      setIsUploading(false);
    }

    setIsPosting(true);
    try {
      await createAnnouncement({
        title: title.trim(),
        content: content.trim(),
        target,
        ...(imageUrl ? { imageUrl } : {}),
      });
      toast.success("Notice posted successfully!");
      router.push("/dashboard/events-gallery");
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : "Failed to post announcement";
      toast.error(errorMsg);
    } finally {
      setIsPosting(false);
    }
  };

  const busy = isUploading || isPosting;

  return (
    <PageSection card
      eyebrow="School Bulletin"
      title="New Post"
      description="Publish official announcements, event updates, and news stories with rich media to the school community."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">

        {/* Post Editor */}
        <div className="lg:col-span-8">
          <div className="space-y-4 rounded-2xl border border-[var(--fg-line)] bg-white p-5">

            {/* Title */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Announcement Headline
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Annual Cultural Festival 2026"
                className={`${fieldCls} h-[34px]`}
              />
            </div>

            {/* Content */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Content Detail
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write your announcement details here..."
                className={`${fieldCls} h-64 resize-none py-2.5 leading-relaxed`}
              />
            </div>

            {/* Media */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Media Attachments
              </label>

              {/* Hidden file input */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageSelect}
              />

              {imagePreview ? (
                /* Preview with remove button */
                <div className="relative w-full overflow-hidden rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9]">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="max-h-72 w-full object-cover"
                  />
                  {isUploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <SpinnerGap size={28} className="animate-spin text-white" />
                      <span className="ml-3 text-[13px] font-semibold text-white">Uploading…</span>
                    </div>
                  )}
                  <button
                    onClick={removeImage}
                    disabled={busy}
                    className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fg-ink)]/70 text-white transition-colors hover:bg-[var(--fg-ink)] disabled:opacity-50"
                  >
                    <X size={14} weight="bold" />
                  </button>
                </div>
              ) : (
                /* Upload button */
                <button
                  onClick={() => imageInputRef.current?.click()}
                  className="flex h-28 w-40 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-[#F6F7F9] text-slate-500 transition-colors hover:border-[var(--fg-orange)] hover:text-[var(--fg-orange-deep)]"
                >
                  <ImageIcon size={24} weight="duotone" />
                  <span className="text-xs font-medium">Add Image</span>
                </button>
              )}
            </div>

          </div>
        </div>

        {/* Publishing Controls */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[var(--fg-line)] bg-white p-5">
            <h4 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-[var(--fg-ink)]">
              <Globe size={16} weight="fill" className="text-[var(--fg-orange)]" />
              Publish Settings
            </h4>

            <div className="space-y-2">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">Target Audience</p>
              {[
                { id: "all",     label: "Global",  desc: "Everyone",      icon: <Globe     size={16} /> },
                { id: "parents", label: "Parents", desc: "Parent Portal", icon: <Bell      size={16} /> },
                { id: "staff",   label: "Faculty", desc: "Staff Only",    icon: <Megaphone size={16} /> },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTarget(t.id as "all" | "parents" | "staff")}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                    target === t.id
                      ? "border-orange-200 bg-[var(--fg-orange-soft)]"
                      : "border-dashed border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                    target === t.id ? "bg-[var(--fg-ink)] text-white" : "bg-[#F6F7F9] text-slate-500"
                  }`}>
                    {t.icon}
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[var(--fg-ink)]">{t.label}</p>
                    <p className="text-[11px] text-slate-500">{t.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-4 border-t border-[var(--fg-line)] pt-4">
              <button
                onClick={handlePost}
                disabled={busy}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--fg-ink)] text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <SpinnerGap size={16} className="animate-spin" />
                    {isUploading ? "Uploading…" : "Publishing…"}
                  </>
                ) : (
                  <>
                    <PaperPlaneTilt size={16} weight="fill" />
                    Publish Post
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--fg-line)] bg-[#F6F7F9] p-4">
            <h5 className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">Post Guidelines</h5>
            <ul className="space-y-2">
              <li className="flex items-start gap-2 text-[12.5px] text-slate-600">
                <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--fg-orange)]" />
                <span>Postings are immediate and cannot be undone once published.</span>
              </li>
              <li className="flex items-start gap-2 text-[12.5px] text-slate-600">
                <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--fg-orange)]" />
                <span>Images are uploaded to secure cloud storage (max 10 MB).</span>
              </li>
            </ul>
          </div>
        </div>

      </div>
    </PageSection>
  );
}
