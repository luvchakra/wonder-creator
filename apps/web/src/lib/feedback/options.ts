/** Feedback on Wonder Creator (docs/feedback.md): the choices and rules the page, the API and the inbox share. Browser-safe. */

/** What the feature is called wherever people see it (Kunal, 29 Dec 2026). */
export const FEEDBACK_NAME = "Feedback / complaints";

export const FEEDBACK_KINDS = ["feature", "how_it_works", "idea", "issue", "complaint", "comment"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_KIND: Record<FeedbackKind, { label: string; prompt: string }> = {
  feature: { label: "A feature", prompt: "Which feature, and what do you like or miss in it?" },
  how_it_works: { label: "How something works", prompt: "What were you doing, and what would make it easier?" },
  idea: { label: "An idea", prompt: "What would you love to be able to do?" },
  issue: { label: "An issue", prompt: "What went wrong, and what did you expect instead?" },
  complaint: { label: "A complaint", prompt: "What happened, and what would put it right?" },
  comment: { label: "A comment", prompt: "What’s on your mind?" },
};

export const FEEDBACK_STATUSES = ["received", "planned", "done", "closed"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = { received: "Received", planned: "Planned", done: "Done", closed: "Closed" };

export const FEEDBACK_MIN = 5;
export const FEEDBACK_MAX = 4000;

export interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  message: string;
  page: string | null;
  status: FeedbackStatus;
  createdAt: string;
}

/** What is left of a message once spaces and characters nobody can see are set aside. */
export function visibleLength(message: string): number {
  return [...message.replace(/[\s\p{Cc}\p{Cf}]/gu, "")].length;
}

/** The words as they're kept: whole characters only, no control characters (line breaks and tabs stay), trimmed. */
export function cleanMessage(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .trim();
}

/**
 * The page someone came from, as a plain path in this app: the query and fragment (which can hold searches or tokens)
 * are dropped. Anything that isn't such a path, and the Feedback page itself, is null.
 */
export function feedbackPage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.split(/[?#]/)[0]!;
  if (path.length > 200 || !/^\/([^/\s\\][^\s\\]*)?$/.test(path) || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(path)) return null;
  return path === "/feedback" ? null : path;
}
