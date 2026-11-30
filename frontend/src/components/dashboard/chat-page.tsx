"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  CalendarBlank,
  ChalkboardTeacher,
  ChatCircle,
  Checks,
  Clock,
  FileText,
  Headset,
  MagnifyingGlass,
  Megaphone,
  PaperPlaneTilt,
  Paperclip,
  PencilSimple,
  Plus,
  User,
  UserPlus,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useAuth } from "../../hooks/use-auth";
import {
  MAX_ATTACHMENT_BYTES,
  addMember as apiAddMember,
  createGroup,
  fileUrl,
  getGroups,
  getMessages,
  sendMessage as apiSendMessage,
  updateGroup,
  uploadAttachment,
  type Group,
  type GroupKind,
  type Message,
} from "../../services/messaging-service";
import { SidePanel, PanelButton, PanelField, PanelSection, panelInputCls, panelTextareaCls } from "../ui/side-panel";

/** A message as the screen holds it: `pending` until the server has confirmed it. */
type UiMessage = Message & { pending?: boolean };

const PAGE_SIZE = 80;
const POLL_MS = 6000;
const OFFICE_ROLES = ["admin", "leader", "principal", "coordinator"];
const ATTACH_ACCEPT = ".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.mp3,.m4a,.wav,.mp4,.webm";

const KIND_LABEL: Record<GroupKind, string> = {
  staff: "Staff",
  admin: "Teacher lines",
  class: "Classes",
  subject: "Subjects",
  custom: "Groups",
};

/** Name colours for senders in a shared conversation, stable per person. */
const NAME_COLOURS = ["#B8621A", "#2563EB", "#047857", "#7C3AED", "#BE185D", "#0E7490", "#A16207", "#4D7C0F"];
const colourFor = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return NAME_COLOURS[h % NAME_COLOURS.length];
};

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "Today", "Yesterday" or a full date, for the separators between days. */
function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now.getTime() - 864e5);
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** Short time for the conversation list: clock today, "Yesterday", or a date. */
function listTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return clock(iso);
  if (sameDay(d, new Date(now.getTime() - 864e5))) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const sizeLabel = (bytes?: number | null) =>
  bytes == null ? "" : bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function KindIcon({ kind, size = 20 }: { kind: GroupKind; size?: number }) {
  if (kind === "staff") return <Megaphone size={size} weight="duotone" />;
  if (kind === "admin") return <Headset size={size} weight="duotone" />;
  if (kind === "class" || kind === "subject") return <ChalkboardTeacher size={size} weight="duotone" />;
  return <UsersThree size={size} weight="duotone" />;
}

function AttachmentView({ message, mine }: { message: UiMessage; mine: boolean }) {
  if (!message.attachmentUrl) {
    // Still uploading: show the file name without a link.
    return message.pending && message.attachmentName ? (
      <div className="mb-1 flex items-center gap-2.5 rounded-lg bg-white/60 px-3 py-2 opacity-70">
        <FileText size={22} weight="duotone" className="shrink-0 text-[var(--fg-orange-deep)]" />
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-semibold text-[var(--fg-ink)]">{message.attachmentName}</span>
          <span className="block text-[10.5px] text-slate-500">Uploading...</span>
        </span>
      </div>
    ) : null;
  }
  const url = fileUrl(message.attachmentUrl);
  const isImage = (message.attachmentType ?? "").startsWith("image/") || /\.(jpe?g|png|gif|webp)$/i.test(message.attachmentUrl);
  if (isImage) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mb-1 block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={message.attachmentName ?? "attachment"}
          className="max-h-60 max-w-[240px] rounded-lg object-cover"
          onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
        />
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`mb-1 flex items-center gap-2.5 rounded-lg px-3 py-2 ${mine ? "bg-white/60" : "bg-[#F6F7F9]"} hover:opacity-90`}
    >
      <FileText size={22} weight="duotone" className="shrink-0 text-[var(--fg-orange-deep)]" />
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] font-semibold text-[var(--fg-ink)]">{message.attachmentName}</span>
        <span className="block text-[10.5px] text-slate-500">{sizeLabel(message.attachmentSize)}</span>
      </span>
    </a>
  );
}

function Bubble({ message, mine, showSender }: { message: UiMessage; mine: boolean; showSender: boolean }) {
  const isHomework = message.kind === "homework";
  const [firstLine, ...rest] = message.text.split("\n");
  return (
    <div className={`mb-1.5 flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`relative max-w-[min(82%,34rem)] rounded-2xl px-3 py-1.5 shadow-[0_1px_1px_rgba(15,23,42,0.08)] ${
          mine ? "rounded-tr-sm bg-[#FDE9CF]" : "rounded-tl-sm bg-white"
        }`}
      >
        {showSender && !mine ? (
          <p className="mb-0.5 text-[11.5px] font-semibold" style={{ color: colourFor(message.sender.id) }}>
            {message.sender.name}
          </p>
        ) : null}

        {isHomework ? (
          <div className="mb-1 min-w-[220px] rounded-xl border border-orange-200/70 bg-white/70 p-2.5">
            <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--fg-orange-deep)]">
              <BookOpen size={13} weight="fill" /> Homework
            </p>
            <p className="text-[13px] font-bold leading-snug text-[var(--fg-ink)]">{firstLine}</p>
            {rest.length > 1 ? (
              <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-snug text-slate-600">{rest.slice(0, -1).join("\n")}</p>
            ) : null}
            {rest.length > 0 ? (
              <p className="mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold text-slate-700">
                <CalendarBlank size={13} /> {rest[rest.length - 1]}
              </p>
            ) : null}
          </div>
        ) : null}

        <AttachmentView message={message} mine={mine} />

        {!isHomework && message.text ? (
          <p className="whitespace-pre-wrap break-words text-[13.5px] leading-snug text-[var(--fg-ink)]">{message.text}</p>
        ) : null}

        <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-slate-400">
          {clock(message.createdAt)}
          {mine ? (
            message.pending ? (
              <Clock size={12} weight="bold" className="text-slate-400" aria-label="Sending" />
            ) : (
              <Checks size={13} weight="bold" className="text-[var(--fg-orange)]" aria-label="Sent" />
            )
          ) : null}
        </p>
      </div>
    </div>
  );
}

export function ChatPage() {
  const { session } = useAuth();
  const myId = session?.user?.id ?? "";
  const role = session?.user?.role ?? "";
  const isPupil = role === "parent";
  const isOffice = OFFICE_ROLES.includes(role);

  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<GroupKind | "all">("all");
  const [search, setSearch] = useState("");

  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Group management panels (office only, custom groups only)
  const [infoOpen, setInfoOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [directory, setDirectory] = useState<any[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const selected = groups.find((g) => g.id === selectedId) ?? null;

  const loadGroups = useCallback(async () => {
    try {
      const list = await getGroups();
      setGroups(list);
      setGroupsError(null);
      return list;
    } catch (err) {
      setGroupsError(err instanceof Error ? err.message : "Could not load your conversations.");
      return [] as Group[];
    } finally {
      setGroupsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  // A pupil has exactly one conversation: open it straight away.
  useEffect(() => {
    if (!selectedId && isPupil && groups.length > 0) setSelectedId((groups.find((g) => g.kind === "class") ?? groups[0]).id);
  }, [groups, isPupil, selectedId]);

  const scrollToBottom = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Open a conversation: load the latest page and jump to the newest message.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setMessages([]);
    setHasEarlier(false);
    setMessagesError(null);
    setMessagesLoading(true);
    setText("");
    setFile(null);
    setSendError(null);
    stickToBottom.current = true;
    getMessages(selectedId, { limit: PAGE_SIZE })
      .then((list) => {
        if (cancelled) return;
        setMessages(list);
        setHasEarlier(list.length >= PAGE_SIZE);
      })
      .catch((err) => !cancelled && setMessagesError(err instanceof Error ? err.message : "Could not load messages."))
      .finally(() => !cancelled && setMessagesLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (stickToBottom.current) scrollToBottom();
  }, [messages, scrollToBottom]);

  // New messages from other people arrive without a refresh.
  useEffect(() => {
    if (!selectedId) return;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const latest = await getMessages(selectedId, { limit: PAGE_SIZE });
        setMessages((prev) => {
          const known = new Map(prev.map((m) => [m.id, m]));
          let changed = false;
          for (const m of latest) {
            if (!known.has(m.id) || known.get(m.id)!.text !== m.text) {
              known.set(m.id, m);
              changed = true;
            }
          }
          // Messages deleted on the server (e.g. a removed homework) drop out of the newest page.
          const oldestLatest = latest[0]?.createdAt;
          for (const m of prev) {
            if (m.pending) continue;
            if (oldestLatest && m.createdAt >= oldestLatest && !latest.some((x) => x.id === m.id)) {
              known.delete(m.id);
              changed = true;
            }
          }
          if (!changed) return prev;
          return [...known.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
        void loadGroups();
      } catch {
        /* the next tick will try again */
      }
    };
    const timer = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(timer);
  }, [selectedId, loadGroups]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const loadEarlier = async () => {
    if (!selectedId || messages.length === 0) return;
    setLoadingEarlier(true);
    const el = scroller.current;
    const before = el?.scrollHeight ?? 0;
    try {
      const older = await getMessages(selectedId, { before: messages[0].createdAt, limit: PAGE_SIZE });
      stickToBottom.current = false;
      setMessages((prev) => [...older, ...prev]);
      setHasEarlier(older.length >= PAGE_SIZE);
      // Keep what the reader was looking at in place.
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - before;
      });
    } catch (err) {
      setMessagesError(err instanceof Error ? err.message : "Could not load earlier messages.");
    } finally {
      setLoadingEarlier(false);
    }
  };

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    setSendError(null);
    if (chosen.size > MAX_ATTACHMENT_BYTES) {
      setSendError(`"${chosen.name}" is ${(chosen.size / 1024 / 1024).toFixed(1)} MB. Attachments can be at most 2 MB.`);
      return;
    }
    setFile(chosen);
  };

  const send = async () => {
    if (!selected || (!text.trim() && !file)) return;
    const draftText = text.trim();
    const draftFile = file;
    const tempId = `tmp-${Date.now()}`;

    // Show it straight away, like a chat app, and confirm once the server has it.
    const optimistic: UiMessage = {
      id: tempId,
      text: draftText,
      kind: "text",
      attachmentName: draftFile?.name ?? null,
      attachmentSize: draftFile?.size ?? null,
      attachmentType: draftFile?.type ?? null,
      senderId: myId,
      groupId: selected.id,
      createdAt: new Date().toISOString(),
      sender: { id: myId, name: session?.user?.name ?? "You", role },
      pending: true,
    };
    stickToBottom.current = true;
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    setFile(null);
    setSendError(null);
    setSending(true);
    try {
      const attachment = draftFile ? await uploadAttachment(draftFile) : undefined;
      const created = await apiSendMessage(selected.id, draftText, attachment);
      setMessages((prev) =>
        [...prev.filter((m) => m.id !== tempId && m.id !== created.id), created].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        ),
      );
      void loadGroups();
    } catch (err) {
      // Put the draft back so nothing the sender typed is lost.
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setText(draftText);
      setFile(draftFile);
      setSendError(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  };

  const previewUrl = useMemo(() => (file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  // ── List filtering ────────────────────────────────────────────────────
  const kindsPresent = useMemo(() => Array.from(new Set(groups.map((g) => g.kind))), [groups]);
  const visibleGroups = groups.filter(
    (g) =>
      (kindFilter === "all" || g.kind === kindFilter) &&
      g.displayName.toLowerCase().includes(search.trim().toLowerCase()),
  );

  // ── Day separators ────────────────────────────────────────────────────
  const rows = useMemo(() => {
    const out: ({ type: "day"; label: string; key: string } | { type: "msg"; message: UiMessage; showSender: boolean })[] = [];
    let lastDay = "";
    let lastSender = "";
    for (const m of messages) {
      const day = new Date(m.createdAt).toDateString();
      if (day !== lastDay) {
        out.push({ type: "day", label: dayLabel(m.createdAt), key: `d-${day}` });
        lastDay = day;
        lastSender = "";
      }
      out.push({ type: "msg", message: m, showSender: lastSender !== m.senderId });
      lastSender = m.senderId;
    }
    return out;
  }, [messages]);

  // ── Custom group management ───────────────────────────────────────────
  const openCreate = () => {
    setFormMode("create");
    setFormName("");
    setFormDescription("");
    setFormError(null);
    setFormOpen(true);
  };
  const openEdit = () => {
    if (!selected) return;
    setFormMode("edit");
    setFormName(selected.name);
    setFormDescription(selected.description ?? "");
    setFormError(null);
    setFormOpen(true);
  };
  const saveGroup = async () => {
    const name = formName.trim();
    if (!name) return setFormError("Give the group a name.");
    setFormSaving(true);
    setFormError(null);
    try {
      if (formMode === "edit" && selected) await updateGroup(selected.id, name, formDescription.trim());
      else await createGroup(name, formDescription.trim());
      setFormOpen(false);
      await loadGroups();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the group.");
    } finally {
      setFormSaving(false);
    }
  };
  const openAddMembers = async () => {
    setAddOpen(true);
    setDirectoryLoading(true);
    setAddError(null);
    try {
      const { getUsersDirectory } = await import("../../services/users-service");
      setDirectory((await getUsersDirectory()) as any[]);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not load the directory.");
    } finally {
      setDirectoryLoading(false);
    }
  };
  const addToGroup = async (userId: string) => {
    if (!selected) return;
    setAddingId(userId);
    setAddError(null);
    try {
      await apiAddMember(selected.id, userId);
      await loadGroups();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not add that person.");
    } finally {
      setAddingId(null);
    }
  };

  const canManage = isOffice && selected?.kind === "custom";
  const headerSubtitle = !selected
    ? ""
    : selected.kind === "class"
      ? `${selected.members.filter((m) => m.user.role === "parent").length} student${selected.members.filter((m) => m.user.role === "parent").length === 1 ? "" : "s"}`
      : selected.kind === "admin"
        ? "Private line with the school office"
        : `${selected.members.length} members`;

  const composerHint = !selected
    ? ""
    : selected.kind === "class" && isPupil
      ? "This is your class conversation. Messages from your class teacher and the school office appear here."
      : selected.kind === "class"
        ? "Only the class teacher and the school office can write in a class conversation."
        : "You can read this conversation but not write in it.";

  // ── Render ────────────────────────────────────────────────────────────
  const listPanel = (
    <div className={`min-h-0 min-w-0 flex-col gap-3 ${selected ? "hidden lg:flex" : "flex"}`}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white p-3">
        <div className="mb-2.5 flex items-center gap-2">
          <div className="relative flex-1">
            <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations"
              className="h-8 w-full rounded-lg border border-[var(--fg-line)] bg-[#F6F7F9] pl-9 pr-3 text-[13px] text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-[var(--fg-orange)]"
            />
          </div>
          {isOffice && (
            <button
              type="button"
              onClick={openCreate}
              title="Create group"
              aria-label="Create group"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--fg-ink)] text-white transition-colors hover:bg-slate-800"
            >
              <Plus size={14} weight="bold" />
            </button>
          )}
        </div>

        {kindsPresent.length > 1 && (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {(["all", ...kindsPresent] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKindFilter(k)}
                className={`h-6 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
                  kindFilter === k
                    ? "bg-[var(--fg-ink)] text-white"
                    : "border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {k === "all" ? "All" : KIND_LABEL[k]}
              </button>
            ))}
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
          {groupsLoading ? (
            <p className="py-10 text-center text-[13px] text-slate-500">Loading conversations...</p>
          ) : groupsError ? (
            <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">{groupsError}</p>
          ) : visibleGroups.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-slate-500">No conversations found</p>
          ) : (
            visibleGroups.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedId(g.id)}
                className={`flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  selectedId === g.id ? "border-orange-200 bg-[var(--fg-orange-soft)]" : "border-transparent hover:bg-slate-50"
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]">
                  <KindIcon kind={g.kind} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="truncate text-[13.5px] font-semibold text-[var(--fg-ink)]">{g.displayName}</h4>
                    <span className="shrink-0 text-[10.5px] text-slate-400">{listTime(g.lastMessage?.at)}</span>
                  </div>
                  <p className="truncate text-[12px] text-slate-500">
                    {g.lastMessage ? (
                      <>
                        {g.lastMessage.senderId === myId ? (<span className="font-medium">You: </span>) : g.lastMessage.sender ? (<span className="font-medium">{g.lastMessage.sender.split(" ")[0]}: </span>) : null}
                        {g.lastMessage.text}
                      </>
                    ) : (
                      <span className="italic text-slate-400">No messages yet</span>
                    )}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );

  const conversation = selected ? (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-[var(--fg-line)] px-3 py-2.5">
        {!isPupil && (
          <button
            onClick={() => setSelectedId(null)}
            aria-label="Back to conversations"
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fg-orange-soft)] text-[var(--fg-orange-deep)]">
            <KindIcon kind={selected.kind} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-[var(--fg-ink)]">{selected.displayName}</h3>
            <p className="truncate text-[11.5px] text-slate-500">{headerSubtitle}</p>
          </div>
        </button>
      </header>

      <div
        ref={scroller}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto bg-[#F3EEE6] px-3 py-3 sm:px-5"
        aria-label="Messages"
      >
        {hasEarlier && (
          <div className="mb-3 flex justify-center">
            <button
              onClick={loadEarlier}
              disabled={loadingEarlier}
              className="rounded-full bg-white px-3.5 py-1 text-[11.5px] font-semibold text-slate-600 shadow-sm hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingEarlier ? "Loading..." : "Load earlier messages"}
            </button>
          </div>
        )}

        {messagesLoading ? (
          <p className="py-16 text-center text-[13px] text-slate-500">Loading messages...</p>
        ) : messagesError ? (
          <p role="alert" className="mx-auto max-w-sm rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-center text-xs font-medium text-rose-600">{messagesError}</p>
        ) : rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-slate-500">
            <ChatCircle size={44} className="mb-2 text-slate-300" weight="duotone" />
            <p className="text-sm">No messages yet.</p>
          </div>
        ) : (
          rows.map((row) =>
            row.type === "day" ? (
              <div key={row.key} className="my-3 flex justify-center">
                <span className="rounded-full bg-white/90 px-3 py-0.5 text-[11px] font-medium text-slate-500 shadow-sm">{row.label}</span>
              </div>
            ) : (
              <Bubble
                key={row.message.id}
                message={row.message}
                mine={row.message.senderId === myId}
                showSender={row.showSender && selected.kind !== "admin"}
              />
            )
          )
        )}
      </div>

      {sendError ? (
        <div role="alert" className="flex shrink-0 items-start justify-between gap-3 border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-600">
          <span>{sendError}</span>
          <button onClick={() => setSendError(null)} className="shrink-0 text-rose-400 hover:text-rose-700">Dismiss</button>
        </div>
      ) : null}

      {selected.canPost ? (
        <div className="shrink-0 border-t border-[var(--fg-line)] bg-white p-2.5">
          {file ? (
            <div className="mb-2 flex items-center gap-3 rounded-xl border border-[var(--fg-line)] bg-[#F6F7F9] p-2">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
              ) : (
                <FileText size={28} weight="duotone" className="text-[var(--fg-orange-deep)]" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-semibold text-[var(--fg-ink)]">{file.name}</p>
                <p className="text-[11px] text-slate-500">{sizeLabel(file.size)} · max 2 MB</p>
              </div>
              <button onClick={() => setFile(null)} aria-label="Remove attachment" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200">
                <X size={14} />
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <input ref={fileInput} type="file" accept={ATTACH_ACCEPT} className="hidden" onChange={pickFile} />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              aria-label="Attach a file (max 2 MB)"
              title="Attach a file (max 2 MB)"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100"
            >
              <Paperclip size={19} weight="bold" />
            </button>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder="Type a message"
              aria-label="Message"
              className="max-h-32 min-h-[36px] min-w-0 flex-1 resize-none rounded-2xl border border-[var(--fg-line)] bg-[#F6F7F9] px-3.5 py-2 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-[var(--fg-orange)]"
            />
            <motion.button
              whileTap={{ scale: 0.94 }}
              onClick={() => void send()}
              disabled={!text.trim() && !file}
              aria-label="Send"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fg-ink)] text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <PaperPlaneTilt size={17} weight="fill" />
            </motion.button>
          </div>
        </div>
      ) : (
        <div className="shrink-0 border-t border-[var(--fg-line)] bg-white px-4 py-3 text-center text-[12.5px] text-slate-500">
          {composerHint}
        </div>
      )}
    </div>
  ) : (
    <div className="hidden h-full min-h-0 min-w-0 flex-col items-center justify-center rounded-2xl border border-[var(--fg-line)] bg-white p-6 lg:flex">
      <div className="mb-3 rounded-full border border-dashed border-slate-300 bg-[#F6F7F9] p-3">
        <ChatCircle size={36} className="text-slate-400" weight="duotone" />
      </div>
      <h3 className="mb-1 text-[15px] font-bold text-[var(--fg-ink)]">Your Messages</h3>
      <p className="max-w-[280px] text-center text-[12.5px] text-slate-500">Select a conversation to read and reply.</p>
    </div>
  );

  return (
    <div className="h-full max-h-full w-full max-w-full min-w-0 overflow-hidden bg-[var(--fg-app-bg)] p-3 lg:p-5">
      <div
        className={`grid h-full min-h-0 min-w-0 grid-cols-1 gap-4 ${
          isPupil && groups.length <= 1 ? "" : "lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]"
        }`}
      >
        {(!isPupil || groups.length > 1) && listPanel}
        <div className={`min-h-0 min-w-0 ${(!isPupil || groups.length > 1) && !selected ? "hidden lg:block" : ""}`}>
          {isPupil && groupsLoading ? (
            <p className="py-16 text-center text-[13px] text-slate-500">Loading your class conversation...</p>
          ) : isPupil && groups.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-[var(--fg-line)] bg-white p-6 text-center">
              <ChatCircle size={40} className="mb-2 text-slate-300" weight="duotone" />
              <p className="text-[13px] text-slate-500">Your class conversation will appear here once your class teacher starts it.</p>
            </div>
          ) : (
            conversation
          )}
        </div>
      </div>

      <SidePanel
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        size="md"
        icon={selected ? <KindIcon kind={selected.kind} size={18} /> : <UsersThree size={18} weight="duotone" />}
        title={selected?.displayName ?? "Conversation"}
        subtitle={headerSubtitle}
        footer={
          canManage ? (
            <>
              <PanelButton onClick={() => { setInfoOpen(false); openEdit(); }}>
                <span className="flex items-center gap-1.5"><PencilSimple size={14} weight="bold" /> Edit group</span>
              </PanelButton>
              <PanelButton variant="primary" onClick={() => void openAddMembers()}>
                <span className="flex items-center gap-1.5"><UserPlus size={14} weight="bold" /> Add members</span>
              </PanelButton>
            </>
          ) : undefined
        }
      >
        <PanelSection title="About">
          <p className="text-[13px] leading-relaxed text-slate-600">{selected?.description || "School conversation."}</p>
        </PanelSection>
        {!isPupil && (
          <PanelSection title={`${selected?.members.length ?? 0} members`}>
            <div className="space-y-3">
              {(selected?.members ?? []).map((m) => (
                <div key={m.user.id} className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F7F9] text-slate-400">
                    <User size={16} weight="duotone" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--fg-ink)]">
                      {m.user.name}
                      {m.user.id === myId && (
                        <span className="rounded-full bg-[var(--fg-orange-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fg-orange-deep)]">YOU</span>
                      )}
                      {selected?.classTeacherId === m.user.id && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">CLASS TEACHER</span>
                      )}
                    </div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">{m.user.role === "parent" ? "student" : m.user.role}</div>
                  </div>
                </div>
              ))}
            </div>
          </PanelSection>
        )}
      </SidePanel>

      <SidePanel
        open={formOpen}
        onClose={() => !formSaving && setFormOpen(false)}
        busy={formSaving}
        size="md"
        title={formMode === "edit" ? "Edit Group" : "Create Group"}
        subtitle={formMode === "edit" ? "Update the group name and description" : "Set up a new communication channel"}
        error={formError}
        footer={
          <>
            <PanelButton onClick={() => setFormOpen(false)} disabled={formSaving}>Cancel</PanelButton>
            <PanelButton variant="primary" onClick={() => void saveGroup()} loading={formSaving} loadingLabel="Saving...">
              {formMode === "edit" ? "Save changes" : "Create Group"}
            </PanelButton>
          </>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); void saveGroup(); }}>
          <PanelSection title="Group details" required>
            <PanelField label="Group Name" required>
              <input type="text" value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Enter group name..." className={panelInputCls} />
            </PanelField>
            <PanelField label="Description" hint="(optional)">
              <textarea value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="What's this group about?" rows={3} className={panelTextareaCls} />
            </PanelField>
          </PanelSection>
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </SidePanel>

      <SidePanel
        open={addOpen}
        onClose={() => setAddOpen(false)}
        size="md"
        icon={<UserPlus size={18} weight="duotone" />}
        title="Add Members"
        subtitle={selected ? `To ${selected.displayName}` : undefined}
        error={addError}
        footer={<PanelButton variant="primary" onClick={() => setAddOpen(false)}>Done</PanelButton>}
      >
        <PanelSection title="People">
          {directoryLoading ? (
            <p className="py-10 text-center text-xs font-medium text-slate-500">Loading directory...</p>
          ) : (
            <div className="space-y-1">
              {directory.filter((u) => u.role !== "parent").map((u) => {
                const isMember = (selected?.members ?? []).some((m) => m.user.id === u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={isMember || addingId === u.id}
                    onClick={() => void addToGroup(u.id)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors hover:border-orange-200 hover:bg-[var(--fg-orange-soft)] disabled:cursor-default disabled:opacity-60 disabled:hover:border-transparent disabled:hover:bg-transparent"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F6F7F9] text-slate-400"><User size={18} weight="duotone" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-[var(--fg-ink)]">{u.name}</div>
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">{u.role}</div>
                    </div>
                    <span className="text-[11.5px] font-semibold text-slate-500">{isMember ? "Added" : addingId === u.id ? "Adding..." : "Add"}</span>
                  </button>
                );
              })}
            </div>
          )}
        </PanelSection>
      </SidePanel>
    </div>
  );
}
