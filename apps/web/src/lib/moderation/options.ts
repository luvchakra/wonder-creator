/** Reports about people and posts (docs/moderation.md): what the page, the API and the emails share. Browser-safe. */

export const REPORT_REASON_LABEL: Record<string, string> = {
  harassment: "Harassment",
  hate: "Hate",
  spam: "Spam",
  sexual: "Sexual content",
  violence: "Violence",
  impersonation: "Impersonation",
  other: "Something else",
};

export const REPORT_ABOUT: Record<string, string> = {
  open_conversation: "conversation",
  open_conversation_reply: "conversation reply",
  scrapbook_post: "Scrapbook post",
  scrapbook_reply: "Scrapbook reply",
  profile: "person",
  huddle: "Huddle",
  artifact: "Creation",
  message: "message",
};

/** What can be taken down here, and whether it can be put back. Scrapbook has no hidden state, so there it is deleted. */
export const REMOVABLE: Record<string, { undo: boolean }> = {
  open_conversation: { undo: true },
  open_conversation_reply: { undo: true },
  scrapbook_post: { undo: false },
  scrapbook_reply: { undo: false },
};

export const REPORT_ACTIONS = ["remove", "restore", "handled", "dismiss"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

export type ReportStatus = "open" | "reviewing" | "actioned" | "dismissed";
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = { open: "Open", reviewing: "Open", actioned: "Acted on", dismissed: "No action needed" };
