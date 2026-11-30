import { apiBaseUrl, apiRequest } from "./api-client";
import { readSession } from "../lib/session-storage";

/** Largest attachment the school chat accepts, until the S3 bucket is connected. */
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export type GroupKind = "custom" | "staff" | "admin" | "class" | "subject";

export interface GroupMemberRef {
  role: string;
  user: { id: string; name: string; role: string; department?: string };
}

export interface Group {
  id: string;
  name: string;
  /** What this person should see: the private teacher line reads "School Office" to the teacher. */
  displayName: string;
  description?: string | null;
  kind: GroupKind;
  classCode?: string | null;
  section?: string | null;
  classTeacherId?: string | null;
  /** False for pupils, and for teachers in a class that is not theirs. */
  canPost: boolean;
  members: GroupMemberRef[];
  lastMessage: { text: string; at: string; sender: string; senderId: string } | null;
  _count?: { messages: number };
}

export interface Attachment {
  url: string;
  name: string;
  type: string;
  size: number;
}

export interface Message {
  id: string;
  text: string;
  kind: "text" | "homework";
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  attachmentSize?: number | null;
  meta?: { homeworkId?: string; subject?: string; title?: string; dueDate?: string } | null;
  senderId: string;
  groupId: string;
  createdAt: string;
  sender: { id: string; name: string; role: string };
}

const noCache = {
  "Cache-Control": "no-cache, no-store, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export function getGroups(): Promise<Group[]> {
  return apiRequest<Group[]>("/messaging/groups", { headers: noCache });
}

/** Oldest first. Pass `before` (an ISO time) to load the page of history before it. */
export function getMessages(groupId: string, opts: { before?: string; limit?: number } = {}): Promise<Message[]> {
  const query = new URLSearchParams();
  if (opts.before) query.set("before", opts.before);
  if (opts.limit) query.set("limit", String(opts.limit));
  const suffix = query.toString() ? `?${query}` : "";
  return apiRequest<Message[]>(`/messaging/messages/${groupId}${suffix}`, { headers: noCache });
}

export function createGroup(name: string, description: string) {
  return apiRequest("/messaging/groups", {
    method: "POST",
    body: JSON.stringify({ name, description }),
  });
}

export function updateGroup(groupId: string, name: string, description: string) {
  return apiRequest(`/messaging/groups/${groupId}`, {
    method: "PATCH",
    body: JSON.stringify({ name, description }),
  });
}

export function addMember(groupId: string, userId: string) {
  return apiRequest(`/messaging/groups/${groupId}/members`, {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
}

/** Uploads one file (max 2 MB) and returns what to pass to sendMessage. */
export async function uploadAttachment(file: File): Promise<Attachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Attachments can be at most 2 MB.`);
  }
  const form = new FormData();
  form.append("file", file);
  const session = readSession();
  const response = await fetch(`${apiBaseUrl}/messaging/attachments`, {
    method: "POST",
    headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
    body: form,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body?.message ?? `Upload failed (HTTP ${response.status}).`);
  }
  return body as Attachment;
}

export function sendMessage(groupId: string, text: string, attachment?: Attachment) {
  return apiRequest<Message>("/messaging/send", {
    method: "POST",
    body: JSON.stringify({ groupId, text, attachment }),
  });
}

/** Turns a stored /files/... path into an address the browser can open. */
export function fileUrl(url: string): string {
  return url.startsWith("/") ? `${apiBaseUrl}${url}` : url;
}
