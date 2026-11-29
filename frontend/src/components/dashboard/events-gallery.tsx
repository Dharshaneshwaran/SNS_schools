"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ShareNetwork, Globe, Bell, Megaphone, Plus, ArrowClockwise, ImageSquare, Trash, UploadSimple, SpinnerGap } from "@phosphor-icons/react";
import { getAnnouncements, type Announcement } from "../../services/announcements-service";
import {
  listGallery,
  createGalleryImage,
  deleteGalleryImage,
  uploadGalleryFile,
  type SchoolImage,
} from "../../services/gallery-service";
import { useAuth } from "../../hooks/use-auth";
import { PageSection } from "./page-section";
import { ConfirmDialog } from "../ui/confirm-dialog";

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const TARGET_LABELS: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  all:     { label: "Everyone",    color: "bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]",  icon: <Globe     size={10} /> },
  parents: { label: "Parents",     color: "border border-dashed border-slate-300 text-slate-600",        icon: <Bell      size={10} /> },
  staff:   { label: "Staff Only",  color: "bg-[var(--fg-ink)] text-white",    icon: <Megaphone size={10} /> },
};

const FILTERS = ["All", "Parents"];

export function EventsGallery() {
  const router = useRouter();
  const { session } = useAuth();
  const isAdmin =
    session?.user.role === "admin" ||
    session?.user.role === "leader" ||
    session?.user.role === "principal" ||
    session?.user.role === "coordinator";

  const [posts, setPosts] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");
  const [error, setError] = useState<string | null>(null);

  const fetchPosts = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAnnouncements(0, 50);
      setPosts(data);
    } catch {
      setError("Failed to load announcements.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPosts(); }, []);

  // ─── Photos tab ──────────────────────────────────────────────────
  const [tab, setTab] = useState<"notices" | "photos">("notices");
  const [images, setImages] = useState<SchoolImage[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imagesError, setImagesError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolImage | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchImages = async () => {
    setImagesLoading(true);
    setImagesError(null);
    try {
      setImages(await listGallery());
    } catch {
      setImagesError("Failed to load photos.");
    } finally {
      setImagesLoading(false);
    }
  };

  useEffect(() => {
    if (tab === "photos" && images.length === 0 && !imagesLoading && !imagesError) {
      void fetchImages();
    }
    // Only on entering the tab, so returning to it does not re-download.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploading(true);
    setPhotoError(null);
    try {
      const path = await uploadGalleryFile(file);
      await createGalleryImage(path, file.name.replace(/\.[^.]+$/, ""));
      await fetchImages();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteImage = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteGalleryImage(deleteTarget.id);
      setImages((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not remove the photo.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filtered = filter === "All"
    ? posts
    : posts.filter((p) => {
        const lbl = TARGET_LABELS[p.target]?.label ?? "";
        return lbl === filter;
      });

  const actions = (
    <div className="flex items-center gap-2">
      <button
        onClick={() => (tab === "notices" ? fetchPosts() : fetchImages())}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
        title="Refresh"
      >
        <ArrowClockwise size={14} />
      </button>
      {isAdmin && tab === "notices" && (
        <button
          onClick={() => router.push("/dashboard/notice-post")}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800"
        >
          <Plus size={13} weight="bold" />
          New Post
        </button>
      )}
      {isAdmin && tab === "photos" && (
        <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--fg-ink)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800">
          {isUploading ? <SpinnerGap size={13} className="animate-spin" /> : <UploadSimple size={13} weight="bold" />}
          {isUploading ? "Uploading..." : "Upload Photo"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={isUploading}
            onChange={(e) => {
              void handleUpload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );

  const tabs = (
    <>
      {([
        { key: "notices", label: "Notices", icon: <Megaphone size={13} weight="bold" />, count: posts.length },
        { key: "photos", label: "Photos", icon: <ImageSquare size={13} weight="bold" />, count: images.length },
      ] as const).map((t) => (
        <button
          key={t.key}
          onClick={() => setTab(t.key)}
          className={`flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] transition-colors ${
            tab === t.key
              ? "border border-orange-200 bg-[var(--fg-orange-soft)] font-semibold text-[var(--fg-orange-deep)]"
              : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {t.icon}
          {t.label}
          <span className="text-[11px] opacity-70">{t.count}</span>
        </button>
      ))}
    </>
  );

  return (
    <PageSection
      card
      eyebrow="School Bulletin"
      title="Event Gallery"
      description={
        tab === "notices"
          ? `${posts.length} announcement${posts.length === 1 ? "" : "s"}`
          : `${images.length} photo${images.length === 1 ? "" : "s"}`
      }
      actions={actions}
      tabs={tabs}
    >
      {/* Filters */}
      {tab === "notices" && (
      <div className="hide-scrollbar mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`h-7 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors ${
              filter === f
                ? "bg-[var(--fg-ink)] text-white"
                : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      )}

      {tab === "notices" && (
      <>
      {/* States */}
      {loading && (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-[var(--fg-line)] p-4 animate-pulse">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-slate-100" />
                <div className="space-y-1.5">
                  <div className="w-28 h-3 rounded bg-slate-100" />
                  <div className="w-16 h-2.5 rounded bg-slate-100" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="w-3/4 h-4 rounded bg-slate-100" />
                <div className="w-full h-3 rounded bg-slate-100" />
                <div className="w-5/6 h-3 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="text-center py-16">
          <p className="text-slate-500 text-[13px] mb-3">{error}</p>
          <button onClick={fetchPosts} className="text-[var(--fg-orange-deep)] text-[13px] font-semibold hover:underline">
            Retry
          </button>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="text-center py-12 rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB]">
          <div className="w-12 h-12 rounded-xl bg-white border border-[var(--fg-line)] flex items-center justify-center mx-auto mb-3">
            <Megaphone size={22} className="text-slate-400" />
          </div>
          <p className="text-slate-600 font-semibold text-[13px]">No announcements yet</p>
          {isAdmin && (
            <button
              onClick={() => router.push("/dashboard/notice-post")}
              className="mt-3 text-[var(--fg-orange-deep)] text-[13px] font-semibold hover:underline"
            >
              Create the first post →
            </button>
          )}
        </div>
      )}

      {/* Feed */}
      {!loading && !error && (
        <div className="flex flex-col gap-3">
          {filtered.map((post, idx) => {
            if (!post) return null;
            const targetKey = post.target || 'all';
            const tgt = TARGET_LABELS[targetKey] || TARGET_LABELS.all;
            const initials = (post.author?.name || "??").slice(0, 2).toUpperCase();

            return (
              <motion.div
                key={post.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                className="bg-white rounded-2xl border border-[var(--fg-line)] overflow-hidden"
              >
                {/* Card header */}
                <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)] border border-orange-200 flex items-center justify-center text-xs font-semibold shrink-0">
                      {initials}
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--fg-ink)] leading-none">{post.author.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${tgt.color}`}>
                          {tgt.icon}
                          {tgt.label}
                        </span>
                        <span className="text-[11px] text-slate-400">{timeAgo(post.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  <button className="text-slate-400 hover:text-slate-700 transition-colors shrink-0 mt-0.5">
                    <ShareNetwork size={16} />
                  </button>
                </div>

                {/* Image */}
                {post.imageUrl && (
                  <div className="w-full border-y border-[var(--fg-line)] overflow-hidden" style={{ aspectRatio: "16/9", position: "relative" }}>
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: "center",
                        display: "block",
                      }}
                    />
                  </div>
                )}

                {/* Content */}
                <div className="px-4 pb-4 pt-3">
                  <h3 className="text-[15px] font-bold text-[var(--fg-ink)] mb-1.5 leading-snug">{post.title}</h3>
                  <p className="text-[13px] text-slate-500 leading-relaxed whitespace-pre-wrap">{post.content}</p>
                </div>

                {/* Footer */}
                <div className="px-4 py-2.5 flex items-center justify-between border-t border-[var(--fg-line)]">
                  <span className="text-[11.5px] font-semibold text-slate-500 capitalize">
                    {post.author.role}
                  </span>
                  <span className="text-[11.5px] text-slate-400">
                    {new Date(post.createdAt).toLocaleString("en-IN", {
                      day: "numeric", month: "short", year: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
      </>
      )}

      {/* ═══════════════ PHOTOS TAB ═══════════════ */}
      {tab === "photos" && (
        <div>
          {photoError && (
            <p className="mb-4 text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 px-3 py-2 rounded-lg">
              {photoError}
            </p>
          )}

          {imagesLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="aspect-[4/3] rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : imagesError ? (
            <div className="text-center py-16">
              <p className="text-slate-500 text-[13px] mb-3">{imagesError}</p>
              <button onClick={fetchImages} className="text-[var(--fg-orange-deep)] text-[13px] font-semibold hover:underline">
                Retry
              </button>
            </div>
          ) : images.length === 0 ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB]">
              <div className="w-12 h-12 rounded-xl bg-white border border-[var(--fg-line)] flex items-center justify-center mx-auto mb-3">
                <ImageSquare size={22} className="text-slate-400" />
              </div>
              <p className="text-slate-600 font-semibold text-[13px]">No photos yet</p>
              {isAdmin ? (
                <p className="text-slate-400 text-xs mt-2">
                  Use <span className="font-semibold text-[var(--fg-orange-deep)]">Upload Photo</span> above to start the album.
                </p>
              ) : (
                <p className="text-slate-400 text-xs mt-2">Photos will appear here once leadership adds them.</p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {images.map((image, idx) => (
                <motion.figure
                  key={image.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.04, 0.4) }}
                  className="group relative overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white"
                >
                  <div className="aspect-[4/3] bg-slate-50">
                    <img
                      src={image.url}
                      alt={image.caption || "School photo"}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  </div>
                  <figcaption className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="text-[12px] font-medium text-slate-600 truncate">
                      {image.caption || "Untitled"}
                    </span>
                    {isAdmin && (
                      <button
                        onClick={() => { setDeleteError(null); setDeleteTarget(image); }}
                        title="Remove photo"
                        aria-label="Remove photo"
                        className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-all md:text-slate-300 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                      >
                        <Trash size={14} weight="bold" />
                      </button>
                    )}
                  </figcaption>
                </motion.figure>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove this photo?"
        confirmLabel="Remove"
        loadingLabel="Removing..."
        loading={isDeleting}
        destructive
        error={deleteError}
        onConfirm={handleDeleteImage}
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget?.caption ? (
          <>
            <span className="font-semibold text-[var(--fg-ink)]">{deleteTarget.caption}</span> will be removed from the gallery.
          </>
        ) : (
          "This photo will be removed from the gallery."
        )}
      </ConfirmDialog>
    </PageSection>
  );
}
